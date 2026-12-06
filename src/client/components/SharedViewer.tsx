import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Columns2,
  Compass,
  FolderOpen,
  Info,
  Layers,
  Ruler,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_LAYERS,
  ProjectSchema,
  type LayerVisibility,
  type Project,
  type UnitSystem,
} from '@shared/schema';
import type { SharedViewTab } from '@shared/shareCodec';
import { createStarterProject } from '@shared/templates';
import { formatArchDim } from '@shared/units';
import { ElevationCanvas } from './ElevationCanvas';
import { Kitchen3DView } from './Kitchen3DView';
import { PlanCanvas } from './PlanCanvas';

interface SharedViewerProps {
  initialProject: Project;
  initialView?: SharedViewTab;
  initialOptionId?: string;
}

export const SharedViewer: React.FC<SharedViewerProps> = ({
  initialProject,
  initialView = '3d',
  initialOptionId,
}) => {
  const [project, setProject] = useState<Project>(() => {
    if (
      initialOptionId &&
      initialProject.options.some((o) => o.id === initialOptionId)
    ) {
      return { ...initialProject, activeOptionId: initialOptionId };
    }
    return initialProject;
  });
  const [tab, setTab] = useState<SharedViewTab>(initialView);
  const [activeWallId, setActiveWallId] = useState<string>('wall-north');
  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYERS);
  const [infoOpen, setInfoOpen] = useState(false);

  const activeOption = useMemo(
    () =>
      project.options.find((o) => o.id === project.activeOptionId) ??
      project.options[0],
    [project]
  );

  const setUnits = (units: UnitSystem) => {
    setProject((prev) => ({
      ...prev,
      meta: { ...prev.meta, units },
    }));
  };

  const tabs: Array<{ id: SharedViewTab; label: string; icon: React.ReactNode }> = [
    { id: 'plan', label: 'Floor Plan', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'elevations', label: 'Elevations', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: '3d', label: '3D Walkthrough', icon: <Box className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0f1318] text-slate-100 overflow-hidden">
      {/* Clean Presentation Header */}
      <header className="bg-[#131820] border-b border-slate-800/90 select-none">
        <div className="h-12 px-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shrink-0">
              <Columns2 className="w-4 h-4 text-slate-950 stroke-[2.4]" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-100 truncate">
                  {project.meta.name}
                </span>
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[9.5px] font-mono-arch uppercase text-amber-300 shrink-0">
                  Shared View
                </span>
              </div>
              {project.meta.address && (
                <div className="text-[10.5px] text-slate-400 truncate">
                  {project.meta.address}
                </div>
              )}
            </div>
          </div>

          {/* Focused 3-Tab Viewer Nav */}
          <nav className="flex items-center bg-slate-950/70 p-0.5 rounded-lg border border-slate-800/90 shrink-0">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
                  tab === t.id
                    ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          {/* Right Controls: Units + Specs Info */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center bg-slate-900 border border-slate-700/80 rounded-md p-0.5 text-[11px] font-mono-arch">
              <Ruler className="w-3 h-3 text-slate-400 mx-1.5" />
              <button
                onClick={() => setUnits('imperial')}
                className={`px-2 py-0.5 rounded transition ${
                  project.meta.units === 'imperial'
                    ? 'bg-slate-200 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                FT/IN
              </button>
              <button
                onClick={() => setUnits('metric')}
                className={`px-2 py-0.5 rounded transition ${
                  project.meta.units === 'metric'
                    ? 'bg-slate-200 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                MM
              </button>
            </div>

            <button
              onClick={() => setInfoOpen((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition ${
                infoOpen
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Specs</span>
            </button>
          </div>
        </div>

        {/* Option Switcher Strip */}
        <div className="h-9 px-3 bg-[#0f141b] border-t border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto py-1">
            <span className="text-[10px] font-mono-arch uppercase tracking-wider text-slate-500 mr-1 shrink-0">
              Options:
            </span>
            {project.options.map((opt) => {
              const active = opt.id === activeOption.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => setProject((p) => ({ ...p, activeOptionId: opt.id }))}
                  className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition ${
                    active
                      ? 'bg-slate-800 text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  {opt.name}
                </button>
              );
            })}
          </div>
          <div className="hidden lg:flex items-center gap-2 text-[11px] font-mono-arch text-slate-400 shrink-0">
            <span>
              {formatArchDim(project.room.width, project.meta.units)} ×{' '}
              {formatArchDim(project.room.depth, project.meta.units)}
            </span>
            <span className="text-slate-600">|</span>
            <span>CLG {formatArchDim(project.room.ceilingHeight, project.meta.units)}</span>
          </div>
        </div>
      </header>

      {/* Main Read-Only Workspace */}
      <main className="flex-1 flex min-h-0 overflow-hidden relative">
        {tab === 'plan' && (
          <PlanCanvas
            project={project}
            option={activeOption}
            layers={layers}
            onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
            selection={null}
            onSelect={() => {}}
            onMoveElement={() => {}}
            onMoveMep={() => {}}
            onRotateElement={() => {}}
            onDuplicateElement={() => {}}
            onDeleteSelection={() => {}}
            onJumpToElevation={(wallId) => {
              setActiveWallId(wallId);
              setTab('elevations');
            }}
            onDropPin={() => {}}
            readOnly
          />
        )}

        {tab === 'elevations' && (
          <ElevationCanvas
            project={project}
            option={activeOption}
            activeWallId={activeWallId}
            onSelectWall={setActiveWallId}
            selection={null}
            onSelect={() => {}}
            onDropElevationPin={() => {}}
            showMep={layers.electrical || layers.plumbing || layers.lighting || layers.gasVent}
            readOnly
          />
        )}

        {tab === '3d' && <Kitchen3DView project={project} option={activeOption} />}

        {/* Optional Read-Only Specs Drawer */}
        {infoOpen && (
          <aside className="w-72 shrink-0 bg-[#131820] border-l border-slate-800 p-4 overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-arch font-bold uppercase tracking-wider text-amber-400">
                Design Summary
              </span>
              <button onClick={() => setInfoOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <div className="font-semibold text-slate-100">{activeOption.name}</div>
              {activeOption.summary && (
                <p className="text-slate-300 mt-1 leading-relaxed">{activeOption.summary}</p>
              )}
            </div>
            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="text-[10px] font-mono-arch uppercase text-slate-400">
                Finish Palette
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Cabinets</div>
                <div className="text-slate-200">{activeOption.finishPalette.cabinetColor}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Countertops</div>
                <div className="text-slate-200">{activeOption.finishPalette.countertopMaterial}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Backsplash</div>
                <div className="text-slate-200">{activeOption.finishPalette.backsplashMaterial}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Hardware</div>
                <div className="text-slate-200">{activeOption.finishPalette.hardwareFinish}</div>
              </div>
            </div>
            <div className="border-t border-slate-800 pt-3 text-[11px] text-slate-400 space-y-1 font-mono-arch">
              <div>
                Room: {formatArchDim(project.room.width, project.meta.units)} ×{' '}
                {formatArchDim(project.room.depth, project.meta.units)}
              </div>
              <div>Ceiling: {formatArchDim(project.room.ceilingHeight, project.meta.units)}</div>
              <div>Elements: {activeOption.elements.length}</div>
            </div>
          </aside>
        )}
      </main>
    </div>
  );
};

/**
 * Static-host landing page shown when Builder Graid is deployed to GitHub Pages
 * and opened without a ?gist=, ?project=, or #share= parameter.
 */
export const StaticViewerLanding: React.FC<{
  error?: string | null;
  onLoadProject: (project: Project, view?: SharedViewTab) => void;
}> = ({ error, onLoadProject }) => {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(error ?? null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleLoadUrlOrGist = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    setLoading(true);
    setLocalError(null);
    try {
      let jsonText: string;
      // Support raw Gist ID or gist.github.com URL
      const gistIdMatch =
        raw.match(/^[a-f0-9]{16,40}$/i)?.[0] ??
        raw.match(/gist\.github\.com\/(?:[^/]+\/)?([a-f0-9]{16,40})/i)?.[1];
      if (gistIdMatch) {
        const res = await fetch(`https://api.github.com/gists/${gistIdMatch}`);
        if (!res.ok) throw new Error(`Could not fetch GitHub Gist (${res.status})`);
        const gist = await res.json();
        const files = Object.values(gist.files ?? {}) as Array<{
          filename?: string;
          content?: string;
          raw_url?: string;
        }>;
        const target =
          files.find((f) => f.filename?.endsWith('.json')) ?? files[0];
        if (!target) throw new Error('Gist contains no JSON file');
        jsonText =
          target.content ?? (await fetch(target.raw_url!).then((r) => r.text()));
      } else {
        const res = await fetch(raw);
        if (!res.ok) throw new Error(`Failed to fetch URL (${res.status})`);
        jsonText = await res.text();
      }
      const parsed = ProjectSchema.parse(JSON.parse(jsonText));
      onLoadProject(parsed, '3d');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to load shared project');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-[#0f1318] text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl bg-[#131820] border border-slate-800 p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
            <Columns2 className="w-5 h-5 text-slate-950 stroke-[2.4]" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-100">Builder Graid Viewer</h1>
            <p className="text-xs text-slate-400">
              Interactive Floor Plans, Interior Elevations &amp; 3D Kitchen Walkthrough
            </p>
          </div>
        </div>

        {localError && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-700/60 text-xs text-rose-200">
            {localError}
          </div>
        )}

        <form onSubmit={handleLoadUrlOrGist} className="space-y-2.5">
          <label className="text-[11px] font-mono-arch uppercase text-slate-400 block">
            Open from GitHub Gist ID or Raw .bgraid.json URL
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Gist ID or https://raw.githubusercontent.com/..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
            >
              {loading ? 'Loading...' : 'Open'}
            </button>
          </div>
        </form>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            onClick={() => fileRef.current?.click()}
            className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 transition"
          >
            <FolderOpen className="w-4 h-4 text-sky-400" />
            <span>Open .bgraid.json</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.bgraid.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const parsed = ProjectSchema.parse(JSON.parse(await f.text()));
                onLoadProject(parsed, '3d');
              } catch (err) {
                setLocalError(err instanceof Error ? err.message : 'Invalid project file');
              }
            }}
          />

          <button
            onClick={() => onLoadProject(createStarterProject(), '3d')}
            className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center justify-center gap-2 transition"
          >
            <Sparkles className="w-4 h-4" />
            <span>View Demo Kitchen</span>
          </button>
        </div>
      </div>
    </div>
  );
};
