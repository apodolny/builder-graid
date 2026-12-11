import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Plug, X } from 'lucide-react';
import type { CatalogItem, MepCatalogItem } from '@shared/catalog';
import {
  DEFAULT_LAYERS,
  type AnnotationCategory,
  type CostRule,
  type DesignOption,
  type KitchenElement,
  type LayerVisibility,
  type MepItem,
  type Opening,
  type OpeningType,
  type Project,
  type ReviewAnnotation,
  type Rotation,
  type SpaceType,
  type UnitSystem,
} from '@shared/schema';
import {
  buildDiningSetElements,
  createExteriorWalls,
  createStandardWalls,
  makeId,
} from '@shared/templates';
import { parseDimension } from '@shared/units';
import {
  apiAutoGenerateMep,
  apiCreateProject,
  apiDeleteProject,
  apiGetProject,
  apiImportProject,
  apiListProjects,
  apiRedo,
  apiRenameProject,
  apiSaveProject,
  apiUndo,
  useBuilderGraidWs,
  type ProjectSummary,
} from './api';
import { CompareView } from './components/CompareView';
import {
  createCustomApplianceElement,
  CustomApplianceModal,
  type CustomApplianceDraft,
} from './components/CustomApplianceModal';
import { ElevationCanvas } from './components/ElevationCanvas';
import { ExportView } from './components/ExportView';
import { InspectorPanel } from './components/InspectorPanel';
import { Kitchen3DView } from './components/Kitchen3DView';
import { LibrarySidebar } from './components/LibrarySidebar';
import { PlanCanvas, type SelectionTarget } from './components/PlanCanvas';
import { ReviewDrawer } from './components/ReviewDrawer';
import { SchedulesView } from './components/SchedulesView';
import { ShareModal } from './components/ShareModal';
import { TopBar, type WorkspaceTab } from './components/TopBar';

