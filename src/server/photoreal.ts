import fs from 'node:fs';
import path from 'node:path';
import type { PhotorealStylePreset } from '../shared/photorealPrompt.js';

export interface SavedPhotorealRender {
  id: string;
  projectId: string;
  optionId: string;
  createdAt: string;
  stylePreset: PhotorealStylePreset;
  lightingMood: 'daylight' | 'evening';
  model: string;
  prompt: string;
  sourceUrl: string;
  renderUrl: string;
}

export const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-2.5-flash-image';

export function getServerGeminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || undefined;
}

function safeSeg(seg: string): string {
  return seg.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64) || 'default';
}

function getOptionRenderDir(dataDir: string, projectId: string, optionId: string): string {
  return path.join(dataDir, 'renders', safeSeg(projectId), safeSeg(optionId));
}

function getManifestPath(dataDir: string, projectId: string, optionId: string): string {
  return path.join(getOptionRenderDir(dataDir, projectId, optionId), 'manifest.json');
}

export function listSavedRenders(
  dataDir: string,
  projectId: string,
  optionId: string
): SavedPhotorealRender[] {
  const manifestPath = getManifestPath(dataDir, projectId, optionId);
  if (!fs.existsSync(manifestPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    return Array.isArray(raw) ? (raw as SavedPhotorealRender[]) : [];
  } catch {
    return [];
  }
}

function writeManifest(
  dataDir: string,
  projectId: string,
  optionId: string,
  items: SavedPhotorealRender[]
): void {
  const dir = getOptionRenderDir(dataDir, projectId, optionId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getManifestPath(dataDir, projectId, optionId), JSON.stringify(items, null, 2), 'utf-8');
}

export function deleteSavedRender(
  dataDir: string,
  projectId: string,
  optionId: string,
  renderId: string
): boolean {
  const existing = listSavedRenders(dataDir, projectId, optionId);
  const target = existing.find((r) => r.id === renderId);
  if (!target) return false;
  const dir = getOptionRenderDir(dataDir, projectId, optionId);
  for (const url of [target.sourceUrl, target.renderUrl]) {
    const file = path.basename(url);
    const full = path.join(dir, file);
    if (fs.existsSync(full)) {
      try {
        fs.unlinkSync(full);
      } catch {
        // ignore
      }
    }
  }
  writeManifest(
    dataDir,
    projectId,
    optionId,
    existing.filter((r) => r.id !== renderId)
  );
  return true;
}

export function resolveRenderFilePath(
  dataDir: string,
  projectId: string,
  optionId: string,
  filename: string
): string | null {
  const safeFile = path.basename(filename);
  if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(safeFile)) return null;
  const full = path.join(getOptionRenderDir(dataDir, projectId, optionId), safeFile);
  return fs.existsSync(full) ? full : null;
}

export interface GeneratePhotorealParams {
  dataDir: string;
  projectId: string;
  optionId: string;
  imageBase64: string;
  prompt: string;
  stylePreset: PhotorealStylePreset;
  lightingMood: 'daylight' | 'evening';
  apiKey?: string;
  model?: string;
}

export async function generateAndSavePhotorealRender(
  params: GeneratePhotorealParams
): Promise<SavedPhotorealRender> {
  const apiKey = params.apiKey?.trim() || getServerGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'No Gemini API key configured. Set GEMINI_API_KEY in your environment or enter one in the Photoreal Studio panel.'
    );
  }

  const model = (params.model?.trim() || DEFAULT_GEMINI_IMAGE_MODEL).replace(/[^a-zA-Z0-9._-]/g, '');
  const cleanSrcBase64 = params.imageBase64.includes(',')
    ? params.imageBase64.slice(params.imageBase64.indexOf(',') + 1)
    : params.imageBase64;
  const srcMime = params.imageBase64.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: srcMime, data: cleanSrcBase64 } },
            { text: params.prompt },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE', 'TEXT'],
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `Gemini Image API error (${resp.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch {
      if (errText) msg += `: ${errText.slice(0, 220)}`;
    }
    throw new Error(msg);
  }

  const json = (await resp.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          inlineData?: { mimeType?: string; data?: string };
        }>;
      };
    }>;
  };

  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const imgPart = parts.find((p) => p.inlineData?.data);
  if (!imgPart?.inlineData?.data) {
    const textReply = parts.map((p) => p.text).filter(Boolean).join(' ').slice(0, 200);
    throw new Error(
      textReply
        ? `Model returned text instead of an image: ${textReply}`
        : 'Model did not return a rendered image.'
    );
  }

  const outMime = imgPart.inlineData.mimeType || 'image/png';
  const outExt = outMime.includes('jpeg') || outMime.includes('jpg')
    ? 'jpg'
    : outMime.includes('webp')
      ? 'webp'
      : 'png';
  const srcExt = srcMime === 'image/jpeg' ? 'jpg' : 'png';

  const id = `ren_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const safeProj = safeSeg(params.projectId);
  const safeOpt = safeSeg(params.optionId);
  const dir = getOptionRenderDir(params.dataDir, safeProj, safeOpt);
  fs.mkdirSync(dir, { recursive: true });

  const sourceFile = `${id}-source.${srcExt}`;
  const renderFile = `${id}-render.${outExt}`;
  fs.writeFileSync(path.join(dir, sourceFile), Buffer.from(cleanSrcBase64, 'base64'));
  fs.writeFileSync(path.join(dir, renderFile), Buffer.from(imgPart.inlineData.data, 'base64'));

  const record: SavedPhotorealRender = {
    id,
    projectId: safeProj,
    optionId: safeOpt,
    createdAt: new Date().toISOString(),
    stylePreset: params.stylePreset,
    lightingMood: params.lightingMood,
    model,
    prompt: params.prompt,
    sourceUrl: `/api/renders/${safeProj}/${safeOpt}/${sourceFile}`,
    renderUrl: `/api/renders/${safeProj}/${safeOpt}/${renderFile}`,
  };

  const existing = listSavedRenders(params.dataDir, safeProj, safeOpt);
  writeManifest(params.dataDir, safeProj, safeOpt, [record, ...existing].slice(0, 30));
  return record;
}
