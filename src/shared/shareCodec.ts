import { ProjectSchema, type Project } from './schema.js';

export type SharedViewTab = 'plan' | 'elevations' | '3d';

export interface ShareEmbedConfig {
  mode: 'viewer';
  defaultView?: SharedViewTab;
  defaultOptionId?: string;
}

export interface PrepareShareOptions {
  optionIds?: string[];
  defaultOptionId?: string;
  includeAnnotations?: boolean;
}

/**
 * Produce a clean, schema-valid snapshot of a Project tailored for sharing
 * (optionally filtering to selected options and stripping private review threads).
 */
export function prepareProjectForShare(
  project: Project,
  opts?: PrepareShareOptions
): Project {
  const clone = structuredClone(project);
  if (opts?.optionIds && opts.optionIds.length > 0) {
    const keep = new Set(opts.optionIds);
    const filtered = clone.options.filter((o) => keep.has(o.id));
    if (filtered.length > 0) {
      clone.options = filtered;
    }
  }

  if (opts?.includeAnnotations === false) {
    for (const o of clone.options) {
      o.annotations = [];
    }
  }

  if (
    opts?.defaultOptionId &&
    clone.options.some((o) => o.id === opts.defaultOptionId)
  ) {
    clone.activeOptionId = opts.defaultOptionId;
  } else if (!clone.options.some((o) => o.id === clone.activeOptionId)) {
    clone.activeOptionId = clone.options[0].id;
  }

  return ProjectSchema.parse(clone);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let base64: string;
  if (typeof Buffer !== 'undefined') {
    base64 = Buffer.from(bytes).toString('base64');
  } else {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    base64 = btoa(bin);
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gzipCompress(bytes: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  writer.write(copy);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function gzipDecompress(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  writer.write(copy);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Compress a Builder Graid project JSON into a compact URL-safe `#share=` payload
 * using standard gzip + base64url.
 */
export async function encodeProjectToHash(project: Project): Promise<string> {
  const json = JSON.stringify(project);
  const raw = new TextEncoder().encode(json);
  const compressed = await gzipCompress(raw);
  return bytesToBase64Url(compressed);
}

/**
 * Decode and schema-validate a Builder Graid project from a `#share=` payload.
 */
export async function decodeProjectFromHash(payload: string): Promise<Project> {
  const compressed = base64UrlToBytes(payload.trim());
  const raw = await gzipDecompress(compressed);
  const json = new TextDecoder().decode(raw);
  return ProjectSchema.parse(JSON.parse(json));
}

export function buildViewerShareUrl(
  baseViewerUrl: string,
  params: {
    gistId?: string;
    projectUrl?: string;
    hashPayload?: string;
    view?: SharedViewTab;
    optionId?: string;
  }
): string {
  const cleanBase = baseViewerUrl.trim().replace(/#.*$/, '').replace(/\?.*$/, '');
  const qs = new URLSearchParams();
  if (params.gistId) qs.set('gist', params.gistId);
  if (params.projectUrl) qs.set('project', params.projectUrl);
  if (params.view) qs.set('view', params.view);
  if (params.optionId) qs.set('option', params.optionId);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const hash = params.hashPayload ? `#share=${params.hashPayload}` : '';
  return `${cleanBase}${query}${hash}`;
}
