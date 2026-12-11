import { useEffect, useRef, useState } from 'react';
import type { Project, SpaceType, UiFocusEvent } from '@shared/schema';

export interface ProjectSummary {
  id: string;
  name: string;
  spaceType?: SpaceType;
  description: string;
  address: string;
  units: 'imperial' | 'metric';
  optionCount: number;
  activeOptionId: string;
  updatedAt: string;
}

export async function apiListProjects(): Promise<ProjectSummary[]> {
  const res = await fetch('/api/projects');
  if (!res.ok) throw new Error('Failed to load projects');
  const data = await res.json();
  return data.projects;
}

export async function apiGetProject(
  id: string
): Promise<{ project: Project; canUndo: boolean; canRedo: boolean }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error('Failed to load project');
  return res.json();
}

export async function apiSaveProject(
  project: Project
): Promise<{ project: Project; canUndo: boolean; canRedo: boolean }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project }),
  });
  if (!res.ok) throw new Error('Failed to save project');
  return res.json();
}

export async function apiCreateProject(payload: {
  name: string;
  spaceType?: SpaceType;
  width: number;
  depth: number;
  ceilingHeight: number;
  units: 'imperial' | 'metric';
  address?: string;
  client?: string;
  layoutStyle: string;
}): Promise<Project> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create project');
  return res.json();
}

export async function apiRenameProject(
  projectId: string,
  name: string
): Promise<{ project: Project; canUndo: boolean; canRedo: boolean }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to rename project' }));
    throw new Error(err.error || 'Failed to rename project');
  }
  return res.json();
}

export async function apiDeleteProject(
  projectId: string
): Promise<{ deleted: boolean; projects: ProjectSummary[] }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete project' }));
    throw new Error(err.error || 'Failed to delete project');
  }
  return res.json();
}

export async function apiImportProject(project: unknown): Promise<Project> {
  const res = await fetch('/api/projects/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(project),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Invalid project JSON' }));
    throw new Error(err.error || 'Import failed');
  }
  return res.json();
}

export async function apiUndo(
  projectId: string
): Promise<{ project: Project; canUndo: boolean; canRedo: boolean }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/undo`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Nothing to undo');
  return res.json();
}

export async function apiRedo(
  projectId: string
): Promise<{ project: Project; canUndo: boolean; canRedo: boolean }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/redo`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Nothing to redo');
  return res.json();
}

export async function apiAutoGenerateMep(
  projectId: string,
  optionId: string
): Promise<{ project: Project }> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/options/${encodeURIComponent(optionId)}/auto-mep`,
    { method: 'POST' }
  );
  if (!res.ok) throw new Error('Failed to auto-generate MEP');
  return res.json();
}

export interface UploadedModelAsset {
  url: string;
  filename: string;
  storedName: string;
  format: 'glb' | 'gltf' | 'obj';
  sizeBytes: number;
  dataUrl?: string;
}

export async function apiUploadModelAsset(file: File): Promise<UploadedModelAsset> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read 3D model file'));
    reader.readAsDataURL(file);
  });

  const res = await fetch('/api/assets/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: file.name, base64: dataUrl }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: '3D model upload failed' }));
    throw new Error(err.error || '3D model upload failed');
  }
  const uploaded = (await res.json()) as UploadedModelAsset;
  // Embed small models (<= 350 KB) inline as dataUrl too so standalone HTML/Gist shares stay self-contained
  if (file.size <= 350 * 1024) {
    uploaded.dataUrl = dataUrl;
  }
  return uploaded;
}

export interface SavedPhotorealRender {
  id: string;
  projectId: string;
  optionId: string;
  createdAt: string;
  stylePreset: 'architectural' | 'editorial' | 'golden_hour' | 'morning_light';
  lightingMood: 'daylight' | 'evening';
  model: string;
  prompt: string;
  sourceUrl: string;
  renderUrl: string;
}

export async function apiGetPhotorealStatus(): Promise<{
  configured: boolean;
  provider: string;
  defaultModel: string;
}> {
  const res = await fetch('/api/render/status');
  if (!res.ok) return { configured: false, provider: 'gemini', defaultModel: 'gemini-2.5-flash-image' };
  return res.json();
}

export async function apiListPhotorealRenders(
  projectId: string,
  optionId: string
): Promise<SavedPhotorealRender[]> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/renders?optionId=${encodeURIComponent(optionId)}`
  );
  if (!res.ok) return [];
  const data = await res.json();
  return data.renders ?? [];
}

export async function apiGeneratePhotorealRender(
  projectId: string,
  payload: {
    optionId: string;
    imageBase64: string;
    stylePreset: 'architectural' | 'editorial' | 'golden_hour' | 'morning_light';
    lightingMood: 'daylight' | 'evening';
    customNotes?: string;
    promptOverride?: string;
    apiKey?: string;
    model?: string;
  }
): Promise<SavedPhotorealRender> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/render/photoreal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Photoreal render failed (${res.status})`);
  }
  return data.render as SavedPhotorealRender;
}

export async function apiDeletePhotorealRender(
  projectId: string,
  optionId: string,
  renderId: string
): Promise<void> {
  await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/renders/${encodeURIComponent(renderId)}?optionId=${encodeURIComponent(optionId)}`,
    { method: 'DELETE' }
  );
}

export function useBuilderGraidWs(handlers: {
  onProjectUpdated: (project: Project, source: string, toast?: string) => void;
  onProjectDeleted: (projectId: string) => void;
  onUiFocus: (event: UiFocusEvent) => void;
}) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${window.location.host}/ws`;
      ws = new WebSocket(url);

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!closed) {
          retryTimer = setTimeout(connect, 2000);
        }
      };
      ws.onerror = () => {
        setConnected(false);
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'project_updated' && msg.project) {
            handlersRef.current.onProjectUpdated(msg.project, msg.source, msg.toast);
          } else if (msg.type === 'project_deleted' && msg.projectId) {
            handlersRef.current.onProjectDeleted(msg.projectId);
          } else if (msg.type === 'ui_focus') {
            handlersRef.current.onUiFocus(msg as UiFocusEvent);
          }
        } catch {
          // ignore malformed messages
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, []);

  return { connected };
}
