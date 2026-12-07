import React, { useEffect, useState } from 'react';
import { ProjectSchema, type Project } from '@shared/schema';
import {
  decodeProjectFromHash,
  type ShareEmbedConfig,
  type SharedViewTab,
} from '@shared/shareCodec';
import { App } from './App';
import { SharedViewer, StaticViewerLanding } from './components/SharedViewer';

declare global {
  interface Window {
    __BUILDER_GRAID_SHARED_PROJECT__?: unknown;
    __BUILDER_GRAID_SHARE_CONFIG__?: ShareEmbedConfig;
  }
}

type BootState =
  | { mode: 'loading' }
  | { mode: 'studio' }
  | {
      mode: 'viewer';
      project: Project;
      defaultView: SharedViewTab;
      defaultOptionId?: string;
    }
  | { mode: 'static_landing'; error?: string };

function parseViewParam(raw: string | null): SharedViewTab {
  if (raw === 'plan' || raw === 'elevations' || raw === '3d') return raw;
  return '3d';
}

async function fetchProjectFromGist(gistId: string): Promise<Project> {
  const cleanId = gistId.trim().replace(/^.*\/([a-f0-9]+)\/?$/i, '$1');
  const cacheKey = `bgraid-gist:${cleanId}`;

  // 1. Primary path: GitHub's CDN-backed raw Gist endpoint (supports public & secret gists,
  //    has Access-Control-Allow-Origin: *, and avoids api.github.com's 60 req/hr 403 rate limit!)
  try {
    const rawRes = await fetch(
      `https://gist.githubusercontent.com/raw/${encodeURIComponent(cleanId)}`
    );
    if (rawRes.ok) {
      const text = await rawRes.text();
      const parsed = ProjectSchema.parse(JSON.parse(text));
      try {
        sessionStorage.setItem(cacheKey, text);
      } catch {
        // ignore quota errors
      }
      return parsed;
    }
  } catch {
    // Fall through to GitHub REST API (e.g. for multi-file gists where .bgraid.json isn't file #1)
  }

  // 2. Fallback path: GitHub REST API (for multi-file gists)
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cleanId)}`);
  if (!res.ok) {
    // If rate-limited (403), serve cached copy if available from this browser session
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) return ProjectSchema.parse(JSON.parse(cached));
    } catch {
      // ignore
    }
    if (res.status === 403) {
      throw new Error(
        `GitHub API rate limit exceeded (HTTP 403) while loading Gist "${cleanId}". Wait a few minutes or open a standalone #share= link.`
      );
    }
    throw new Error(`Failed to fetch GitHub Gist "${cleanId}" (HTTP ${res.status})`);
  }
  const gist = await res.json();
  const files = Object.values(gist.files ?? {}) as Array<{
    filename?: string;
    content?: string;
    raw_url?: string;
  }>;
  const target =
    files.find((f) => f.filename?.endsWith('.bgraid.json')) ??
    files.find((f) => f.filename?.endsWith('.json')) ??
    files[0];
  if (!target) throw new Error('This GitHub Gist does not contain a Builder Graid JSON file.');
  const text =
    typeof target.content === 'string'
      ? target.content
      : target.raw_url
        ? await fetch(target.raw_url).then((r) => r.text())
        : '';
  if (!text) throw new Error('Gist file content is empty.');
  const parsed = ProjectSchema.parse(JSON.parse(text));
  try {
    sessionStorage.setItem(cacheKey, text);
  } catch {
    // ignore
  }
  return parsed;
}