export const App: React.FC = () => {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceTab>('plan');
  const [activeWallId, setActiveWallId] = useState<string>('wall-north');
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');
  const [compareMode, setCompareMode] = useState<'side-by-side' | 'overlay'>('side-by-side');

  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYERS);
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [renameProjectOpen, setRenameProjectOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [projectActionBusy, setProjectActionBusy] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [customApplianceOpen, setCustomApplianceOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // New project form state
  const [npSpaceType, setNpSpaceType] = useState<SpaceType>('kitchen');
  const [npName, setNpName] = useState('Cedar St. Kitchen');
  const [npWidth, setNpWidth] = useState("14'-0\"");
  const [npDepth, setNpDepth] = useState("12'-0\"");
  const [npCeiling, setNpCeiling] = useState("8'-0\"");
  const [npUnits, setNpUnits] = useState<UnitSystem>('imperial');
  const [npStyle, setNpStyle] = useState('l_shape_island');

  const handleSelectNewSpaceType = (nextSpace: SpaceType) => {
    setNpSpaceType(nextSpace);
    if (nextSpace === 'closet') {
      setNpName('Primary Walk-In Closet');
      setNpWidth("10'-0\"");
      setNpDepth("9'-0\"");
      setNpCeiling("8'-0\"");
      setNpStyle('walk_in_u_closet');
    } else if (nextSpace === 'exterior') {
      setNpName('Backyard Patio & Garden');
      setNpWidth("30'-0\"");
      setNpDepth("24'-0\"");
      setNpCeiling("9'-0\"");
      setNpStyle('backyard_patio_lounge');
    } else {
      setNpName('Cedar St. Kitchen');
      setNpWidth("14'-0\"");
      setNpDepth("12'-0\"");
      setNpCeiling("8'-0\"");
      setNpStyle('l_shape_island');
    }
  };

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const loadProject = useCallback(async (id: string) => {
    const res = await apiGetProject(id);
    setProject(res.project);
    setCanUndo(res.canUndo);
    setCanRedo(res.canRedo);
    setCompareAId(res.project.options[0]?.id ?? '');
    setCompareBId(res.project.options[1]?.id ?? res.project.options[0]?.id ?? '');
    setSelection(null);
  }, []);

  const refreshProjects = useCallback(async () => {
    const list = await apiListProjects();
    setProjects(list);
    return list;
  }, []);

  useEffect(() => {
    refreshProjects().then((list) => {
      if (list[0]) loadProject(list[0].id);
    });
  }, [refreshProjects, loadProject]);

  // Real-time WebSocket sync from MCP server or other tabs
  const { connected: wsConnected } = useBuilderGraidWs({
    onProjectUpdated: (updated, source, msg) => {
      refreshProjects();
      setProject((cur) => {
        if (!cur || cur.id === updated.id) return updated;
        return cur;
      });
      if (source === 'mcp' && msg) {
        showToast(msg);
      }
    },
    onProjectDeleted: (deletedId) => {
      refreshProjects().then((list) => {
        if (project?.id === deletedId && list[0]) {
          loadProject(list[0].id);
        }
      });
    },
    onUiFocus: (ev) => {
      if (ev.projectId && ev.projectId !== project?.id) {
        loadProject(ev.projectId);
      }
      if (ev.workspace) setWorkspace(ev.workspace);
      if (ev.wallId) setActiveWallId(ev.wallId);
      if (ev.compareOptionId) setCompareBId(ev.compareOptionId);
      if (ev.compareMode) setCompareMode(ev.compareMode);
      if (ev.layers) setLayers((prev) => ({ ...prev, ...ev.layers }));
      if (ev.toast) showToast(ev.toast);
    },
  });

  const persist = useCallback(
    async (next: Project) => {
      setProject(next);
      try {
        const res = await apiSaveProject(next);
        setCanUndo(res.canUndo);
        setCanRedo(res.canRedo);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Save failed');
      }
    },
    [showToast]
  );

  const mutateActiveOption = useCallback(
    (mutator: (opt: DesignOption) => DesignOption, saveNow = true) => {
      setProject((cur) => {
        if (!cur) return cur;
        const next: Project = {
          ...cur,
          options: cur.options.map((o) =>
            o.id === cur.activeOptionId
              ? { ...mutator(structuredClone(o)), updatedAt: new Date().toISOString() }
              : o
          ),
        };
        if (saveNow) {
          apiSaveProject(next)
            .then((res) => {
              setCanUndo(res.canUndo);
              setCanRedo(res.canRedo);
            })
            .catch(() => {});
        }
        return next;
      });
    },
    []
  );

  const activeOption =
    project?.options.find((o) => o.id === project.activeOptionId) ?? project?.options[0] ?? null;

  const handleUndo = useCallback(async () => {
    if (!project || !canUndo) return;
    const res = await apiUndo(project.id);
    setProject(res.project);
    setCanUndo(res.canUndo);
    setCanRedo(res.canRedo);
    showToast('Undid last edit');
  }, [project, canUndo, showToast]);

  const handleRedo = useCallback(async () => {
    if (!project || !canRedo) return;
    const res = await apiRedo(project.id);
    setProject(res.project);
    setCanUndo(res.canUndo);
    setCanRedo(res.canRedo);
    showToast('Redid edit');
  }, [project, canRedo, showToast]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection || !project) return;
    if (selection.kind === 'element') {
      mutateActiveOption((o) => ({
        ...o,
        elements: o.elements.filter((e) => e.id !== selection.id),
      }));
    } else if (selection.kind === 'mep') {
      mutateActiveOption((o) => ({
        ...o,
        mep: o.mep.filter((m) => m.id !== selection.id),
      }));
    } else if (selection.kind === 'opening') {
      const next: Project = {
        ...project,
        room: {
          ...project.room,
          openings: project.room.openings.filter((o) => o.id !== selection.id),
        },
      };
      persist(next);
    } else if (selection.kind === 'annotation') {
      mutateActiveOption((o) => ({
        ...o,
        annotations: o.annotations.filter((a) => a.id !== selection.id),
      }));
    }
    setSelection(null);
  }, [selection, project, mutateActiveOption, persist]);

  const handleRotateElement = useCallback(
    (id: string) => {
      mutateActiveOption((o) => ({
        ...o,
        elements: o.elements.map((e) =>
          e.id === id ? { ...e, rotation: (((e.rotation + 90) % 360) as Rotation) } : e
        ),
      }));
    },
    [mutateActiveOption]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key === 'r' || e.key === 'R') {
        if ((workspace === 'plan' || workspace === 'elevations') && selection?.kind === 'element') {
          e.preventDefault();
          handleRotateElement(selection.id);
        }
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        if ((workspace === 'plan' || workspace === 'elevations') && selection) {
          e.preventDefault();
          handleDeleteSelection();
        }
      } else if (e.key === 'Escape') {
        setSelection(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleRotateElement, handleDeleteSelection, selection, workspace]);

  if (!project || !activeOption) {
    return (
      <div className="h-screen w-screen bg-[#0f1318] flex items-center justify-center text-slate-400 font-mono-arch text-sm">
        Loading Builder Graid Studio...
      </div>
    );
  }

  const handleAddElement = (item: CatalogItem) => {
    const el: KitchenElement = {
      id: makeId('el'),
      code: item.code,
      name: item.name,
      category: item.category,
      type: item.type,
      x: Math.round(project.room.width / 2 - item.width / 2),
      y: Math.round(project.room.depth / 2 - item.depth / 2),
      width: item.width,
      depth: item.depth,
      height: item.height,
      elevation: item.elevation,
      rotation: 0,
      doors: item.doors,
      drawers: item.drawers,
      hingeSide: item.hingeSide,
      doorStyle: item.doorStyle,
      doorMechanism: item.doorMechanism,
      doorsOpen: item.doorsOpen,
      interiorConfig: item.interiorConfig ? { ...item.interiorConfig } : undefined,
      panelReady: item.panelReady,
      interiorLight: item.interiorLight,
      drawerHeights: item.drawerHeights,
      doorWidths: item.doorWidths,
      countertop: item.countertop,
      overhang: item.overhang,
      backFace: item.backFace,
      customModel: item.customModel ? { ...item.customModel } : undefined,
      unitCost: item.defaultCost,
    };
    mutateActiveOption((o) => ({ ...o, elements: [...o.elements, el] }));
    setSelection({ kind: 'element', id: el.id });
    showToast(`Added ${el.name}`);
  };

  const handleAddCustomAppliance = (draft: CustomApplianceDraft) => {
    const el = createCustomApplianceElement(
      draft,
      project.room.width,
      project.room.depth,
      makeId
    );
    mutateActiveOption((o) => ({ ...o, elements: [...o.elements, el] }));
    setSelection({ kind: 'element', id: el.id });
    showToast(`Added ${el.name}`);
  };

  const handleAddDiningSet = (preset: 'rect_4' | 'rect_6' | 'round_4') => {
    const isRound = preset === 'round_4';
    const w = isRound ? 48 : preset === 'rect_6' ? 78 : 60;
    const d = isRound ? 48 : preset === 'rect_6' ? 38 : 36;
    const chairCount = preset === 'rect_6' ? 6 : 4;
    const set = buildDiningSetElements({
      shape: isRound ? 'round' : 'rectangular',
      x: Math.round(project.room.width / 2 - w / 2),
      y: Math.round(project.room.depth / 2 - d / 2),
      width: w,
      depth: d,
      chairCount,
    });
    mutateActiveOption((o) => ({ ...o, elements: [...o.elements, ...set.elements] }));
    setSelection({ kind: 'element', id: set.table.id });
    showToast(`Added ${set.table.name} + ${set.seating.length} chairs`);
  };

  const handleAddMep = (item: MepCatalogItem) => {
    const m: MepItem = {
      id: makeId('mep'),
      category: item.category,
      type: item.type,
      label: item.label,
      x: Math.round(project.room.width / 2),
      y: Math.round(project.room.depth / 2),
      elevation: item.defaultElevation,
      voltage: item.voltage,
      amperage: item.amperage,
    };
    mutateActiveOption((o) => ({ ...o, mep: [...o.mep, m] }));
    setLayers((prev) => ({
      ...prev,
      electrical: prev.electrical || item.category === 'electrical',
      lighting: prev.lighting || item.category === 'lighting',
      plumbing: prev.plumbing || item.category === 'plumbing',
      gasVent: prev.gasVent || item.category === 'gas' || item.category === 'ventilation',
    }));
    setSelection({ kind: 'mep', id: m.id });
  };

  const handleAddOpening = (type: OpeningType) => {
    const op: Opening = {
      id: makeId('open'),
      wallId: project.room.walls[0]?.id ?? 'wall-north',
      type,
      label: type === 'window' ? 'New Window' : type === 'door' ? 'New Door' : 'Cased Opening',
      offset: 24,
      width: type === 'window' ? 48 : type === 'door' ? 32 : 42,
      height: type === 'window' ? 44 : 80,
      sillHeight: type === 'window' ? 42 : 0,
      swingDirection: type === 'door' ? 'in-left' : 'none',
    };
    persist({
      ...project,
      room: { ...project.room, openings: [...project.room.openings, op] },
    });
    setSelection({ kind: 'opening', id: op.id });
  };

  const handleCloneOption = () => {
    const now = new Date().toISOString();
    const cloned: DesignOption = {
      ...structuredClone(activeOption),
      id: makeId('opt'),
      name: `${activeOption.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    persist({
      ...project,
      activeOptionId: cloned.id,
      options: [...project.options, cloned],
    });
    setCompareAId(activeOption.id);
    setCompareBId(cloned.id);
    showToast(`Cloned "${activeOption.name}"`);
  };

  const handleDropPin = (view: 'plan' | 'elevation', x: number, y: number, wallId?: string) => {
    const title = window.prompt('Review pin comment title:', 'Check clearance / alignment');
    if (!title) return;
    const nextNum =
      activeOption.annotations.reduce((max, a) => Math.max(max, a.number), 0) + 1;
    const pin: ReviewAnnotation = {
      id: makeId('pin'),
      number: nextNum,
      view,
      wallId,
      x,
      y,
      category: 'design',
      status: 'open',
      author: 'user',
      title: title.trim(),
      body: '',
      createdAt: new Date().toISOString(),
      replies: [],
    };
    mutateActiveOption((o) => ({ ...o, annotations: [...o.annotations, pin] }));
    setSelection({ kind: 'annotation', id: pin.id });
    setReviewOpen(true);
  };

  const handleCreateNewProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseDimension(npWidth, npUnits) ?? (npSpaceType === 'exterior' ? 360 : npSpaceType === 'closet' ? 120 : 168);
    const d = parseDimension(npDepth, npUnits) ?? (npSpaceType === 'exterior' ? 288 : npSpaceType === 'closet' ? 108 : 144);
    const ch = parseDimension(npCeiling, npUnits) ?? (npSpaceType === 'exterior' ? 108 : 96);
    const created = await apiCreateProject({
      name:
        npName.trim() ||
        (npSpaceType === 'closet'
          ? 'New Closet'
          : npSpaceType === 'exterior'
            ? 'New Backyard'
            : 'New Kitchen'),
      spaceType: npSpaceType,
      width: w,
      depth: d,
      ceilingHeight: ch,
      units: npUnits,
      layoutStyle: npStyle,
    });
    await refreshProjects();
    await loadProject(created.id);
    setNewProjectOpen(false);
    setWorkspace('plan');
    showToast(`Created "${created.meta.name}"`);
  };

  const handleRenameProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    setProjectActionBusy(true);
    try {
      const res = await apiRenameProject(project.id, trimmed);
      setProject(res.project);
      setCanUndo(res.canUndo);
      setCanRedo(res.canRedo);
      await refreshProjects();
      setRenameProjectOpen(false);
      showToast(`Renamed project to "${res.project.meta.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rename failed');
    } finally {
      setProjectActionBusy(false);
    }
  };

  const handleDeleteProject = async () => {
    if (projects.length <= 1) {
      showToast('Create another project before deleting the last one');
      setDeleteProjectOpen(false);
      return;
    }
    const deletedName = project.meta.name;
    setProjectActionBusy(true);
    try {
      const res = await apiDeleteProject(project.id);
      const remaining = res.projects.length > 0 ? res.projects : await refreshProjects();
      setProjects(remaining);
      setDeleteProjectOpen(false);
      if (remaining[0]) {
        await loadProject(remaining[0].id);
      }
      showToast(`Deleted "${deletedName}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setProjectActionBusy(false);
    }
  };

  const openPinCount = activeOption.annotations.filter((a) => a.status === 'open').length;

  const mcpHttpConfig = JSON.stringify(
    {
      mcpServers: {
        'builder-graid': {
          serverUrl: `${window.location.origin}/mcp`,
        },
      },
    },
    null,
    2
  );

  const mcpStdioConfig = JSON.stringify(
    {
      mcpServers: {
        'builder-graid': {
          command: 'npm',
          args: ['run', 'mcp', '--silent'],
          cwd: '/Users/apodolny/builder-graid',
        },
      },
    },
    null,
    2
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0f1318] text-slate-100 overflow-hidden">
      <TopBar
        projects={projects}
        project={project}
        workspace={workspace}
        onWorkspaceChange={setWorkspace}
        onSelectProject={(id) => loadProject(id)}
        onSelectOption={(optionId) => {
          persist({ ...project, activeOptionId: optionId });
          setSelection(null);
        }}
        onCloneOption={handleCloneOption}
        onToggleUnits={(units) => {
          persist({ ...project, meta: { ...project.meta, units } });
          showToast(`Switched project units to ${units.toUpperCase()} (saved)`);
        }}
        onNewProjectOpen={() => setNewProjectOpen(true)}
        onRenameProjectOpen={() => {
          setRenameValue(project.meta.name);
          setRenameProjectOpen(true);
        }}
        onDeleteProjectOpen={() => setDeleteProjectOpen(true)}
        onImportJson={async (file) => {
          try {
            const text = await file.text();
            const imported = await apiImportProject(JSON.parse(text));
            await refreshProjects();
            await loadProject(imported.id);
            showToast(`Imported "${imported.meta.name}"`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Import failed');
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        openPinCount={openPinCount}
        reviewOpen={reviewOpen}
        onToggleReview={() => setReviewOpen((o) => !o)}
        wsConnected={wsConnected}
        onOpenMcpHelp={() => setMcpModalOpen(true)}
        onOpenShare={() => setShareModalOpen(true)}
      />

      {/* Main Studio Body */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        {(workspace === 'plan' || workspace === 'elevations') && (
          <LibrarySidebar
            units={project.meta.units}
            spaceType={project.meta.spaceType ?? 'kitchen'}
            onAddElement={handleAddElement}
            onOpenCustomAppliance={() => setCustomApplianceOpen(true)}
            onAddDiningSet={handleAddDiningSet}
            onAddMep={handleAddMep}
            onAddOpening={handleAddOpening}
            onAutoGenerateMep={async () => {
              const res = await apiAutoGenerateMep(project.id, activeOption.id);
              setProject(res.project);
              setLayers((l) => ({
                ...l,
                electrical: true,
                lighting: true,
                plumbing: true,
                gasVent: true,
              }));
              showToast('Auto-generated NEC/NKBA MEP & lighting layout');
            }}
          />
        )}

        {workspace === 'plan' && (
          <PlanCanvas
            project={project}
            option={activeOption}
            layers={layers}
            onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
            selection={selection}
            onSelect={(sel) => {
              setSelection(sel);
              if (sel?.kind === 'annotation') setReviewOpen(true);
            }}
            onMoveElement={(id, x, y, commit) => {
              mutateActiveOption(
                (o) => ({
                  ...o,
                  elements: o.elements.map((e) => (e.id === id ? { ...e, x, y } : e)),
                }),
                commit
              );
            }}
            onMoveMep={(id, x, y, commit) => {
              mutateActiveOption(
                (o) => ({
                  ...o,
                  mep: o.mep.map((m) => (m.id === id ? { ...m, x, y } : m)),
                }),
                commit
              );
            }}
            onRotateElement={handleRotateElement}
            onDuplicateElement={(id) => {
              const src = activeOption.elements.find((e) => e.id === id);
              if (!src) return;
              const dup: KitchenElement = {
                ...structuredClone(src),
                id: makeId('el'),
                x: src.x + 12,
                y: src.y + 12,
              };
              mutateActiveOption((o) => ({ ...o, elements: [...o.elements, dup] }));
              setSelection({ kind: 'element', id: dup.id });
            }}
            onDeleteSelection={handleDeleteSelection}
            onJumpToElevation={(wallId) => {
              setActiveWallId(wallId);
              setWorkspace('elevations');
            }}
            onDropPin={(x, y) => handleDropPin('plan', x, y)}
          />
        )}

        {workspace === 'elevations' && (
          <ElevationCanvas
            project={project}
            option={activeOption}
            activeWallId={activeWallId}
            onSelectWall={setActiveWallId}
            selection={selection}
            onSelect={(sel) => {
              setSelection(sel);
              if (sel?.kind === 'annotation') setReviewOpen(true);
            }}
            onDropElevationPin={(wallId, x, y) => handleDropPin('elevation', x, y, wallId)}
            showMep={layers.electrical || layers.plumbing || layers.lighting || layers.gasVent}
          />
        )}

        {workspace === '3d' && (
          <Kitchen3DView
            project={project}
            option={activeOption}
            selection={selection}
            onSelect={setSelection}
            onOpenCustomAppliance={() => setCustomApplianceOpen(true)}
          />
        )}

        {workspace === 'compare' && (
          <CompareView
            project={project}
            optionAId={compareAId || project.options[0].id}
            optionBId={compareBId || project.options[1]?.id || project.options[0].id}
            onChangeA={setCompareAId}
            onChangeB={setCompareBId}
            mode={compareMode}
            onModeChange={setCompareMode}
            onSelectActiveOption={(id) => {
              persist({ ...project, activeOptionId: id });
              setWorkspace('plan');
            }}
          />
        )}

        {workspace === 'schedules' && (
          <SchedulesView
            project={project}
            option={activeOption}
            onUpdateCostCatalog={(nextCatalog: Record<string, CostRule>) => {
              persist({ ...project, costCatalog: nextCatalog });
            }}
            onLocateElement={(elementId) => {
              setSelection({ kind: 'element', id: elementId });
              setWorkspace('plan');
            }}
          />
        )}

        {workspace === 'export' && (
          <ExportView
            project={project}
            option={activeOption}
            compareOptionId={compareBId}
            layers={layers}
            onUpdateMeta={(patch) => {
              persist({ ...project, meta: { ...project.meta, ...patch } });
            }}
          />
        )}

        {(workspace === 'plan' || workspace === 'elevations' || workspace === '3d') && !reviewOpen && (
          <InspectorPanel
            project={project}
            option={activeOption}
            selection={selection}
            onUpdateElement={(id, patch) => {
              mutateActiveOption((o) => ({
                ...o,
                elements: o.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
              }));
            }}
            onUpdateMep={(id, patch) => {
              mutateActiveOption((o) => ({
                ...o,
                mep: o.mep.map((m) => (m.id === id ? { ...m, ...patch } : m)),
              }));
            }}
            onUpdateOpening={(id, patch) => {
              persist({
                ...project,
                room: {
                  ...project.room,
                  openings: project.room.openings.map((o) =>
                    o.id === id ? { ...o, ...patch } : o
                  ),
                },
              });
            }}
            onDeleteSelection={handleDeleteSelection}
            onUpdateRoom={(patch) => {
              const w = patch.width ?? project.room.width;
              const d = patch.depth ?? project.room.depth;
              const ch = patch.ceilingHeight ?? project.room.ceilingHeight;
              const interiors = project.room.walls.filter((wall) => wall.side === 'interior');
              persist({
                ...project,
                room: {
                  ...project.room,
                  width: w,
                  depth: d,
                  ceilingHeight: ch,
                  walls: [
                    ...(project.meta.spaceType === 'exterior'
                      ? createExteriorWalls(w, d, ch)
                      : createStandardWalls(w, d, ch)),
                    ...interiors,
                  ],
                },
              });
            }}
            onUpdateOption={(patch) => {
              mutateActiveOption((o) => ({ ...o, ...patch }));
            }}
            onDeleteOption={(optionId) => {
              if (project.options.length <= 1) return;
              const remaining = project.options.filter((o) => o.id !== optionId);
              persist({
                ...project,
                activeOptionId: remaining[0].id,
                options: remaining,
              });
            }}
          />
        )}

        {reviewOpen && (
          <ReviewDrawer
            option={activeOption}
            selectedPinId={selection?.kind === 'annotation' ? selection.id : undefined}
            onClose={() => setReviewOpen(false)}
            onJumpToPin={(pin) => {
              setSelection({ kind: 'annotation', id: pin.id });
              if (pin.view === 'elevation' && pin.wallId) {
                setActiveWallId(pin.wallId);
                setWorkspace('elevations');
              } else {
                setWorkspace('plan');
              }
            }}
            onReply={(pinId, body) => {
              mutateActiveOption((o) => ({
                ...o,
                annotations: o.annotations.map((a) =>
                  a.id === pinId
                    ? {
                        ...a,
                        replies: [
                          ...a.replies,
                          {
                            id: makeId('rep'),
                            author: 'user',
                            body,
                            createdAt: new Date().toISOString(),
                          },
                        ],
                      }
                    : a
                ),
              }));
            }}
            onToggleStatus={(pinId) => {
              mutateActiveOption((o) => ({
                ...o,
                annotations: o.annotations.map((a) =>
                  a.id === pinId
                    ? { ...a, status: a.status === 'resolved' ? 'open' : 'resolved' }
                    : a
                ),
              }));
            }}
            onDeletePin={(pinId) => {
              mutateActiveOption((o) => ({
                ...o,
                annotations: o.annotations.filter((a) => a.id !== pinId),
              }));
            }}
            onAddQuickPin={(title: string, body: string, category: AnnotationCategory) => {
              const nextNum =
                activeOption.annotations.reduce((max, a) => Math.max(max, a.number), 0) + 1;
              const pin: ReviewAnnotation = {
                id: makeId('pin'),
                number: nextNum,
                view: workspace === 'elevations' ? 'elevation' : 'plan',
                wallId: workspace === 'elevations' ? activeWallId : undefined,
                x: Math.round(project.room.width / 2),
                y: workspace === 'elevations' ? 48 : Math.round(project.room.depth / 2),
                category,
                status: 'open',
                author: 'user',
                title,
                body,
                createdAt: new Date().toISOString(),
                replies: [],
              };
              mutateActiveOption((o) => ({ ...o, annotations: [...o.annotations, pin] }));
            }}
          />
        )}
      </main>

      {/* Live Toast Notification (including MCP actions) */}
      {toast && (
        <div className="no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-amber-500/50 text-xs font-medium text-amber-200 shadow-2xl flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* New Project Modal */}
      {newProjectOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateNewProject}
            className="w-full max-w-md bg-[#131820] border border-slate-700 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100">New Design Project</h2>
              <button
                type="button"
                onClick={() => setNewProjectOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Space Type</label>
                <div className="grid grid-cols-3 gap-1.5 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'kitchen' as const, label: 'Kitchen' },
                      { id: 'closet' as const, label: 'Closet' },
                      { id: 'exterior' as const, label: 'Yard / Exterior' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleSelectNewSpaceType(st.id)}
                      className={`py-1.5 rounded-md text-xs font-medium transition ${
                        npSpaceType === st.id
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  value={npName}
                  onChange={(e) => setNpName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Width (X)</label>
                  <input
                    type="text"
                    value={npWidth}
                    onChange={(e) => setNpWidth(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 font-mono-arch text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Depth (Y)</label>
                  <input
                    type="text"
                    value={npDepth}
                    onChange={(e) => setNpDepth(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 font-mono-arch text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">
                    {npSpaceType === 'exterior' ? 'House Eave H' : 'Ceiling H'}
                  </label>
                  <input
                    type="text"
                    value={npCeiling}
                    onChange={(e) => setNpCeiling(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 font-mono-arch text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Default Units (Saved)</label>
                  <select
                    value={npUnits}
                    onChange={(e) => setNpUnits(e.target.value as UnitSystem)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-slate-100"
                  >
                    <option value="imperial">Imperial (FT / IN)</option>
                    <option value="metric">Metric (MM)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Starter Layout</label>
                  <select
                    value={npStyle}
                    onChange={(e) => setNpStyle(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-slate-100"
                  >
                    {npSpaceType === 'kitchen' && (
                      <>
                        <option value="l_shape_island">L-Shape + Island</option>
                        <option value="u_shape_peninsula">U-Shape + Peninsula</option>
                        <option value="galley_pantry">Chef&apos;s Galley + Pantry</option>
                        <option value="single_wall_island">Single Wall + Island</option>
                      </>
                    )}
                    {npSpaceType === 'closet' && (
                      <>
                        <option value="walk_in_u_closet">Walk-In U-Shape Closet</option>
                        <option value="walk_in_island_closet">Boutique Walk-In + Valet Island</option>
                        <option value="reach_in_closet">Organized Reach-In Closet</option>
                      </>
                    )}
                    {npSpaceType === 'exterior' && (
                      <>
                        <option value="backyard_patio_lounge">Backyard Patio, Pergola &amp; Fire Pit</option>
                        <option value="pool_courtyard">Plunge Pool Courtyard &amp; Sun Deck</option>
                        <option value="garden_retreat">Edible Garden &amp; Fire Court</option>
                      </>
                    )}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewProjectOpen(false)}
                className="px-3 py-1.5 rounded-md bg-slate-800 text-slate-300 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Project Modal */}
      {renameProjectOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameProject}
            className="w-full max-w-md bg-[#131820] border border-slate-700 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100">Rename Project</h2>
              <button
                type="button"
                onClick={() => setRenameProjectOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <label className="text-slate-400 block">Project Name</label>
              <input
                type="text"
                required
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                placeholder="Enter project name..."
                className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none rounded-md px-2.5 py-1.5 text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRenameProjectOpen(false)}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={projectActionBusy || !renameValue.trim()}
                className="px-4 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs"
              >
                {projectActionBusy ? 'Saving...' : 'Save Name'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Project Confirmation Modal */}
      {deleteProjectOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#131820] border border-rose-500/40 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-rose-300">Delete Project</h2>
              <button
                type="button"
                onClick={() => setDeleteProjectOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
              <p>
                Permanently delete <strong className="text-white">{project.meta.name}</strong>?
              </p>
              <p className="text-slate-400">
                This will remove <span className="font-mono-arch text-slate-300">{project.id}.bgraid.json</span>{' '}
                and all {project.options.length} design {project.options.length === 1 ? 'option' : 'options'} from local storage. This cannot be undone.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteProjectOpen(false)}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={projectActionBusy || projects.length <= 1}
                onClick={handleDeleteProject}
                className="px-4 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-xs"
              >
                {projectActionBusy ? 'Deleting...' : 'Delete Project'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share & Publish Modal */}
      {shareModalOpen && (
        <ShareModal
          project={project}
          onClose={() => setShareModalOpen(false)}
          onToast={showToast}
        />
      )}

      {/* MCP Connection Info Modal */}
      {mcpModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#131820] border border-slate-700 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold text-slate-100">
                  Connect an AI Agent via MCP
                </h2>
              </div>
              <button
                onClick={() => setMcpModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Builder Graid exposes <strong>28 MCP tools</strong> for generating layouts, cloning and comparing options, running NKBA compliance checks, auto-generating MEP, reading/resolving review pins, exporting SVG sheets, and controlling this live browser view in real time.
            </p>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono-arch text-emerald-300 mb-1">
                  <span>Option 1: Streamable HTTP MCP (Live Server)</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(mcpHttpConfig);
                      setCopiedKey('http');
                      setTimeout(() => setCopiedKey(null), 1500);
                    }}
                    className="flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    {copiedKey === 'http' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[11px] font-mono-arch text-slate-200 overflow-x-auto">
                  {mcpHttpConfig}
                </pre>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-mono-arch text-amber-300 mb-1">
                  <span>Option 2: Stdio MCP (Auto-syncs with Live UI)</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(mcpStdioConfig);
                      setCopiedKey('stdio');
                      setTimeout(() => setCopiedKey(null), 1500);
                    }}
                    className="flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    {copiedKey === 'stdio' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[11px] font-mono-arch text-slate-200 overflow-x-auto">
                  {mcpStdioConfig}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Add Custom 3D Appliance Modal */}
      {customApplianceOpen && (
        <CustomApplianceModal
          units={project.meta.units}
          onClose={() => setCustomApplianceOpen(false)}
          onAdd={handleAddCustomAppliance}
        />
      )}
    </div>
  );
};
