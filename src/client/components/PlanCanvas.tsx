import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Crosshair,
  MapPin,
  Maximize2,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { analyzeOption } from '@shared/analysis';
import {
  getCountertopRect,
  getEffectiveOpenings,
  getEffectiveWalls,
  getElementFootprint,
  getOpeningWorldSegment,
  isBlankPanelElement,
  listElevationTargets,
} from '@shared/geometry';
import type {
  DesignOption,
  KitchenElement,
  LayerVisibility,
  MepItem,
  Project,
} from '@shared/schema';
import { formatArchDim, formatDimension, snapDimension } from '@shared/units';

export type SelectionTarget =
  | { kind: 'element'; id: string }
  | { kind: 'mep'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'annotation'; id: string }
  | null;

interface PlanCanvasProps {
  project: Project;
  option: DesignOption;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  selection: SelectionTarget;
  onSelect: (sel: SelectionTarget) => void;
  onMoveElement: (id: string, x: number, y: number, commit: boolean) => void;
  onMoveMep: (id: string, x: number, y: number, commit: boolean) => void;
  onRotateElement: (id: string) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteSelection: () => void;
  onJumpToElevation: (wallId: string) => void;
  onDropPin: (x: number, y: number) => void;
  /** Optional external viewport for synchronized comparison */
  externalTransform?: { x: number; y: number; scale: number };
  onTransformChange?: (t: { x: number; y: number; scale: number }) => void;
  readOnly?: boolean;
  compact?: boolean;
}

