import React, { useRef } from 'react';
import {
  Box,
  Compass,
  Columns2,
  FileOutput,
  FolderPlus,
  GitCompare,
  Layers,
  MessageSquare,
  Pencil,
  Plug,
  Plus,
  Redo2,
  Ruler,
  Share2,
  Table2,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { Project, UnitSystem } from '@shared/schema';
import type { ProjectSummary } from '../api';

export type WorkspaceTab = 'plan' | 'elevations' | '3d' | 'compare' | 'schedules' | 'export';

interface TopBarProps {
  projects: ProjectSummary[];
  project: Project;
  workspace: WorkspaceTab;
  onWorkspaceChange: (tab: WorkspaceTab) => void;
  onSelectProject: (id: string) => void;
  onSelectOption: (optionId: string) => void;
  onCloneOption: () => void;
  onToggleUnits: (units: UnitSystem) => void;
  onNewProjectOpen: () => void;
  onRenameProjectOpen: () => void;
  onDeleteProjectOpen: () => void;
  onImportJson: (file: File) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  openPinCount: number;
  reviewOpen: boolean;
  onToggleReview: () => void;
  wsConnected: boolean;
  onOpenMcpHelp: () => void;
  onOpenShare: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projects,
  project,
  workspace,
  onWorkspaceChange,
  onSelectProject,
  onSelectOption,
  onCloneOption,
  onToggleUnits,
  onNewProjectOpen,
  onRenameProjectOpen,
  onDeleteProjectOpen,
  onImportJson,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  openPinCount,
  reviewOpen,
  onToggleReview,
  wsConnected,
  onOpenMcpHelp,
  onOpenShare,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode }> = [
    { id: 'plan', label: 'Floor Plan', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'elevations', label: 'Elevations', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: '3d', label: '3D View', icon: <Box className="w-3.5 h-3.5" /> },
    { id: 'compare', label: 'Compare', icon: <GitCompare className="w-3.5 h-3.5" /> },
    { id: 'schedules', label: 'Schedules & NKBA', icon: <Table2 className="w-3.5 h-3.5" /> },
    { id: 'export', label: 'Sheets & Export', icon: <FileOutput className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="no-print bg-[#131820] border-b border-slate-800/90 select-none">
      {/* Row 1: Brand, Project Switcher, Workspace Tabs, Controls */}
      <div className="h-12 px-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-sm shadow-amber-900/40">
              <Columns2 className="w-4 h-4 text-slate-950 stroke-[2.4]" />
            </div>
            <div className="leading-none">
              <div className="text-[13px] font-bold tracking-tight text-slate-100">
                BUILDER GRAID
              </div>
              <div className="text-[9.5px] font-mono-arch text-slate-400 tracking-wider uppercase">
                Kitchen Plans &amp; MCP
              </div>
            </div>
          </div>

          <select
            aria-label="Active Project"
            value={project.id}
            onChange={(e) => onSelectProject(e.target.value)}
            className="bg-slate-900/90 border border-slate-700/80 text-slate-100 text-xs font-medium rounded-md px-2.5 py-1.5 max-w-[210px] truncate focus:outline-none focus:border-amber-500"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            onClick={onNewProjectOpen}
            title="New Kitchen Project"
            className="p-1.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onRenameProjectOpen}
            title="Rename Active Project"
            className="p-1.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-amber-300 transition"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onDeleteProjectOpen}
            disabled={projects.length <= 1}
            title={
              projects.length <= 1
                ? 'Create another project before deleting the last one'
                : 'Delete Active Project'
            }
            className="p-1.5 rounded-md bg-slate-800/80 hover:bg-rose-950/80 disabled:opacity-35 disabled:hover:bg-slate-800/80 text-slate-300 hover:text-rose-300 disabled:hover:text-slate-300 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            title="Import .bgraid.json Project"
            className="p-1.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.bgraid.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportJson(f);
              e.target.value = '';
            }}
          />
        </div>

        {/* Center Workspace Tabs */}
        <nav className="flex items-center bg-slate-950/70 p-0.5 rounded-lg border border-slate-800/90 overflow-x-auto shrink-0">
          {tabs.map((tab) => {
            const active = workspace === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onWorkspaceChange(tab.id)}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Undo/Redo, Units Toggle, Review Pins, MCP Status */}
        <div className="flex items-center gap-2">
          <div className="flex items-center border border-slate-800 rounded-md overflow-hidden">
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Cmd+Z)"
              className="p-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-35 text-slate-300"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Cmd+Shift+Z)"
              className="p-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-35 text-slate-300 border-l border-slate-800"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Persisted Imperial / Metric Toggle */}
          <div
            title="Measurement units (saved in project file)"
            className="flex items-center bg-slate-900 border border-slate-700/80 rounded-md p-0.5 text-[11px] font-mono-arch"
          >
            <Ruler className="w-3 h-3 text-slate-400 mx-1.5" />
            <button
              onClick={() => onToggleUnits('imperial')}
              className={`px-2 py-0.5 rounded transition ${
                project.meta.units === 'imperial'
                  ? 'bg-slate-200 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              FT/IN
            </button>
            <button
              onClick={() => onToggleUnits('metric')}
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
            onClick={onToggleReview}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition ${
              reviewOpen
                ? 'bg-sky-500/20 border-sky-500/60 text-sky-200'
                : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Review</span>
            {openPinCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
                {openPinCount}
              </span>
            )}
          </button>

          <button
            onClick={onOpenShare}
            title="Share interactive Floor Plan, Elevations & 3D Walkthrough"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-300 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>

          <button
            onClick={onOpenMcpHelp}
            title="MCP Server Connection Details"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-mono-arch border transition ${
              wsConnected
                ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/60'
                : 'bg-rose-950/60 border-rose-700/60 text-rose-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
              }`}
            />
            <Plug className="w-3 h-3" />
            <span>MCP</span>
          </button>
        </div>
      </div>

      {/* Row 2: Option Switcher Strip */}
      <div className="h-9 px-3 bg-[#0f141b] border-t border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto py-1">
          <span className="text-[10px] font-mono-arch uppercase tracking-wider text-slate-500 mr-1 shrink-0">
            Design Options:
          </span>
          {project.options.map((opt) => {
            const active = opt.id === project.activeOptionId;
            return (
              <button
                key={opt.id}
                onClick={() => onSelectOption(opt.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition flex items-center gap-1.5 ${
                  active
                    ? 'bg-slate-800 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <span>{opt.name}</span>
                {opt.annotations.filter((a) => a.status === 'open').length > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                )}
              </button>
            );
          })}
          <button
            onClick={onCloneOption}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-400 hover:text-amber-300 hover:bg-slate-800/70 border border-dashed border-slate-700 transition shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Clone Option</span>
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-3 text-[11px] text-slate-400 font-mono-arch shrink-0">
          <span>
            SHELL: {project.meta.units === 'imperial'
              ? `${Math.floor(project.room.width / 12)}'-${project.room.width % 12}" × ${Math.floor(project.room.depth / 12)}'-${project.room.depth % 12}"`
              : `${Math.round(project.room.width * 25.4)} × ${Math.round(project.room.depth * 25.4)} mm`}
          </span>
          <span className="text-slate-600">|</span>
          <span>CLG: {project.meta.units === 'imperial' ? `${Math.floor(project.room.ceilingHeight / 12)}'-${project.room.ceilingHeight % 12}"` : `${Math.round(project.room.ceilingHeight * 25.4)} mm`}</span>
        </div>
      </div>
    </header>
  );
};
