import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Project } from '../shared/schema.js';
import {
  buildViewerShareUrl,
  prepareProjectForShare,
  type PrepareShareOptions,
  type ShareEmbedConfig,
  type SharedViewTab,
} from '../shared/shareCodec.js';

const execFileAsync = promisify(execFile);

function safeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface StandaloneHtmlOptions extends PrepareShareOptions {
  defaultView?: SharedViewTab;
  clientDistDir?: string;
}

/**
 * Bundle the built Builder Graid static frontend + a project snapshot into a single
 * self-contained HTML file that can be hosted directly on GitHub Pages (as `index.html`)
 * or opened offline in any browser.
 */
export function buildStandaloneShareHtml(
  project: Project,
  options?: StandaloneHtmlOptions
): string {
  const clientDistDir = path.resolve(
    options?.clientDistDir ?? path.join(process.cwd(), 'dist', 'client')
  );
  const indexPath = path.join(clientDistDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error(
      `Built client bundle not found at ${indexPath}. Run "npm run build" first.`
    );
  }

  let html = fs.readFileSync(indexPath, 'utf-8');
  const prepared = prepareProjectForShare(project, options);
  const shareConfig: ShareEmbedConfig = {
    mode: 'viewer',
    defaultView: options?.defaultView ?? '3d',
    defaultOptionId: prepared.activeOptionId,
  };

  // Inline local stylesheet links (<link rel="stylesheet" ... href="/assets/...">)
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (fullTag, href: string) => {
      const rel = href.replace(/^\.?\//, '');
      const assetPath = path.join(clientDistDir, rel);
      if (!fs.existsSync(assetPath)) return fullTag;
      const css = fs.readFileSync(assetPath, 'utf-8').replace(/<\/style/gi, '<\\/style');
      return `<style>\n${css}\n</style>`;
    }
  );

  // Inline local module script (<script type="module" ... src="/assets/..."></script>)
  html = html.replace(
    /<script\b[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
    (fullTag, src: string) => {
      const rel = src.replace(/^\.?\//, '');
      const assetPath = path.join(clientDistDir, rel);
      if (!fs.existsSync(assetPath)) return fullTag;
      const js = fs.readFileSync(assetPath, 'utf-8').replace(/<\/script/gi, '<\\/script');
      return `<script type="module">\n${js}\n</script>`;
    }
  );

  // Set descriptive document title
  html = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(prepared.meta.name)} — Builder Graid Shared View</title>`
  );

  // Inject embedded project snapshot + viewer config right before closing </head>
  const bootstrapScript = `<script>
window.__BUILDER_GRAID_SHARED_PROJECT__ = ${safeJsonForHtmlScript(prepared)};
window.__BUILDER_GRAID_SHARE_CONFIG__ = ${safeJsonForHtmlScript(shareConfig)};
</script>`;

  if (html.includes('</head>')) {
    html = html.replace('</head>', `${bootstrapScript}\n</head>`);
  } else {
    html = `${bootstrapScript}\n${html}`;
  }

  return html;
}

export interface PublishGistOptions extends PrepareShareOptions {
  defaultView?: SharedViewTab;
  isPublic?: boolean;
  viewerBaseUrl?: string;
}

export interface PublishGistResult {
  gistId: string;
  gistUrl: string;
  rawUrl: string;
  viewerUrl: string;
  filename: string;
  isPublic: boolean;
}

/**
 * Publish a Builder Graid project snapshot to a GitHub Gist using the local `gh` CLI
 * and return a ready-to-share GitHub Pages viewer link (`?gist=<id>`).
 */
export async function publishProjectToGist(
  project: Project,
  options?: PublishGistOptions
): Promise<PublishGistResult> {
  const prepared = prepareProjectForShare(project, options);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'builder-graid-gist-'));
  const safeId = prepared.id.replace(/[^a-zA-Z0-9_-]/g, '-');
  const filename = `${safeId}.bgraid.json`;
  const tmpFile = path.join(tmpDir, filename);

  try {
    fs.writeFileSync(tmpFile, JSON.stringify(prepared, null, 2), 'utf-8');
    const args = ['gist', 'create'];
    if (options?.isPublic) args.push('--public');
    args.push(
      '--desc',
      `Builder Graid Kitchen Design — ${prepared.meta.name}`,
      tmpFile
    );

    let stdout = '';
    try {
      const res = await execFileAsync('gh', args, { timeout: 20000 });
      stdout = res.stdout.trim();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('ENOENT')) {
        throw new Error(
          'GitHub CLI ("gh") is not installed. Install it from https://cli.github.com or use Standalone HTML Export instead.'
        );
      }
      throw new Error(
        `GitHub Gist publish failed via "gh" CLI (make sure you have run "gh auth login"): ${msg}`
      );
    }

    const gistUrl = stdout.split(/\s+/).find((s) => s.startsWith('https://gist.github.com/'));
    if (!gistUrl) {
      throw new Error(`Unexpected output from "gh gist create": ${stdout}`);
    }
    const parts = gistUrl.replace(/\/+$/, '').split('/');
    const gistId = parts[parts.length - 1];
    const owner = parts.length >= 2 ? parts[parts.length - 2] : '';
    const rawUrl = owner
      ? `https://gist.githubusercontent.com/${owner}/${gistId}/raw/${filename}`
      : gistUrl;

    const viewerBase =
      options?.viewerBaseUrl?.trim() ||
      (owner ? `https://${owner}.github.io/builder-graid/` : 'http://localhost:4310/');
    const viewerUrl = buildViewerShareUrl(viewerBase, {
      gistId,
      view: options?.defaultView ?? '3d',
    });

    return {
      gistId,
      gistUrl,
      rawUrl,
      viewerUrl,
      filename,
      isPublic: Boolean(options?.isPublic),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