export const PlanCanvas: React.FC<PlanCanvasProps> = ({
  project,
  option,
  layers,
  onToggleLayer,
  selection,
  onSelect,
  onMoveElement,
  onMoveMep,
  onRotateElement,
  onDuplicateElement,
  onDeleteSelection,
  onJumpToElevation,
  onDropPin,
  externalTransform,
  onTransformChange,
  readOnly = false,
  compact = false,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [localTransform, setLocalTransform] = useState({ x: 90, y: 76, scale: 3.4 });
  const transform = externalTransform ?? localTransform;
  const setTransform = (next: { x: number; y: number; scale: number }) => {
    if (onTransformChange) onTransformChange(next);
    else setLocalTransform(next);
  };

  const [pinMode, setPinMode] = useState(false);
  const [dragState, setDragState] = useState<
    | { mode: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | {
        mode: 'element';
        id: string;
        startClientX: number;
        startClientY: number;
        startWorldX: number;
        startWorldY: number;
        origX: number;
        origY: number;
        hasMoved: boolean;
      }
    | {
        mode: 'mep';
        id: string;
        startClientX: number;
        startClientY: number;
        startWorldX: number;
        startWorldY: number;
        origX: number;
        origY: number;
        hasMoved: boolean;
      }
    | null
  >(null);

  const units = project.meta.units;
  const room = project.room;
  const { walls, demolishedWallIds } = useMemo(
    () => getEffectiveWalls(room, option),
    [room, option]
  );
  const openings = useMemo(() => getEffectiveOpenings(room, option), [room, option]);
  const analysis = useMemo(() => analyzeOption(project, option), [project, option]);
  const elevTargets = useMemo(() => listElevationTargets(room, option), [room, option]);

  const clientToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - transform.x) / transform.scale,
      y: (clientY - rect.top - transform.y) / transform.scale,
    };
  };

  const handleFit = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const pad = compact ? 52 : 96;
    const scale = Math.min(
      (rect.width - pad * 2) / Math.max(60, room.width),
      (rect.height - pad * 2) / Math.max(60, room.depth)
    );
    const clamped = Math.max(1.2, Math.min(6, scale));
    setTransform({
      x: (rect.width - room.width * clamped) / 2,
      y: (rect.height - room.depth * clamped) / 2,
      scale: clamped,
    });
  };

  const handleWheel: React.WheelEventHandler<SVGSVGElement> = (e) => {
    e.preventDefault();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextScale = Math.max(1.0, Math.min(9, transform.scale * factor));
    const ratio = nextScale / transform.scale;
    setTransform({
      x: mx - (mx - transform.x) * ratio,
      y: my - (my - transform.y) * ratio,
      scale: nextScale,
    });
  };

  const handleBackgroundPointerDown: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (pinMode && !readOnly) {
      const pt = clientToWorld(e.clientX, e.clientY);
      onDropPin(Math.round(pt.x), Math.round(pt.y));
      setPinMode(false);
      return;
    }
    if (e.target === svgRef.current || (e.target as Element).getAttribute('data-bg') === 'true') {
      if (!readOnly) onSelect(null);
      setDragState({
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origX: transform.x,
        origY: transform.y,
      });
    }
  };

  const handlePointerMove: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (!dragState) return;
    if (dragState.mode === 'pan') {
      setTransform({
        ...transform,
        x: dragState.origX + (e.clientX - dragState.startX),
        y: dragState.origY + (e.clientY - dragState.startY),
      });
    } else if (dragState.mode === 'element' && !readOnly) {
      const distPx = Math.hypot(
        e.clientX - dragState.startClientX,
        e.clientY - dragState.startClientY
      );
      if (!dragState.hasMoved && distPx < 3) return;
      if (!dragState.hasMoved) {
        setDragState((prev) =>
          prev && prev.mode === 'element' ? { ...prev, hasMoved: true } : prev
        );
      }
      const pt = clientToWorld(e.clientX, e.clientY);
      const rawX = dragState.origX + (pt.x - dragState.startWorldX);
      const rawY = dragState.origY + (pt.y - dragState.startWorldY);
      const sx = snapDimension(rawX, units, e.shiftKey);
      const sy = snapDimension(rawY, units, e.shiftKey);
      onMoveElement(dragState.id, sx, sy, false);
    } else if (dragState.mode === 'mep' && !readOnly) {
      const distPx = Math.hypot(
        e.clientX - dragState.startClientX,
        e.clientY - dragState.startClientY
      );
      if (!dragState.hasMoved && distPx < 3) return;
      if (!dragState.hasMoved) {
        setDragState((prev) =>
          prev && prev.mode === 'mep' ? { ...prev, hasMoved: true } : prev
        );
      }
      const pt = clientToWorld(e.clientX, e.clientY);
      const rawX = dragState.origX + (pt.x - dragState.startWorldX);
      const rawY = dragState.origY + (pt.y - dragState.startWorldY);
      onMoveMep(dragState.id, Math.round(rawX), Math.round(rawY), false);
    }
  };

  const handlePointerUp: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (!dragState) return;
    if (dragState.mode === 'element' && !readOnly && dragState.hasMoved) {
      const pt = clientToWorld(e.clientX, e.clientY);
      const rawX = dragState.origX + (pt.x - dragState.startWorldX);
      const rawY = dragState.origY + (pt.y - dragState.startWorldY);
      const sx = snapDimension(rawX, units, e.shiftKey);
      const sy = snapDimension(rawY, units, e.shiftKey);
      onMoveElement(dragState.id, sx, sy, true);
    } else if (dragState.mode === 'mep' && !readOnly && dragState.hasMoved) {
      const pt = clientToWorld(e.clientX, e.clientY);
      onMoveMep(
        dragState.id,
        Math.round(dragState.origX + (pt.x - dragState.startWorldX)),
        Math.round(dragState.origY + (pt.y - dragState.startWorldY)),
        true
      );
    }
    setDragState(null);
  };

  const startElementDrag = (e: React.PointerEvent, el: KitchenElement) => {
    if (pinMode) return;
    e.stopPropagation();
    const alreadySelected = selection?.kind === 'element' && selection.id === el.id;
    if (!alreadySelected) {
      // First click selects only; user must release before a subsequent press can drag
      onSelect({ kind: 'element', id: el.id });
      return;
    }
    if (readOnly) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    setDragState({
      mode: 'element',
      id: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: pt.x,
      startWorldY: pt.y,
      origX: el.x,
      origY: el.y,
      hasMoved: false,
    });
  };

  const startMepDrag = (e: React.PointerEvent, item: MepItem) => {
    if (pinMode) return;
    e.stopPropagation();
    const alreadySelected = selection?.kind === 'mep' && selection.id === item.id;
    if (!alreadySelected) {
      // First click selects only; user must release before a subsequent press can drag
      onSelect({ kind: 'mep', id: item.id });
      return;
    }
    if (readOnly) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    setDragState({
      mode: 'mep',
      id: item.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: pt.x,
      startWorldY: pt.y,
      origX: item.x,
      origY: item.y,
      hasMoved: false,
    });
  };

  const majorStep = units === 'metric' ? 500 / 25.4 : 12;
  const minorStep = units === 'metric' ? 100 / 25.4 : 3;

  const selectedElement =
    selection?.kind === 'element'
      ? option.elements.find((e) => e.id === selection.id)
      : undefined;

  const switches = option.mep.filter((m) => m.type === 'switch');

  const layerButtons: Array<{ key: keyof LayerVisibility; label: string; dot: string }> = [
    { key: 'baseCabinets', label: 'Base', dot: 'bg-slate-400' },
    { key: 'upperCabinets', label: 'Uppers', dot: 'bg-amber-400' },
    { key: 'countertops', label: 'Counters', dot: 'bg-stone-300' },
    { key: 'dimensions', label: 'Dims', dot: 'bg-slate-200' },
    { key: 'electrical', label: 'Elec', dot: 'bg-amber-500' },
    { key: 'lighting', label: 'Lighting/RCP', dot: 'bg-violet-400' },
    { key: 'plumbing', label: 'Plumb', dot: 'bg-sky-400' },
    { key: 'gasVent', label: 'Gas/Vent', dot: 'bg-rose-400' },
    { key: 'nkbaOverlays', label: 'NKBA', dot: 'bg-emerald-400' },
    { key: 'annotations', label: 'Pins', dot: 'bg-orange-400' },
  ];

  return (
    <div className="relative flex-1 h-full bg-[#faf9f6] overflow-hidden select-none">
      {/* Top-Left Zoom & Mode Controls */}
      <div className="no-print absolute top-3 left-3 z-10 flex items-center gap-1.5">
        <div className="flex items-center bg-[#131820]/95 backdrop-blur border border-slate-700/80 rounded-lg p-0.5 shadow-lg">
          <button
            onClick={() => setTransform({ ...transform, scale: Math.min(9, transform.scale * 1.2) })}
            title="Zoom In"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <span className="px-1.5 text-[10px] font-mono-arch text-slate-400">
            {Math.round((transform.scale / 3.4) * 100)}%
          </span>
          <button
            onClick={() => setTransform({ ...transform, scale: Math.max(1, transform.scale * 0.83) })}
            title="Zoom Out"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleFit}
            title="Fit Plan to View"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded border-l border-slate-800 ml-0.5"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {!readOnly && (
          <button
            onClick={() => setPinMode((p) => !p)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border shadow-lg transition ${
              pinMode
                ? 'bg-orange-500 text-slate-950 border-orange-400 font-semibold'
                : 'bg-[#131820]/95 text-slate-200 border-slate-700/80 hover:border-orange-400/60'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{pinMode ? 'Click Plan to Drop Pin...' : 'Drop Pin'}</span>
          </button>
        )}
      </div>

      {/* Top-Right Quick Selection Actions */}
      {!readOnly && selectedElement && (
        <div className="no-print absolute top-3 right-3 z-10 flex items-center gap-1 bg-[#131820]/95 backdrop-blur border border-slate-700/80 rounded-lg px-2 py-1 shadow-lg">
          <span className="text-[11px] font-mono-arch font-bold text-amber-300 mr-1.5">
            {selectedElement.code}
          </span>
          <button
            onClick={() => onRotateElement(selectedElement.id)}
            title="Rotate 90° (R)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-200 hover:bg-slate-800"
          >
            <RotateCw className="w-3 h-3" />
            <span>Rotate</span>
          </button>
          <button
            onClick={() => onDuplicateElement(selectedElement.id)}
            title="Duplicate"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-200 hover:bg-slate-800"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            onClick={onDeleteSelection}
            title="Delete (Backspace)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-rose-400 hover:bg-rose-950/60"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Main Architectural SVG Viewport */}
      <svg
        ref={svgRef}
        className={`w-full h-full ${pinMode ? 'cursor-crosshair' : dragState?.mode === 'pan' ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <defs>
          <pattern
            id={`grid-minor-${option.id}`}
            width={minorStep}
            height={minorStep}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${minorStep} 0 L 0 0 0 ${minorStep}`}
              fill="none"
              stroke="#e7e5e4"
              strokeWidth={0.4 / transform.scale * 3}
            />
          </pattern>
          <pattern
            id={`grid-major-${option.id}`}
            width={majorStep}
            height={majorStep}
            patternUnits="userSpaceOnUse"
          >
            <rect width={majorStep} height={majorStep} fill={`url(#grid-minor-${option.id})`} />
            <path
              d={`M ${majorStep} 0 L 0 0 0 ${majorStep}`}
              fill="none"
              stroke="#d6d3d1"
              strokeWidth={0.8 / transform.scale * 3}
            />
          </pattern>
        </defs>

        <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}>
          {/* Room Floor / Yard Turf Surface */}
          <rect
            data-bg="true"
            x={0}
            y={0}
            width={room.width}
            height={room.depth}
            fill={project.meta.spaceType === 'exterior' ? '#dcfce7' : `url(#grid-major-${option.id})`}
          />
          {project.meta.spaceType === 'exterior' && (
            <rect
              data-bg="true"
              x={0}
              y={0}
              width={room.width}
              height={room.depth}
              fill={`url(#grid-major-${option.id})`}
              fillOpacity={0.35}
            />
          )}

          {/* NKBA Aisle Clearance Zones */}
          {layers.nkbaOverlays &&
            analysis.clearanceZones.map((zone) => {
              const color =
                zone.status === 'pass'
                  ? '#10b981'
                  : zone.status === 'warn'
                    ? '#f59e0b'
                    : '#ef4444';
              return (
                <g key={zone.id} pointerEvents="none">
                  <rect
                    x={zone.rect.x}
                    y={zone.rect.y}
                    width={zone.rect.w}
                    height={zone.rect.h}
                    fill={color}
                    fillOpacity={0.07}
                    stroke={color}
                    strokeWidth={0.45}
                    strokeDasharray="2 2"
                  />
                  <rect
                    x={zone.rect.x + zone.rect.w / 2 - 11}
                    y={zone.rect.y + zone.rect.h / 2 - 4}
                    width={22}
                    height={8}
                    rx={2}
                    fill="#ffffff"
                    fillOpacity={0.92}
                    stroke={color}
                    strokeWidth={0.35}
                  />
                  <text
                    x={zone.rect.x + zone.rect.w / 2}
                    y={zone.rect.y + zone.rect.h / 2 + 1.5}
                    textAnchor="middle"
                    fontSize={4.2}
                    fontFamily="ui-monospace, monospace"
                    fontWeight={700}
                    fill={color}
                  >
                    {zone.label}
                  </text>
                </g>
              );
            })}

          {/* Countertop Surfaces (rendered underneath fixtures/uppers) */}
          {layers.countertops &&
            option.elements.map((el) => {
              if (!el.countertop || el.category === 'upper_cabinet') return null;
              const cr = getCountertopRect(el);
              if (!cr) return null;
              return (
                <rect
                  key={`ct-${el.id}`}
                  x={cr.x}
                  y={cr.y}
                  width={cr.w}
                  height={cr.h}
                  fill="#f5f5f4"
                  stroke="#78716c"
                  strokeWidth={0.45}
                  pointerEvents="none"
                />
              );
            })}

          {/* Base Cabinets, Closet Units, Exterior Hardscape/Plantings, Appliances, Fixtures & Furniture */}
          {layers.baseCabinets &&
            [...option.elements]
              .sort((a, b) => {
                const rank = (el: KitchenElement) => {
                  if (
                    el.type === 'patio_paver' ||
                    el.type === 'wood_deck' ||
                    el.type === 'walkway_path' ||
                    el.type === 'gravel_court'
                  )
                    return -2;
                  if (el.type === 'swimming_pool' || el.type === 'hot_tub') return -1;
                  if (el.type === 'pergola' || el.type === 'tree_canopy') return 4;
                  if (el.type === 'custom_appliance' && el.elevation >= 24) return 3;
                  if (el.category === 'seating') return 0;
                  if (el.category === 'furniture' || el.category === 'outdoor') return 2;
                  return 1;
                };
                return rank(a) - rank(b);
              })
              .map((el) => {
              if (
                el.category === 'upper_cabinet' ||
                el.category === 'shelf' ||
                el.category === 'countertop' ||
                el.type === 'range_hood' ||
                (isBlankPanelElement(el) && el.elevation >= 12)
              ) {
                return null;
              }
              const fp = getElementFootprint(el);
              const isSelected = selection?.kind === 'element' && selection.id === el.id;

              let fill = '#ffffff';
              let stroke = '#1e293b';
              if (el.category === 'island') fill = '#fef9c3';
              else if (el.category === 'tall_cabinet') fill = '#e2e8f0';
              else if (el.category === 'closet') {
                fill = '#fef3c7';
                stroke = '#785a38';
              } else if (el.type === 'patio_paver' || el.type === 'walkway_path') {
                fill = '#e7e5e4';
                stroke = '#78716c';
              } else if (el.type === 'wood_deck') {
                fill = '#f5e6d3';
                stroke = '#92400e';
              } else if (el.type === 'gravel_court') {
                fill = '#f5f0e6';
                stroke = '#78716c';
              } else if (el.type === 'swimming_pool' || el.type === 'hot_tub') {
                fill = '#bae6fd';
                stroke = '#0284c7';
              } else if (el.type === 'pergola') {
                fill = '#fed7aa';
                stroke = '#9a3412';
              } else if (el.category === 'landscape') {
                fill = '#bbf7d0';
                stroke = '#15803d';
              } else if (el.category === 'outdoor') {
                fill = '#f5efe6';
                stroke = '#57534e';
              } else if (el.type === 'custom_appliance') {
                fill = '#ede9fe';
                stroke = '#4f46e5';
              } else if (el.category === 'appliance') fill = '#eff6ff';
              else if (el.category === 'fixture') fill = '#e0f2fe';
              else if (el.category === 'corner_cabinet') fill = '#f8fafc';

              // Specialized 2D plan symbols for Shade Trees, Fire Pits & Overhead Pergolas
              if (el.type === 'tree_canopy') {
                const r = Math.min(fp.w, fp.h) / 2;
                return (
                  <g
                    key={el.id}
                    onPointerDown={(e) => startElementDrag(e, el)}
                    className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                  >
                    <circle
                      cx={fp.cx}
                      cy={fp.cy}
                      r={r}
                      fill="#86efac"
                      fillOpacity={0.38}
                      stroke={isSelected ? '#d97706' : '#15803d'}
                      strokeWidth={isSelected ? 1.3 : 0.85}
                      strokeDasharray="3 2"
                    />
                    <circle cx={fp.cx} cy={fp.cy} r={Math.max(3, r * 0.14)} fill="#78350f" />
                    <text
                      x={fp.cx}
                      y={fp.cy + r * 0.48}
                      textAnchor="middle"
                      fontSize={4.2}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={700}
                      fill="#14532d"
                      pointerEvents="none"
                    >
                      {el.code}
                    </text>
                  </g>
                );
              }

              if (el.type === 'fire_pit') {
                const r = Math.min(fp.w, fp.h) / 2;
                return (
                  <g
                    key={el.id}
                    onPointerDown={(e) => startElementDrag(e, el)}
                    className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                  >
                    <circle
                      cx={fp.cx}
                      cy={fp.cy}
                      r={r}
                      fill="#d6d3d1"
                      stroke={isSelected ? '#d97706' : '#44403c'}
                      strokeWidth={isSelected ? 1.3 : 0.85}
                    />
                    <circle cx={fp.cx} cy={fp.cy} r={r * 0.56} fill="#fb923c" fillOpacity={0.65} stroke="#c2410c" strokeWidth={0.6} />
                    <text
                      x={fp.cx}
                      y={fp.cy + 1.4}
                      textAnchor="middle"
                      fontSize={4}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={700}
                      fill="#431407"
                      pointerEvents="none"
                    >
                      {el.code}
                    </text>
                  </g>
                );
              }

              if (el.type === 'pergola') {
                const slats = 7;
                return (
                  <g
                    key={el.id}
                    onPointerDown={(e) => startElementDrag(e, el)}
                    className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                  >
                    <rect
                      x={fp.x}
                      y={fp.y}
                      width={fp.w}
                      height={fp.h}
                      fill="#fed7aa"
                      fillOpacity={0.14}
                      stroke={isSelected ? '#d97706' : '#9a3412'}
                      strokeWidth={isSelected ? 1.4 : 0.9}
                      strokeDasharray="4 2"
                    />
                    {Array.from({ length: slats }).map((_, si) => {
                      const sx = fp.x + ((si + 1) / (slats + 1)) * fp.w;
                      return (
                        <line
                          key={si}
                          x1={sx}
                          y1={fp.y}
                          x2={sx}
                          y2={fp.y + fp.h}
                          stroke="#9a3412"
                          strokeOpacity={0.35}
                          strokeWidth={0.5}
                          pointerEvents="none"
                        />
                      );
                    })}
                    {[
                      [fp.x + 3, fp.y + 3],
                      [fp.x + fp.w - 3, fp.y + 3],
                      [fp.x + 3, fp.y + fp.h - 3],
                      [fp.x + fp.w - 3, fp.y + fp.h - 3],
                    ].map(([px, py], pi) => (
                      <rect
                        key={pi}
                        x={px - 2}
                        y={py - 2}
                        width={4}
                        height={4}
                        fill="#7c2d12"
                        pointerEvents="none"
                      />
                    ))}
                  </g>
                );
              }

              // Dining Chairs, Benches & Bar Stools
              if (el.category === 'seating') {
                if (el.type === 'dining_chair') {
                  const backThick = 3.2;
                  // Backrest sits on the back edge (opposite frontDir)
                  const backRect =
                    el.rotation === 0
                      ? { x: fp.x + 1, y: fp.y, w: fp.w - 2, h: backThick }
                      : el.rotation === 90
                        ? { x: fp.x + fp.w - backThick, y: fp.y + 1, w: backThick, h: fp.h - 2 }
                        : el.rotation === 180
                          ? { x: fp.x + 1, y: fp.y + fp.h - backThick, w: fp.w - 2, h: backThick }
                          : { x: fp.x, y: fp.y + 1, w: backThick, h: fp.h - 2 };
                  return (
                    <g
                      key={el.id}
                      onPointerDown={(e) => startElementDrag(e, el)}
                      className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                    >
                      <rect
                        x={fp.x}
                        y={fp.y}
                        width={fp.w}
                        height={fp.h}
                        rx={2.5}
                        fill="#faf5ee"
                        stroke={isSelected ? '#d97706' : '#57534e'}
                        strokeWidth={isSelected ? 1.1 : 0.6}
                      />
                      <rect
                        x={backRect.x}
                        y={backRect.y}
                        width={Math.max(2, backRect.w)}
                        height={Math.max(2, backRect.h)}
                        rx={1.2}
                        fill={isSelected ? '#f59e0b' : '#a89680'}
                        stroke={isSelected ? '#b45309' : '#57534e'}
                        strokeWidth={0.45}
                      />
                    </g>
                  );
                }

                if (el.type === 'dining_bench') {
                  const horiz = fp.w >= fp.h;
                  return (
                    <g
                      key={el.id}
                      onPointerDown={(e) => startElementDrag(e, el)}
                      className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                    >
                      <rect
                        x={fp.x}
                        y={fp.y}
                        width={fp.w}
                        height={fp.h}
                        rx={2}
                        fill="#f5efe6"
                        stroke={isSelected ? '#d97706' : '#57534e'}
                        strokeWidth={isSelected ? 1.1 : 0.65}
                      />
                      <line
                        x1={horiz ? fp.x + 2 : fp.cx}
                        y1={horiz ? fp.cy : fp.y + 2}
                        x2={horiz ? fp.x + fp.w - 2 : fp.cx}
                        y2={horiz ? fp.cy : fp.y + fp.h - 2}
                        stroke="#a89680"
                        strokeWidth={0.4}
                        strokeDasharray="3 2"
                      />
                      <text
                        x={fp.cx}
                        y={fp.cy + 1.3}
                        textAnchor="middle"
                        fontSize={3.6}
                        fontFamily="ui-monospace, monospace"
                        fontWeight={700}
                        fill={isSelected ? '#b45309' : '#44403c'}
                        pointerEvents="none"
                      >
                        {el.code}
                      </text>
                    </g>
                  );
                }

                return (
                  <g
                    key={el.id}
                    onPointerDown={(e) => startElementDrag(e, el)}
                    className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                  >
                    <circle
                      cx={fp.cx}
                      cy={fp.cy}
                      r={Math.min(fp.w, fp.h) / 2}
                      fill="#f8fafc"
                      stroke={isSelected ? '#d97706' : '#475569'}
                      strokeWidth={isSelected ? 1.1 : 0.55}
                    />
                    <circle
                      cx={fp.cx}
                      cy={fp.cy}
                      r={Math.min(fp.w, fp.h) * 0.25}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={0.35}
                    />
                  </g>
                );
              }

              // Dining Tables (Rectangular & Round)
              if (el.category === 'furniture') {
                if (el.type === 'round_table') {
                  const r = Math.min(fp.w, fp.h) / 2;
                  return (
                    <g
                      key={el.id}
                      onPointerDown={(e) => startElementDrag(e, el)}
                      className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                    >
                      <circle
                        cx={fp.cx}
                        cy={fp.cy}
                        r={r}
                        fill="#f5efe6"
                        stroke={isSelected ? '#d97706' : '#44403c'}
                        strokeWidth={isSelected ? 1.3 : 0.8}
                      />
                      <circle
                        cx={fp.cx}
                        cy={fp.cy}
                        r={Math.max(4, r - 2.2)}
                        fill="none"
                        stroke="#c7b8a3"
                        strokeWidth={0.4}
                      />
                      <circle
                        cx={fp.cx}
                        cy={fp.cy}
                        r={Math.max(2, r * 0.24)}
                        fill="none"
                        stroke="#a89680"
                        strokeWidth={0.35}
                        strokeDasharray="1.8 1.4"
                      />
                      <text
                        x={fp.cx}
                        y={fp.cy + 1.5}
                        textAnchor="middle"
                        fontSize={4.8}
                        fontFamily="ui-monospace, monospace"
                        fontWeight={700}
                        fill={isSelected ? '#b45309' : '#292524'}
                        pointerEvents="none"
                      >
                        {el.code}
                      </text>
                    </g>
                  );
                }

                return (
                  <g
                    key={el.id}
                    onPointerDown={(e) => startElementDrag(e, el)}
                    className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                  >
                    <rect
                      x={fp.x}
                      y={fp.y}
                      width={fp.w}
                      height={fp.h}
                      rx={2.5}
                      fill="#f5efe6"
                      stroke={isSelected ? '#d97706' : '#44403c'}
                      strokeWidth={isSelected ? 1.3 : 0.8}
                    />
                    <rect
                      x={fp.x + 2.2}
                      y={fp.y + 2.2}
                      width={Math.max(4, fp.w - 4.4)}
                      height={Math.max(4, fp.h - 4.4)}
                      rx={1.5}
                      fill="none"
                      stroke="#c7b8a3"
                      strokeWidth={0.4}
                    />
                    <text
                      x={fp.cx}
                      y={fp.cy + 1.5}
                      textAnchor="middle"
                      fontSize={4.8}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={700}
                      fill={isSelected ? '#b45309' : '#292524'}
                      pointerEvents="none"
                    >
                      {el.code}
                    </text>
                  </g>
                );
              }

              // Front face indicator line
              const frontLine =
                el.rotation === 0
                  ? { x1: fp.x + 1, y1: fp.y + fp.h - 1.2, x2: fp.x + fp.w - 1, y2: fp.y + fp.h - 1.2 }
                  : el.rotation === 90
                    ? { x1: fp.x + 1.2, y1: fp.y + 1, x2: fp.x + 1.2, y2: fp.y + fp.h - 1 }
                    : el.rotation === 180
                      ? { x1: fp.x + 1, y1: fp.y + 1.2, x2: fp.x + fp.w - 1, y2: fp.y + 1.2 }
                      : { x1: fp.x + fp.w - 1.2, y1: fp.y + 1, x2: fp.x + fp.w - 1.2, y2: fp.y + fp.h - 1 };

              return (
                <g
                  key={el.id}
                  onPointerDown={(e) => startElementDrag(e, el)}
                  className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                >
                  <rect
                    x={fp.x}
                    y={fp.y}
                    width={fp.w}
                    height={fp.h}
                    rx={el.type === 'custom_appliance' ? 1.5 : 0}
                    fill={fill}
                    stroke={isSelected ? '#d97706' : stroke}
                    strokeWidth={isSelected ? 1.2 : el.type === 'custom_appliance' ? 0.85 : 0.65}
                  />
                  {/* Custom 3D mesh badge dot */}
                  {el.customModel && (el.customModel.url || el.customModel.dataUrl) && (
                    <text
                      x={fp.x + fp.w - 1.5}
                      y={fp.y + 3.6}
                      textAnchor="end"
                      fontSize={2.8}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={700}
                      fill="#4f46e5"
                      pointerEvents="none"
                    >
                      3D
                    </text>
                  )}
                  {/* Front face edge highlight */}
                  <line
                    x1={frontLine.x1}
                    y1={frontLine.y1}
                    x2={frontLine.x2}
                    y2={frontLine.y2}
                    stroke={isSelected ? '#d97706' : '#94a3b8'}
                    strokeWidth={0.5}
                  />

                  {/* Tall cabinet diagonal X architectural symbol (skip X on open pocket-door pantries so pocket channels read cleanly) */}
                  {el.category === 'tall_cabinet' && el.doorMechanism !== 'pocket' && (
                    <>
                      <line
                        x1={fp.x}
                        y1={fp.y}
                        x2={fp.x + fp.w}
                        y2={fp.y + fp.h}
                        stroke="#94a3b8"
                        strokeWidth={0.35}
                      />
                      <line
                        x1={fp.x + fp.w}
                        y1={fp.y}
                        x2={fp.x}
                        y2={fp.y + fp.h}
                        stroke="#94a3b8"
                        strokeWidth={0.35}
                      />
                    </>
                  )}

                  {/* Pocket-door channels & retracted door leaves in 2D plan */}
                  {el.doorMechanism === 'pocket' && el.doors > 0 && (() => {
                    const isVert = el.rotation === 90 || el.rotation === 270;
                    const slotInset = 2.2;
                    const protrude = el.doorsOpen ? 2.5 : 0;
                    const fdx = fp.frontDir.dx;
                    const fdy = fp.frontDir.dy;
                    const slots = isVert
                      ? [
                          { x1: fp.x + 1, y1: fp.y + slotInset, x2: fp.x + fp.w - 1, y2: fp.y + slotInset },
                          { x1: fp.x + 1, y1: fp.y + fp.h - slotInset, x2: fp.x + fp.w - 1, y2: fp.y + fp.h - slotInset },
                        ]
                      : [
                          { x1: fp.x + slotInset, y1: fp.y + 1, x2: fp.x + slotInset, y2: fp.y + fp.h - 1 },
                          { x1: fp.x + fp.w - slotInset, y1: fp.y + 1, x2: fp.x + fp.w - slotInset, y2: fp.y + fp.h - 1 },
                        ];
                    return (
                      <g pointerEvents="none">
                        {slots.map((s, si) => (
                          <line
                            key={`pkt-${si}`}
                            x1={s.x1 + (fdx < 0 ? -protrude : 0)}
                            y1={s.y1 + (fdy < 0 ? -protrude : 0)}
                            x2={s.x2 + (fdx > 0 ? protrude : 0)}
                            y2={s.y2 + (fdy > 0 ? protrude : 0)}
                            stroke={el.doorsOpen ? '#0284c7' : '#64748b'}
                            strokeWidth={el.doorsOpen ? 1.1 : 0.6}
                            strokeDasharray={el.doorsOpen ? undefined : '2 1.5'}
                          />
                        ))}
                      </g>
                    );
                  })()}

                  {/* Open hinged cabinet doors architectural swing indicator in 2D plan */}
                  {el.doorsOpen && el.doors > 0 && el.doorMechanism !== 'pocket' && (() => {
                    const fdx = fp.frontDir.dx;
                    const fdy = fp.frontDir.dy;
                    const doorCount = Math.min(2, el.doors);
                    const leafLen = Math.min(18, (el.width / doorCount) * 0.92);
                    const isHoriz = el.rotation === 0 || el.rotation === 180;
                    const baseEdgeY = el.rotation === 0 ? fp.y + fp.h : fp.y;
                    const baseEdgeX = el.rotation === 90 ? fp.x : fp.x + fp.w;
                    const hinges =
                      doorCount >= 2
                        ? isHoriz
                          ? [{ x: fp.x + 0.5, y: baseEdgeY }, { x: fp.x + fp.w - 0.5, y: baseEdgeY }]
                          : [{ x: baseEdgeX, y: fp.y + 0.5 }, { x: baseEdgeX, y: fp.y + fp.h - 0.5 }]
                        : isHoriz
                          ? [{ x: el.hingeSide === 'right' ? fp.x + fp.w - 0.5 : fp.x + 0.5, y: baseEdgeY }]
                          : [{ x: baseEdgeX, y: el.hingeSide === 'right' ? fp.y + fp.h - 0.5 : fp.y + 0.5 }];
                    return (
                      <g pointerEvents="none">
                        {hinges.map((h, hi) => (
                          <line
                            key={`open-${hi}`}
                            x1={h.x}
                            y1={h.y}
                            x2={h.x + fdx * leafLen}
                            y2={h.y + fdy * leafLen}
                            stroke="#d97706"
                            strokeWidth={0.9}
                            strokeDasharray="2.5 1.5"
                          />
                        ))}
                      </g>
                    );
                  })()}

                  {/* Closet hanging rod dashed indicator in 2D plan */}
                  {(el.type === 'closet_double_hang' || el.type === 'closet_single_hang') && (() => {
                    const isVert = el.rotation === 90 || el.rotation === 270;
                    return (
                      <line
                        x1={isVert ? fp.cx : fp.x + 2}
                        y1={isVert ? fp.y + 2 : fp.cy}
                        x2={isVert ? fp.cx : fp.x + fp.w - 2}
                        y2={isVert ? fp.y + fp.h - 2 : fp.cy}
                        stroke="#92400e"
                        strokeWidth={0.75}
                        strokeDasharray="2.5 1.5"
                        pointerEvents="none"
                      />
                    );
                  })()}

                  {/* Range / Cooktop burners */}
                  {(el.type === 'range' || el.type === 'cooktop') &&
                    Array.from({ length: el.width >= 36 ? 6 : 4 }).map((_, i) => {
                      const cols = el.width >= 36 ? 3 : 2;
                      const r = Math.floor(i / cols);
                      const c = i % cols;
                      const isVert = el.rotation === 90 || el.rotation === 270;
                      const bx = isVert
                        ? fp.x + fp.w * (r === 0 ? 0.32 : 0.68)
                        : fp.x + (fp.w * (c + 0.5)) / cols;
                      const by = isVert
                        ? fp.y + (fp.h * (c + 0.5)) / cols
                        : fp.y + fp.h * (r === 0 ? 0.32 : 0.68);
                      return (
                        <circle
                          key={i}
                          cx={bx}
                          cy={by}
                          r={3.2}
                          fill="none"
                          stroke="#334155"
                          strokeWidth={0.55}
                        />
                      );
                    })}

                  {/* Sink basin */}
                  {el.type === 'sink' && (
                    <>
                      <rect
                        x={fp.x + 2.5}
                        y={fp.y + 2.5}
                        width={Math.max(4, fp.w - 5)}
                        height={Math.max(4, fp.h - 5)}
                        rx={2}
                        fill="#ffffff"
                        stroke="#0284c7"
                        strokeWidth={0.65}
                      />
                      <circle cx={fp.cx} cy={fp.cy} r={1.6} fill="#0284c7" />
                    </>
                  )}

                  {/* Dishwasher diagonal dashed symbol */}
                  {el.type === 'dishwasher' && (
                    <line
                      x1={fp.x + 2}
                      y1={fp.y + 2}
                      x2={fp.x + fp.w - 2}
                      y2={fp.y + fp.h - 2}
                      stroke="#64748b"
                      strokeWidth={0.4}
                      strokeDasharray="2 1.5"
                    />
                  )}

                  {/* Code & Dimension Label */}
                  <text
                    x={fp.cx}
                    y={fp.cy + (el.type === 'sink' ? -3.5 : 1.5)}
                    textAnchor="middle"
                    fontSize={el.category === 'island' ? 5.2 : 4.2}
                    fontFamily="ui-monospace, monospace"
                    fontWeight={700}
                    fill={isSelected ? '#b45309' : '#0f172a'}
                    pointerEvents="none"
                  >
                    {el.code}
                  </text>
                </g>
              );
            })}

          {/* Upper Cabinets, Floating Shelves, Elevated Blank Panels & Range Hoods */}
          {layers.upperCabinets &&
            option.elements.map((el) => {
              if (
                el.category !== 'upper_cabinet' &&
                el.category !== 'shelf' &&
                el.type !== 'range_hood' &&
                !(isBlankPanelElement(el) && el.elevation >= 12)
              ) {
                return null;
              }
              const fp = getElementFootprint(el);
              const isSelected = selection?.kind === 'element' && selection.id === el.id;
              return (
                <g
                  key={el.id}
                  onPointerDown={(e) => startElementDrag(e, el)}
                  className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
                >
                  <rect
                    x={fp.x}
                    y={fp.y}
                    width={fp.w}
                    height={fp.h}
                    fill={isSelected ? '#f59e0b' : '#f59e0b'}
                    fillOpacity={isSelected ? 0.16 : 0.05}
                    stroke={isSelected ? '#d97706' : '#64748b'}
                    strokeWidth={isSelected ? 1.0 : 0.55}
                    strokeDasharray="2.5 1.8"
                  />
                </g>
              );
            })}

          {/* Demolished Walls (shown as red dashed ghost) */}
          {room.walls
            .filter((w) => demolishedWallIds.has(w.id))
            .map((w) => (
              <line
                key={`demo-${w.id}`}
                x1={w.x1}
                y1={w.y1}
                x2={w.x2}
                y2={w.y2}
                stroke="#ef4444"
                strokeWidth={w.thickness}
                strokeDasharray="4 3"
                strokeOpacity={0.35}
              />
            ))}

          {/* Active Architectural Walls */}
          {walls.map((w) => (
            <line
              key={w.id}
              x1={w.x1}
              y1={w.y1}
              x2={w.x2}
              y2={w.y2}
              stroke="#0f172a"
              strokeWidth={w.thickness}
              strokeLinecap="square"
            />
          ))}

          {/* Wall Openings: Windows, Doors, Cased Openings */}
          {openings.map((o) => {
            const w = walls.find((wall) => wall.id === o.wallId);
            if (!w) return null;
            const seg = getOpeningWorldSegment(w, o);
            const isSelected = selection?.kind === 'opening' && selection.id === o.id;
            const swingX = seg.x1 + seg.nx * o.width;
            const swingY = seg.y1 + seg.ny * o.width;

            return (
              <g
                key={o.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect({ kind: 'opening', id: o.id });
                }}
                className="cursor-pointer"
              >
                {/* Wall cutout */}
                <line
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke="#faf9f6"
                  strokeWidth={w.thickness + 0.8}
                />
                {o.type === 'window' && (
                  <>
                    <line
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={isSelected ? '#d97706' : '#0284c7'}
                      strokeWidth={2.0}
                    />
                    <line
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke="#ffffff"
                      strokeWidth={0.6}
                    />
                  </>
                )}
                {o.type === 'door' && (
                  <>
                    <line
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={swingX}
                      y2={swingY}
                      stroke={isSelected ? '#d97706' : '#0f172a'}
                      strokeWidth={1.1}
                    />
                    <path
                      d={`M ${seg.x2} ${seg.y2} Q ${seg.x2 + seg.nx * o.width * 0.72} ${seg.y2 + seg.ny * o.width * 0.72} ${swingX} ${swingY}`}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={0.55}
                      strokeDasharray="2 1.5"
                    />
                  </>
                )}
                {o.type === 'cased_opening' && (
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={isSelected ? '#d97706' : '#94a3b8'}
                    strokeWidth={0.7}
                    strokeDasharray="2 2"
                  />
                )}
              </g>
            );
          })}

          {/* NKBA Work Triangle Overlay */}
          {layers.nkbaOverlays &&
            analysis.workTriangle.present &&
            analysis.workTriangle.sink &&
            analysis.workTriangle.cook &&
            analysis.workTriangle.fridge && (
              <g pointerEvents="none">
                <polygon
                  points={`${analysis.workTriangle.sink.x},${analysis.workTriangle.sink.y} ${analysis.workTriangle.cook.x},${analysis.workTriangle.cook.y} ${analysis.workTriangle.fridge.x},${analysis.workTriangle.fridge.y}`}
                  fill="#10b981"
                  fillOpacity={0.05}
                  stroke="#059669"
                  strokeWidth={0.85}
                  strokeDasharray="3.5 2.5"
                />
                {[
                  {
                    a: analysis.workTriangle.sink,
                    b: analysis.workTriangle.cook,
                    d: analysis.workTriangle.legSinkCookIn ?? 0,
                  },
                  {
                    a: analysis.workTriangle.cook,
                    b: analysis.workTriangle.fridge,
                    d: analysis.workTriangle.legCookFridgeIn ?? 0,
                  },
                  {
                    a: analysis.workTriangle.fridge,
                    b: analysis.workTriangle.sink,
                    d: analysis.workTriangle.legFridgeSinkIn ?? 0,
                  },
                ].map((leg, i) => (
                  <g key={i}>
                    <rect
                      x={(leg.a.x + leg.b.x) / 2 - 10}
                      y={(leg.a.y + leg.b.y) / 2 - 3.5}
                      width={20}
                      height={7}
                      rx={1.5}
                      fill="#ecfdf5"
                      stroke="#10b981"
                      strokeWidth={0.35}
                    />
                    <text
                      x={(leg.a.x + leg.b.x) / 2}
                      y={(leg.a.y + leg.b.y) / 2 + 1.4}
                      textAnchor="middle"
                      fontSize={3.7}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={700}
                      fill="#047857"
                    >
                      {formatDimension(leg.d, units)}
                    </text>
                  </g>
                ))}
              </g>
            )}

          {/* MEP Layers: Switch Leg Curves (Lighting/RCP) */}
          {layers.lighting &&
            switches.length > 0 &&
            option.mep
              .filter((m) => m.category === 'lighting')
              .map((light) => {
                const sw = switches[0];
                const midX = (sw.x + light.x) / 2 + 10;
                const midY = (sw.y + light.y) / 2 - 10;
                return (
                  <path
                    key={`leg-${light.id}`}
                    d={`M ${sw.x} ${sw.y} Q ${midX} ${midY} ${light.x} ${light.y}`}
                    fill="none"
                    stroke="#8b5cf6"
                    strokeWidth={0.45}
                    strokeDasharray="2.5 2"
                    strokeOpacity={0.5}
                    pointerEvents="none"
                  />
                );
              })}

          {/* MEP Symbols */}
          {option.mep.map((m) => {
            const visible =
              (m.category === 'electrical' && layers.electrical) ||
              (m.category === 'lighting' && layers.lighting) ||
              (m.category === 'plumbing' && layers.plumbing) ||
              ((m.category === 'gas' || m.category === 'ventilation') && layers.gasVent);
            if (!visible) return null;
            const isSelected = selection?.kind === 'mep' && selection.id === m.id;
            const color =
              m.category === 'electrical'
                ? '#d97706'
                : m.category === 'lighting'
                  ? '#7c3aed'
                  : m.category === 'plumbing'
                    ? '#0284c7'
                    : '#dc2626';

            return (
              <g
                key={m.id}
                onPointerDown={(e) => startMepDrag(e, m)}
                className={isSelected && !readOnly ? 'cursor-move' : 'cursor-pointer'}
              >
                <circle
                  cx={m.x}
                  cy={m.y}
                  r={m.type === 'recessed_light' || m.type === 'pendant_light' ? 3.8 : 3.1}
                  fill="#ffffff"
                  stroke={isSelected ? '#0f172a' : color}
                  strokeWidth={isSelected ? 1.2 : 0.8}
                />
                {m.type === 'recessed_light' && (
                  <circle cx={m.x} cy={m.y} r={1.6} fill={color} fillOpacity={0.35} />
                )}
                {m.type === 'pendant_light' && (
                  <>
                    <line x1={m.x - 2.2} y1={m.y} x2={m.x + 2.2} y2={m.y} stroke={color} strokeWidth={0.5} />
                    <line x1={m.x} y1={m.y - 2.2} x2={m.x} y2={m.y + 2.2} stroke={color} strokeWidth={0.5} />
                  </>
                )}
                <text
                  x={m.x}
                  y={m.y - 4.8}
                  textAnchor="middle"
                  fontSize={3.2}
                  fontFamily="ui-monospace, monospace"
                  fontWeight={700}
                  fill={color}
                  pointerEvents="none"
                >
                  {m.label}
                </text>
              </g>
            );
          })}

          {/* Clickable Interior Elevation Callout Markers (A, B, C, D) placed cleanly along perimeter */}
          {!compact &&
            elevTargets
              .filter((t) => t.kind === 'wall' && t.wall)
              .map((t) => {
                const w = t.wall!;
                const cx =
                  w.side === 'north'
                    ? room.width * 0.25
                    : w.side === 'south'
                      ? room.width / 2
                      : w.side === 'east'
                        ? room.width + 14
                        : -26;
                const cy =
                  w.side === 'north'
                    ? -26
                    : w.side === 'south'
                      ? room.depth + 14
                      : room.depth * 0.35;
                const rot =
                  w.side === 'north'
                    ? 180
                    : w.side === 'east'
                      ? 270
                      : w.side === 'south'
                        ? 0
                        : 90;
                return (
                  <g
                    key={`callout-${t.id}`}
                    transform={`translate(${cx}, ${cy})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpToElevation(t.id);
                    }}
                    className="cursor-pointer group"
                  >
                    <title>View Interior Elevation {t.code} ({t.label})</title>
                    <g transform={`rotate(${rot})`}>
                      <polygon points="0,-9.5 -4.5,-4.5 4.5,-4.5" fill="#1e293b" />
                    </g>
                    <circle
                      cx={0}
                      cy={0}
                      r={5.5}
                      fill="#ffffff"
                      stroke="#1e293b"
                      strokeWidth={0.85}
                    />
                    <text
                      x={0}
                      y={1.8}
                      textAnchor="middle"
                      fontSize={4.8}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={800}
                      fill="#0f172a"
                    >
                      {t.code}
                    </text>
                  </g>
                );
              })}

          {/* Exterior Dimension Chains */}
          {layers.dimensions && (
            <g pointerEvents="none">
              {/* Top overall width */}
              <line x1={0} y1={-14} x2={room.width} y2={-14} stroke="#334155" strokeWidth={0.55} />
              <line x1={0} y1={-18} x2={0} y2={-4} stroke="#94a3b8" strokeWidth={0.4} />
              <line x1={room.width} y1={-18} x2={room.width} y2={-4} stroke="#94a3b8" strokeWidth={0.4} />
              <rect x={room.width / 2 - 18} y={-18.5} width={36} height={9} fill="#faf9f6" />
              <text
                x={room.width / 2}
                y={-12.5}
                textAnchor="middle"
                fontSize={5.5}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill="#0f172a"
              >
                {formatArchDim(room.width, units)}
              </text>

              {/* Left overall depth */}
              <line x1={-14} y1={0} x2={-14} y2={room.depth} stroke="#334155" strokeWidth={0.55} />
              <line x1={-18} y1={0} x2={-4} y2={0} stroke="#94a3b8" strokeWidth={0.4} />
              <line x1={-18} y1={room.depth} x2={-4} y2={room.depth} stroke="#94a3b8" strokeWidth={0.4} />
              <text
                x={-17.5}
                y={room.depth / 2}
                textAnchor="middle"
                transform={`rotate(-90, -17.5, ${room.depth / 2})`}
                fontSize={5.5}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill="#0f172a"
              >
                {formatArchDim(room.depth, units)}
              </text>
            </g>
          )}

          {/* Review Pins on Plan View */}
          {layers.annotations &&
            option.annotations
              .filter((a) => a.view === 'plan')
              .map((pin) => {
                const isSelected = selection?.kind === 'annotation' && selection.id === pin.id;
                const fill = pin.status === 'resolved' ? '#10b981' : '#f97316';
                return (
                  <g
                    key={pin.id}
                    transform={`translate(${pin.x}, ${pin.y})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ kind: 'annotation', id: pin.id });
                    }}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={0}
                      cy={0}
                      r={isSelected ? 6.5 : 5.2}
                      fill={fill}
                      stroke="#ffffff"
                      strokeWidth={1.1}
                    />
                    <text
                      x={0}
                      y={1.8}
                      textAnchor="middle"
                      fontSize={4.8}
                      fontFamily="ui-monospace, monospace"
                      fontWeight={800}
                      fill="#ffffff"
                    >
                      {pin.number}
                    </text>
                  </g>
                );
              })}
        </g>
      </svg>

      {/* Bottom Floating Layer Toggle Bar */}
      {!compact && (
        <div className="no-print absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 bg-[#131820]/95 backdrop-blur border border-slate-700/80 rounded-xl px-2 py-1 shadow-xl max-w-[96%] overflow-x-auto">
          <Crosshair className="w-3 h-3 text-slate-500 mr-1 shrink-0" />
          {layerButtons.map((btn) => {
            const on = layers[btn.key];
            return (
              <button
                key={btn.key}
                onClick={() => onToggleLayer(btn.key)}
                className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[10.5px] font-medium whitespace-nowrap transition ${
                  on
                    ? 'bg-slate-800 text-slate-100 border border-slate-600'
                    : 'text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${on ? btn.dot : 'bg-slate-700'}`} />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