async function fetchProjectFromUrl(url: string): Promise<Project> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch project JSON (HTTP ${res.status})`);
  return ProjectSchema.parse(await res.json());
}

export const Root: React.FC = () => {
  const [boot, setBoot] = useState<BootState>({ mode: 'loading' });

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const qs = new URLSearchParams(window.location.search);
      const hash = window.location.hash || '';
      const viewParam = qs.get('view');
      const optionParam = qs.get('option') ?? undefined;

      // 1. Embedded Standalone Single-File HTML Snapshot
      if (window.__BUILDER_GRAID_SHARED_PROJECT__) {
        try {
          const parsed = ProjectSchema.parse(window.__BUILDER_GRAID_SHARED_PROJECT__);
          const cfg = window.__BUILDER_GRAID_SHARE_CONFIG__;
          if (!cancelled) {
            setBoot({
              mode: 'viewer',
              project: parsed,
              defaultView: parseViewParam(viewParam ?? cfg?.defaultView ?? '3d'),
              defaultOptionId: optionParam ?? cfg?.defaultOptionId,
            });
          }
          return;
        } catch (err) {
          if (!cancelled) {
            setBoot({
              mode: 'static_landing',
              error: `Embedded project is invalid: ${err instanceof Error ? err.message : String(err)}`,
            });
          }
          return;
        }
      }

      // 2. Compressed #share=<gzip-base64url> Hash Payload
      if (hash.startsWith('#share=')) {
        try {
          const payload = hash.slice('#share='.length);
          const parsed = await decodeProjectFromHash(payload);
          if (!cancelled) {
            setBoot({
              mode: 'viewer',
              project: parsed,
              defaultView: parseViewParam(viewParam ?? '3d'),
              defaultOptionId: optionParam,
            });
          }
          return;
        } catch (err) {
          if (!cancelled) {
            setBoot({
              mode: 'static_landing',
              error: `Could not decode #share link: ${err instanceof Error ? err.message : String(err)}`,
            });
          }
          return;
        }
      }

      // 3. GitHub Gist ?gist=<id>
      const gistId = qs.get('gist');
      if (gistId) {
        try {
          const parsed = await fetchProjectFromGist(gistId);
          if (!cancelled) {
            setBoot({
              mode: 'viewer',
              project: parsed,
              defaultView: parseViewParam(viewParam ?? '3d'),
              defaultOptionId: optionParam,
            });
          }
          return;
        } catch (err) {
          if (!cancelled) {
            setBoot({
              mode: 'static_landing',
              error: err instanceof Error ? err.message : String(err),
            });
          }
          return;
        }
      }

      // 4. Remote or relative JSON URL ?project=<url>
      const projectUrl = qs.get('project');
      if (projectUrl) {
        try {
          const parsed = await fetchProjectFromUrl(projectUrl);
          if (!cancelled) {
            setBoot({
              mode: 'viewer',
              project: parsed,
              defaultView: parseViewParam(viewParam ?? '3d'),
              defaultOptionId: optionParam,
            });
          }
          return;
        } catch (err) {
          if (!cancelled) {
            setBoot({
              mode: 'static_landing',
              error: err instanceof Error ? err.message : String(err),
            });
          }
          return;
        }
      }

      // 5. Check whether local Builder Graid backend is running; if not (e.g. GitHub Pages), show static viewer landing
      try {
        const health = await fetch('/api/health', { signal: AbortSignal.timeout(1500) });
        if (health.ok) {
          if (!cancelled) setBoot({ mode: 'studio' });
          return;
        }
      } catch {
        // Static hosting without local backend
      }

      if (!cancelled) {
        setBoot({ mode: 'static_landing' });
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  if (boot.mode === 'loading') {
    return (
      <div className="h-screen w-screen bg-[#0f1318] flex items-center justify-center text-slate-400 font-mono-arch text-sm">
        Loading Builder Graid...
      </div>
    );
  }

  if (boot.mode === 'studio') {
    return <App />;
  }

  if (boot.mode === 'viewer') {
    return (
      <SharedViewer
        initialProject={boot.project}
        initialView={boot.defaultView}
        initialOptionId={boot.defaultOptionId}
      />
    );
  }

  return (
    <StaticViewerLanding
      error={boot.error}
      onLoadProject={(project, view = '3d') =>
        setBoot({ mode: 'viewer', project, defaultView: view })
      }
    />
  );
};
