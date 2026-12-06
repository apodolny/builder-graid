import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  Link2,
  Share2,
  X,
} from 'lucide-react';
import type { Project } from '@shared/schema';
import {
  buildViewerShareUrl,
  encodeProjectToHash,
  prepareProjectForShare,
  type SharedViewTab,
} from '@shared/shareCodec';

interface ShareModalProps {
  project: Project;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const VIEWER_URL_STORAGE_KEY = 'builder-graid:pages-viewer-url';

export const ShareModal: React.FC<ShareModalProps> = ({ project, onClose, onToast }) => {
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>(() =>
    project.options.map((o) => o.id)
  );
  const [defaultView, setDefaultView] = useState<SharedViewTab>('3d');
  const [includeAnnotations, setIncludeAnnotations] = useState(false);

  const [viewerBaseUrl, setViewerBaseUrl] = useState<string>(
    () =>
      localStorage.getItem(VIEWER_URL_STORAGE_KEY) ??
      `${window.location.origin}/`
  );

  const [hashUrl, setHashUrl] = useState<string>('');
  const [hashLength, setHashLength] = useState<number>(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [gistPublic, setGistPublic] = useState(false);
  const [publishingGist, setPublishingGist] = useState(false);
  const [gistResult, setGistResult] = useState<{
    gistId: string;
    gistUrl: string;
    rawUrl: string;
    viewerUrl: string;
  } | null>(null);
  const [gistError, setGistError] = useState<string | null>(null);

  const [downloadingHtml, setDownloadingHtml] = useState(false);

  // Recompute compressed #share= link whenever options/settings change
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const prepared = prepareProjectForShare(project, {
        optionIds: selectedOptionIds,
        defaultOptionId: selectedOptionIds.includes(project.activeOptionId)
          ? project.activeOptionId
          : selectedOptionIds[0],
        includeAnnotations,
      });
      const payload = await encodeProjectToHash(prepared);
      if (cancelled) return;
      const url = buildViewerShareUrl(viewerBaseUrl || `${window.location.origin}/`, {
        hashPayload: payload,
        view: defaultView,
      });
      setHashUrl(url);
      setHashLength(url.length);
    })();
    return () => {
      cancelled = true;
    };
  }, [project, selectedOptionIds, defaultView, includeAnnotations, viewerBaseUrl]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onToast('Copied shareable link to clipboard');
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const toggleOption = (id: string) => {
    setSelectedOptionIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleDownloadStandaloneHtml = async () => {
    setDownloadingHtml(true);
    try {
      const qs = new URLSearchParams();
      qs.set('view', defaultView);
      qs.set('options', selectedOptionIds.join(','));
      if (!includeAnnotations) qs.set('stripAnnotations', '1');
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/export/share-html?${qs.toString()}`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed' }));
        throw new Error(err.error || 'Export failed');
      }
      const html = await res.text();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.id}-share.html`;
      a.click();
      URL.revokeObjectURL(url);
      onToast(`Downloaded self-contained ${project.id}-share.html`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Standalone HTML export failed');
    } finally {
      setDownloadingHtml(false);
    }
  };

  const handlePublishGist = async () => {
    setPublishingGist(true);
    setGistError(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/publish-gist`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            optionIds: selectedOptionIds,
            defaultView,
            includeAnnotations,
            isPublic: gistPublic,
            viewerBaseUrl: viewerBaseUrl.trim() || `${window.location.origin}/`,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to publish GitHub Gist');
      }
      setGistResult(data);
      onToast('Published project to GitHub Gist');
    } catch (err) {
      setGistError(err instanceof Error ? err.message : 'Gist publish failed');
    } finally {
      setPublishingGist(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#131820] border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Share Interactive Floor Plan, Elevations &amp; 3D Model
              </h2>
              <p className="text-[11px] text-slate-400">
                100% static read-only viewer — host on GitHub Pages, Gist, or open offline
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Scope Settings: Which Options + Default Landing View */}
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono-arch uppercase tracking-wider text-slate-400">
                Included Design Options ({selectedOptionIds.length}/{project.options.length})
              </span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAnnotations}
                    onChange={(e) => setIncludeAnnotations(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Include review pins</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] text-slate-400">Default Tab:</span>
                  <select
                    value={defaultView}
                    onChange={(e) => setDefaultView(e.target.value as SharedViewTab)}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-100"
                  >
                    <option value="3d">3D Walkthrough</option>
                    <option value="plan">Floor Plan</option>
                    <option value="elevations">Elevations</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {project.options.map((opt) => {
                const checked = selectedOptionIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleOption(opt.id)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] transition ${
                      checked
                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-200 font-medium'
                        : 'bg-slate-950 border-slate-800 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {opt.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Method 1: One-Click Self-Contained Standalone HTML */}
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-amber-400" />
                <span className="font-semibold text-slate-100">
                  1. Standalone Single-File HTML (GitHub Pages / Offline)
                </span>
              </div>
              <span className="text-[10px] font-mono-arch text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                Easiest for GitHub
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Exports one completely self-contained <code className="text-slate-200">.html</code> file
              containing the full interactive Floor Plan, Interior Elevations, and 3D Walkthrough with your
              kitchen baked in. Rename to <code className="text-slate-200">index.html</code> in any GitHub
              repo with GitHub Pages enabled (or open directly offline).
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={handleDownloadStandaloneHtml}
                disabled={downloadingHtml}
                className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {downloadingHtml ? 'Bundling HTML...' : `Download ${project.id}-share.html`}
                </span>
              </button>
            </div>
          </div>

          {/* Hosted GitHub Pages Viewer Base URL (shared by Methods 2 & 3) */}
          <div className="space-y-1.5">
            <label className="text-[10.5px] font-mono-arch uppercase tracking-wider text-slate-400 block">
              Hosted GitHub Pages Viewer URL (for Shareable Links below)
            </label>
            <input
              type="url"
              value={viewerBaseUrl}
              onChange={(e) => {
                setViewerBaseUrl(e.target.value);
                localStorage.setItem(VIEWER_URL_STORAGE_KEY, e.target.value);
              }}
              placeholder="https://<username>.github.io/builder-graid/"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 font-mono-arch text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
            />
            <p className="text-[10.5px] text-slate-500">
              Push this repo to GitHub with Pages enabled (workflow included at{' '}
              <code className="text-slate-400">.github/workflows/pages.yml</code>), then paste your{' '}
              <code className="text-slate-400">github.io</code> URL above.
            </p>
          </div>

          {/* Method 2: Publish to GitHub Gist (Short Shareable Link via gh CLI) */}
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-400" />
                <span className="font-semibold text-slate-100">
                  2. Publish to GitHub Gist (Short Clean Link)
                </span>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gistPublic}
                  onChange={(e) => setGistPublic(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>Public Gist (unchecked = Secret)</span>
              </label>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Uploads the selected project snapshot to a GitHub Gist using your local{' '}
              <code className="text-slate-200">gh</code> CLI and returns a clean{' '}
              <code className="text-slate-200">?gist=&lt;id&gt;</code> viewer link.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={handlePublishGist}
                disabled={publishingGist}
                className="px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-200 font-semibold text-xs flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{publishingGist ? 'Publishing via gh CLI...' : 'Publish Gist & Get Link'}</span>
              </button>
            </div>

            {gistError && (
              <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-700/50 text-[11px] text-rose-200">
                {gistError}
              </div>
            )}

            {gistResult && (
              <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-700/50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-300">
                    Shareable Viewer Link Ready
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyText(gistResult.viewerUrl, 'gist')}
                      className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 text-[11px]"
                    >
                      {copiedKey === 'gist' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>Copy Link</span>
                    </button>
                    <a
                      href={gistResult.gistUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Gist</span>
                    </a>
                  </div>
                </div>
                <input
                  readOnly
                  value={gistResult.viewerUrl}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 font-mono-arch text-[11px] text-emerald-200"
                />
              </div>
            )}
          </div>

          {/* Method 3: Zero-Upload Compressed #share= Link */}
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-violet-400" />
                <span className="font-semibold text-slate-100">
                  3. Direct Compressed URL Link (Zero Upload)
                </span>
              </div>
              <span className="text-[10px] font-mono-arch text-slate-400">
                {(hashLength / 1024).toFixed(1)} KB URL
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Encodes the gzip-compressed project directly into the <code className="text-slate-200">#share=</code> URL
              hash — no file hosting needed. Best for 1–3 options (use Standalone HTML or Gist for very large projects).
            </p>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={hashUrl}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono-arch text-[11px] text-slate-300 truncate"
              />
              <button
                onClick={() => copyText(hashUrl, 'hash')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center gap-1.5 shrink-0"
              >
                {copiedKey === 'hash' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
              <a
                href={hashUrl}
                target="_blank"
                rel="noreferrer"
                title="Preview Shared Viewer in New Tab"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Preview</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
