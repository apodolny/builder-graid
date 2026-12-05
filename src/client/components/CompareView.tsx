import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Columns2,
  GitCompare,
  Layers,
  Sparkles,
} from 'lucide-react';
import { compareOptions } from '@shared/diff';
import {
  getEffectiveWalls,
  getElementFootprint,
  listElevationTargets,
} from '@shared/geometry';
import { DEFAULT_LAYERS, type Project } from '@shared/schema';
import {
  formatArea,
  formatDimension,
  formatLinearRun,
  formatVolume,
} from '@shared/units';
import { ElevationCanvas } from './ElevationCanvas';
import { PlanCanvas } from './PlanCanvas';

interface CompareViewProps {
  project: Project;
  optionAId: string;
  optionBId: string;
  onChangeA: (id: string) => void;
  onChangeB: (id: string) => void;
  mode: 'side-by-side' | 'overlay';
  onModeChange: (m: 'side-by-side' | 'overlay') => void;
  onSelectActiveOption: (id: string) => void;
}

export const CompareView: React.FC<CompareViewProps> = ({
  project,
  optionAId,
  optionBId,
  onChangeA,
  onChangeB,
  mode,
  onModeChange,
  onSelectActiveOption,
}) => {
  const [subView, setSubView] = useState<'plan' | 'elevation'>('plan');
  const [elevWallId, setElevWallId] = useState('wall-north');
  const [syncTransform, setSyncTransform] = useState({ x: 64, y: 42, scale: 1.85 });

  const optionA =
    project.options.find((o) => o.id === optionAId) ?? project.options[0];
  const optionB =
    project.options.find((o) => o.id === optionBId) ??
    project.options[1] ??
    project.options[0];

  const comparison = useMemo(
    () => compareOptions(project, optionA, optionB),
    [project, optionA, optionB]
  );

  const units = project.meta.units;
  const walls = useMemo(() => getEffectiveWalls(project.room, optionA).walls, [project.room, optionA]);
  const elevTargets = useMemo(
    () => listElevationTargets(project.room, optionA).filter((t) => t.kind === 'wall'),
    [project.room, optionA]
  );

  const mA = comparison.optionA.metrics;
  const mB = comparison.optionB.metrics;

  const metricRows: Array<{
    label: string;
    valA: string;
    valB: string;
    delta: string;
    better?: 'A' | 'B' | 'tie';
  }> = [
    {
      label: 'Countertop Area',
      valA: formatArea(mA.countertopAreaSqIn, units),
      valB: formatArea(mB.countertopAreaSqIn, units),
      delta:
        comparison.deltas.countertopAreaSqIn === 0
          ? '—'
          : `${comparison.deltas.countertopAreaSqIn > 0 ? '+' : '-'}${formatArea(Math.abs(comparison.deltas.countertopAreaSqIn), units)}`,
      better:
        Math.abs(comparison.deltas.countertopAreaSqIn) < 36
          ? 'tie'
          : comparison.deltas.countertopAreaSqIn > 0
            ? 'B'
            : 'A',
    },
    {
      label: 'Cabinet Storage Volume',
      valA: formatVolume(mA.storageVolumeCuIn, units),
      valB: formatVolume(mB.storageVolumeCuIn, units),
      delta:
        comparison.deltas.storageVolumeCuIn === 0
          ? '—'
          : `${comparison.deltas.storageVolumeCuIn > 0 ? '+' : '-'}${formatVolume(Math.abs(comparison.deltas.storageVolumeCuIn), units)}`,
      better:
        Math.abs(comparison.deltas.storageVolumeCuIn) < 500
          ? 'tie'
          : comparison.deltas.storageVolumeCuIn > 0
            ? 'B'
            : 'A',
    },
    {
      label: 'Base + Tall Linear Run',
      valA: formatLinearRun(mA.baseLinearIn + mA.tallLinearIn, units),
      valB: formatLinearRun(mB.baseLinearIn + mB.tallLinearIn, units),
      delta: formatLinearRun(
        Math.abs(
          mB.baseLinearIn + mB.tallLinearIn - (mA.baseLinearIn + mA.tallLinearIn)
        ),
        units
      ),
    },
    {
      label: 'Counter Seating',
      valA: `${mA.seatingCount} stool(s)`,
      valB: `${mB.seatingCount} stool(s)`,
      delta:
        comparison.deltas.seatingCount === 0
          ? '—'
          : `${comparison.deltas.seatingCount > 0 ? '+' : ''}${comparison.deltas.seatingCount}`,
      better:
        comparison.deltas.seatingCount === 0
          ? 'tie'
          : comparison.deltas.seatingCount > 0
            ? 'B'
            : 'A',
    },
    {
      label: 'Work Triangle Perimeter',
      valA: comparison.optionA.workTriangle.perimeterIn
        ? formatDimension(comparison.optionA.workTriangle.perimeterIn, units)
        : '—',
      valB: comparison.optionB.workTriangle.perimeterIn
        ? formatDimension(comparison.optionB.workTriangle.perimeterIn, units)
        : '—',
      delta:
        comparison.optionA.workTriangle.perimeterIn && comparison.optionB.workTriangle.perimeterIn
          ? formatDimension(
              comparison.optionB.workTriangle.perimeterIn -
                comparison.optionA.workTriangle.perimeterIn,
              units
            )
          : '—',
    },
    {
      label: 'Min Work Aisle',
      valA: mA.minAisleIn ? formatDimension(mA.minAisleIn, units) : '—',
      valB: mB.minAisleIn ? formatDimension(mB.minAisleIn, units) : '—',
      delta:
        mA.minAisleIn && mB.minAisleIn
          ? formatDimension(mB.minAisleIn - mA.minAisleIn, units)
          : '—',
    },
    {
      label: 'NKBA Compliance Score',
      valA: `${mA.nkbaScore}/100 (${mA.passCount}P / ${mA.warnCount}W / ${mA.failCount}F)`,
      valB: `${mB.nkbaScore}/100 (${mB.passCount}P / ${mB.warnCount}W / ${mB.failCount}F)`,
      delta:
        comparison.deltas.nkbaScore === 0
          ? '—'
          : `${comparison.deltas.nkbaScore > 0 ? '+' : ''}${comparison.deltas.nkbaScore} pts`,
      better:
        comparison.deltas.nkbaScore === 0
          ? 'tie'
          : comparison.deltas.nkbaScore > 0
            ? 'B'
            : 'A',
    },
    {
      label: 'Estimated Budget',
      valA: `$${mA.estimatedCost.total.toLocaleString()}`,
      valB: `$${mB.estimatedCost.total.toLocaleString()}`,
      delta:
        comparison.deltas.estimatedCost === 0
          ? '—'
          : `${comparison.deltas.estimatedCost > 0 ? '+' : '-'}$${Math.abs(comparison.deltas.estimatedCost).toLocaleString()}`,
      better:
        Math.abs(comparison.deltas.estimatedCost) < 250
          ? 'tie'
          : comparison.deltas.estimatedCost < 0
            ? 'B'
            : 'A',
    },
  ];

  const changedDiffs = comparison.elementDiffs.filter((d) => d.status !== 'unchanged');

  return (
    <div className="flex-1 flex flex-col bg-[#0f1318] overflow-hidden">
      {/* Comparison Controls Bar */}
      <div className="px-4 py-2.5 bg-[#141a22] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
            <select
              value={optionA.id}
              onChange={(e) => onChangeA(e.target.value)}
              className="bg-slate-900 border border-sky-500/40 rounded-md px-2.5 py-1 text-xs font-medium text-sky-200 focus:outline-none"
            >
              {project.options.map((o) => (
                <option key={o.id} value={o.id}>
                  A: {o.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => {
              onChangeA(optionB.id);
              onChangeB(optionA.id);
            }}
            title="Swap Options"
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <select
              value={optionB.id}
              onChange={(e) => onChangeB(e.target.value)}
              className="bg-slate-900 border border-emerald-500/40 rounded-md px-2.5 py-1 text-xs font-medium text-emerald-200 focus:outline-none"
            >
              {project.options.map((o) => (
                <option key={o.id} value={o.id}>
                  B: {o.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
            <button
              onClick={() => onModeChange('side-by-side')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition ${
                mode === 'side-by-side'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Side-by-Side</span>
            </button>
            <button
              onClick={() => onModeChange('overlay')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition ${
                mode === 'overlay'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Overlay Diff</span>
            </button>
          </div>

          {mode === 'side-by-side' && (
            <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
              <button
                onClick={() => setSubView('plan')}
                className={`px-2.5 py-1 rounded-md ${
                  subView === 'plan' ? 'bg-slate-800 text-white' : 'text-slate-400'
                }`}
              >
                Floor Plan
              </button>
              <button
                onClick={() => setSubView('elevation')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md ${
                  subView === 'elevation' ? 'bg-slate-800 text-white' : 'text-slate-400'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>Elevations</span>
              </button>
            </div>
          )}

          {mode === 'side-by-side' && subView === 'elevation' && (
            <select
              value={elevWallId}
              onChange={(e) => setElevWallId(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-slate-200"
            >
              {elevTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code}: {t.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Split: Visual Comparison Top + Metrics & Diff Bottom */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Visual Comparison Viewport */}
        <div className="h-[430px] rounded-xl border border-slate-800 overflow-hidden bg-[#faf9f6] flex flex-col">
          {mode === 'side-by-side' ? (
            <div className="flex-1 grid grid-cols-2 divide-x divide-slate-300 min-h-0">
              {[
                { opt: optionA, badge: 'OPTION A', color: 'bg-sky-600' },
                { opt: optionB, badge: 'OPTION B', color: 'bg-emerald-600' },
              ].map(({ opt, badge, color }) => (
                <div key={opt.id} className="flex flex-col min-h-0">
                  <div className="px-3 py-1.5 bg-slate-900 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${color}`}>
                        {badge}
                      </span>
                      <span className="font-semibold text-slate-100 truncate">{opt.name}</span>
                    </div>
                    <button
                      onClick={() => onSelectActiveOption(opt.id)}
                      className="text-[11px] text-amber-400 hover:text-amber-300 shrink-0"
                    >
                      Edit in Plan →
                    </button>
                  </div>
                  <div className="flex-1 min-h-0 relative">
                    {subView === 'plan' ? (
                      <PlanCanvas
                        project={project}
                        option={opt}
                        layers={DEFAULT_LAYERS}
                        onToggleLayer={() => {}}
                        selection={null}
                        onSelect={() => {}}
                        onMoveElement={() => {}}
                        onMoveMep={() => {}}
                        onRotateElement={() => {}}
                        onDuplicateElement={() => {}}
                        onDeleteSelection={() => {}}
                        onJumpToElevation={() => {}}
                        onDropPin={() => {}}
                        externalTransform={syncTransform}
                        onTransformChange={setSyncTransform}
                        readOnly
                        compact
                      />
                    ) : (
                      <ElevationCanvas
                        project={project}
                        option={opt}
                        activeWallId={elevWallId}
                        onSelectWall={setElevWallId}
                        selection={null}
                        onSelect={() => {}}
                        onDropElevationPin={() => {}}
                        showMep={false}
                        readOnly
                        compact
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Overlay Architectural Diff SVG */
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-1.5 bg-slate-900 flex items-center justify-between text-xs">
                <span className="font-mono-arch text-slate-200">
                  OVERLAY DIFF: {optionA.name} → {optionB.name}
                </span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="flex items-center gap-1 text-emerald-300">
                    <span className="w-2.5 h-2.5 bg-emerald-500/40 border border-emerald-400 inline-block" />
                    Added in B
                  </span>
                  <span className="flex items-center gap-1 text-rose-300">
                    <span className="w-2.5 h-2.5 bg-rose-500/20 border border-rose-400 border-dashed inline-block" />
                    Removed from A
                  </span>
                  <span className="flex items-center gap-1 text-amber-300">
                    <span className="w-2.5 h-2.5 bg-amber-500/35 border border-amber-400 inline-block" />
                    Moved / Modified
                  </span>
                  <span className="flex items-center gap-1 text-slate-400">
                    <span className="w-2.5 h-2.5 bg-slate-300/30 border border-slate-500 inline-block" />
                    Unchanged
                  </span>
                </div>
              </div>
              <div className="flex-1 flex items-center justify-center p-4 bg-[#faf9f6] min-h-0">
                <svg
                  viewBox={`-20 -20 ${project.room.width + 40} ${project.room.depth + 40}`}
                  className="w-full h-full max-h-full"
                >
                  <rect
                    x={0}
                    y={0}
                    width={project.room.width}
                    height={project.room.depth}
                    fill="#ffffff"
                    stroke="#cbd5e1"
                    strokeWidth={0.6}
                  />
                  {/* Walls */}
                  {walls.map((w) => (
                    <line
                      key={w.id}
                      x1={w.x1}
                      y1={w.y1}
                      x2={w.x2}
                      y2={w.y2}
                      stroke="#1e293b"
                      strokeWidth={w.thickness}
                    />
                  ))}

                  {/* Diff Geometries (base/island/tall/appliances first, skip overlapping upper labels) */}
                  {comparison.elementDiffs
                    .filter((d) => (d.elementB ?? d.elementA)?.category !== 'upper_cabinet')
                    .map((d, idx) => {
                    if (d.status === 'unchanged' && d.elementB) {
                      const fp = getElementFootprint(d.elementB);
                      return (
                        <g key={idx} opacity={0.45}>
                          <rect
                            x={fp.x}
                            y={fp.y}
                            width={fp.w}
                            height={fp.h}
                            fill="#e2e8f0"
                            stroke="#64748b"
                            strokeWidth={0.5}
                          />
                        </g>
                      );
                    }
                    if (d.status === 'removed' && d.elementA) {
                      const fp = getElementFootprint(d.elementA);
                      return (
                        <g key={idx}>
                          <rect
                            x={fp.x}
                            y={fp.y}
                            width={fp.w}
                            height={fp.h}
                            fill="#f43f5e"
                            fillOpacity={0.14}
                            stroke="#e11d48"
                            strokeWidth={0.8}
                            strokeDasharray="2.5 1.8"
                          />
                          <text
                            x={fp.cx}
                            y={fp.cy + 1.5}
                            textAnchor="middle"
                            fontSize={3.8}
                            fontFamily="ui-monospace, monospace"
                            fill="#be123c"
                          >
                            -{d.elementA.code}
                          </text>
                        </g>
                      );
                    }
                    if (d.status === 'added' && d.elementB) {
                      const fp = getElementFootprint(d.elementB);
                      return (
                        <g key={idx}>
                          <rect
                            x={fp.x}
                            y={fp.y}
                            width={fp.w}
                            height={fp.h}
                            fill="#10b981"
                            fillOpacity={0.22}
                            stroke="#059669"
                            strokeWidth={0.9}
                          />
                          <text
                            x={fp.cx}
                            y={fp.cy + 1.5}
                            textAnchor="middle"
                            fontSize={3.8}
                            fontFamily="ui-monospace, monospace"
                            fontWeight={700}
                            fill="#047857"
                          >
                            +{d.elementB.code}
                          </text>
                        </g>
                      );
                    }
                    if ((d.status === 'moved' || d.status === 'modified') && d.elementA && d.elementB) {
                      const fpA = getElementFootprint(d.elementA);
                      const fpB = getElementFootprint(d.elementB);
                      return (
                        <g key={idx}>
                          <rect
                            x={fpA.x}
                            y={fpA.y}
                            width={fpA.w}
                            height={fpA.h}
                            fill="#94a3b8"
                            fillOpacity={0.15}
                            stroke="#64748b"
                            strokeWidth={0.5}
                            strokeDasharray="2 2"
                          />
                          <rect
                            x={fpB.x}
                            y={fpB.y}
                            width={fpB.w}
                            height={fpB.h}
                            fill="#f59e0b"
                            fillOpacity={0.25}
                            stroke="#d97706"
                            strokeWidth={0.9}
                          />
                          <line
                            x1={fpA.cx}
                            y1={fpA.cy}
                            x2={fpB.cx}
                            y2={fpB.cy}
                            stroke="#b45309"
                            strokeWidth={0.75}
                          />
                          <text
                            x={fpB.cx}
                            y={fpB.cy + 1.5}
                            textAnchor="middle"
                            fontSize={3.8}
                            fontFamily="ui-monospace, monospace"
                            fontWeight={700}
                            fill="#92400e"
                          >
                            {d.elementB.code}
                          </text>
                        </g>
                      );
                    }
                    return null;
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>

        {/* Automated Comparison Highlights */}
        {comparison.highlights.length > 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 mb-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Automated Comparison Insights</span>
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-xs text-slate-200">
              {comparison.highlights.map((h, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-amber-400">•</span>
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Metrics & Cost Comparison Table + Change Log */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
          <div className="xl:col-span-2 rounded-xl bg-[#131820] border border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-mono-arch font-bold uppercase tracking-wider text-slate-300">
              Quantitative Metrics &amp; Budget Comparison
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-900/70 text-slate-400 font-mono-arch text-[11px] border-b border-slate-800">
                  <th className="text-left px-4 py-2">Metric</th>
                  <th className="text-left px-4 py-2 text-sky-300">Option A</th>
                  <th className="text-left px-4 py-2 text-emerald-300">Option B</th>
                  <th className="text-right px-4 py-2">Delta (B - A)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {metricRows.map((row) => (
                  <tr key={row.label} className="hover:bg-slate-900/40">
                    <td className="px-4 py-2 text-slate-300 font-medium">{row.label}</td>
                    <td
                      className={`px-4 py-2 font-mono-arch ${
                        row.better === 'A' ? 'text-sky-300 font-bold' : 'text-slate-200'
                      }`}
                    >
                      {row.valA}
                    </td>
                    <td
                      className={`px-4 py-2 font-mono-arch ${
                        row.better === 'B' ? 'text-emerald-300 font-bold' : 'text-slate-200'
                      }`}
                    >
                      {row.valB}
                    </td>
                    <td className="px-4 py-2 text-right font-mono-arch text-slate-400">
                      {row.delta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Detailed Element Diff Log */}
          <div className="rounded-xl bg-[#131820] border border-slate-800 flex flex-col max-h-[340px]">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-mono-arch font-bold uppercase tracking-wider text-slate-300">
              <span>Element Changes</span>
              <span className="text-slate-500">{changedDiffs.length} diff(s)</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-2 space-y-1">
              {changedDiffs.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">
                  No geometric differences between these two options.
                </div>
              ) : (
                changedDiffs.map((d, i) => {
                  const badge =
                    d.status === 'added'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : d.status === 'removed'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                  return (
                    <div key={i} className="p-2 rounded-lg bg-slate-900/50 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200 truncate">
                          {(d.elementB ?? d.elementA)?.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-arch uppercase border ${badge}`}
                        >
                          {d.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {d.changes.join(' · ')}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
