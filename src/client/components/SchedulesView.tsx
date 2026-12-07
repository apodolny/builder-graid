import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { analyzeOption } from '@shared/analysis';
import { DEFAULT_COST_CATALOG } from '@shared/catalog';
import { generateSchedules } from '@shared/schedules';
import type { CostRule, DesignOption, Project } from '@shared/schema';
import { formatArea, formatDimension, formatLinearRun, formatVolume } from '@shared/units';

interface SchedulesViewProps {
  project: Project;
  option: DesignOption;
  onUpdateCostCatalog: (nextCatalog: Record<string, CostRule>) => void;
  onLocateElement: (elementId: string) => void;
}

type SubTab = 'nkba' | 'cabinets' | 'appliances' | 'mep' | 'cost';

export const SchedulesView: React.FC<SchedulesViewProps> = ({
  project,
  option,
  onUpdateCostCatalog,
  onLocateElement,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('nkba');
  const analysis = useMemo(() => analyzeOption(project, option), [project, option]);
  const schedules = useMemo(() => generateSchedules(project, option), [project, option]);
  const units = project.meta.units;

  const mergedCatalog: Record<string, CostRule> = {
    ...DEFAULT_COST_CATALOG,
    ...(project.costCatalog ?? {}),
  };

  const tabs: Array<{ id: SubTab; label: string; count?: number }> = [
    { id: 'nkba', label: 'NKBA & Code Checks', count: analysis.checks.length },
    { id: 'cabinets', label: 'Cabinet Schedule', count: schedules.cabinets.length },
    { id: 'appliances', label: 'Appliance Schedule', count: schedules.appliances.length },
    { id: 'mep', label: 'Openings & MEP', count: schedules.openings.length + schedules.mep.length },
    { id: 'cost', label: 'Cost Estimator' },
  ];

  return (
    <div className="flex-1 flex flex-col bg-[#0f1318] overflow-hidden">
      {/* KPI Header Cards */}
      <div className="p-4 border-b border-slate-800 grid grid-cols-2 lg:grid-cols-5 gap-3 bg-[#131820]">
        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[10px] font-mono-arch uppercase text-slate-400">NKBA Score</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-mono-arch font-bold ${
                analysis.metrics.nkbaScore >= 85
                  ? 'text-emerald-400'
                  : analysis.metrics.nkbaScore >= 65
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {analysis.metrics.nkbaScore}
            </span>
            <span className="text-xs text-slate-500">/ 100</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {analysis.metrics.passCount} Pass · {analysis.metrics.warnCount} Warn · {analysis.metrics.failCount} Fail
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[10px] font-mono-arch uppercase text-slate-400">Countertop Area</div>
          <div className="mt-1 text-xl font-mono-arch font-bold text-slate-100">
            {formatArea(analysis.metrics.countertopAreaSqIn, units)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Base Run: {formatLinearRun(analysis.metrics.baseLinearIn, units)}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[10px] font-mono-arch uppercase text-slate-400">Cabinet Storage</div>
          <div className="mt-1 text-xl font-mono-arch font-bold text-slate-100">
            {formatVolume(analysis.metrics.storageVolumeCuIn, units)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {analysis.metrics.cabinetCount} cabinets · {analysis.metrics.seatingCount} stools
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[10px] font-mono-arch uppercase text-slate-400">Work Triangle</div>
          <div className="mt-1 text-xl font-mono-arch font-bold text-slate-100">
            {analysis.workTriangle.perimeterIn
              ? formatDimension(analysis.workTriangle.perimeterIn, units)
              : 'Incomplete'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Min Aisle:{' '}
            {analysis.metrics.minAisleIn
              ? formatDimension(analysis.metrics.minAisleIn, units)
              : '—'}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/90 border border-amber-500/30">
          <div className="text-[10px] font-mono-arch uppercase text-amber-400">Est. Rough Budget</div>
          <div className="mt-1 text-xl font-mono-arch font-bold text-amber-300">
            ${analysis.metrics.estimatedCost.total.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Materials &amp; MEP rough-in
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="px-4 py-2 bg-[#11161e] border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition ${
              subTab === t.id
                ? 'bg-slate-800 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span>{t.label}</span>
            {t.count !== undefined && (
              <span className="px-1.5 py-0.2 rounded bg-slate-950 text-[10px] font-mono-arch text-slate-400">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-4">
        {subTab === 'nkba' && (
          <div className="max-w-5xl space-y-2.5">
            {analysis.checks.map((c) => {
              const Icon =
                c.status === 'pass'
                  ? CheckCircle2
                  : c.status === 'warn'
                    ? AlertTriangle
                    : XCircle;
              const style =
                c.status === 'pass'
                  ? 'border-emerald-800/60 bg-emerald-950/20 text-emerald-300'
                  : c.status === 'warn'
                    ? 'border-amber-800/60 bg-amber-950/20 text-amber-300'
                    : 'border-rose-800/60 bg-rose-950/25 text-rose-300';
              return (
                <div
                  key={c.id}
                  className={`p-3.5 rounded-xl border flex items-start justify-between gap-4 ${style}`}
                >
                  <div className="flex items-start gap-3">
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-arch text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-950/60">
                          {c.code}
                        </span>
                        <span className="text-sm font-semibold text-slate-100">{c.title}</span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1">{c.message}</p>
                      <div className="mt-1.5 flex flex-wrap gap-4 text-[11px] font-mono-arch text-slate-400">
                        <span>Measured: <strong className="text-slate-100">{c.measured}</strong></span>
                        <span>Guideline: {c.required}</span>
                      </div>
                    </div>
                  </div>
                  {c.elementIds[0] && (
                    <button
                      onClick={() => onLocateElement(c.elementIds[0])}
                      className="px-2.5 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 shrink-0"
                    >
                      Locate
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {subTab === 'cabinets' && (
          <div className="rounded-xl bg-[#131820] border border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-900/80 text-slate-400 font-mono-arch text-[11px] border-b border-slate-800">
                  <th className="text-left px-3 py-2.5">Tag</th>
                  <th className="text-left px-3 py-2.5">Description</th>
                  <th className="text-left px-3 py-2.5">Purpose</th>
                  <th className="text-left px-3 py-2.5">Wall</th>
                  <th className="text-right px-3 py-2.5">W</th>
                  <th className="text-right px-3 py-2.5">D</th>
                  <th className="text-right px-3 py-2.5">H</th>
                  <th className="text-right px-3 py-2.5">Elev</th>
                  <th className="text-left px-3 py-2.5">Config</th>
                  <th className="text-right px-3 py-2.5">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {schedules.cabinets.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => onLocateElement(row.id)}
                    className="hover:bg-slate-800/50 cursor-pointer"
                  >
                    <td className="px-3 py-2 font-mono-arch font-bold text-amber-300">{row.tag}</td>
                    <td className="px-3 py-2 text-slate-200">{row.name}</td>
                    <td className="px-3 py-2 text-emerald-300">{row.purpose || <span className="text-slate-600">—</span>}</td>
                    <td className="px-3 py-2 text-slate-400">{row.wall}</td>
                    <td className="px-3 py-2 text-right font-mono-arch">{row.width}</td>
                    <td className="px-3 py-2 text-right font-mono-arch">{row.depth}</td>
                    <td className="px-3 py-2 text-right font-mono-arch">{row.height}</td>
                    <td className="px-3 py-2 text-right font-mono-arch text-slate-400">{row.elevation}</td>
                    <td className="px-3 py-2 font-mono-arch text-slate-300">{row.configuration}</td>
                    <td className="px-3 py-2 text-right font-mono-arch text-slate-200">
                      ${row.cost.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === 'appliances' && (
          <div className="rounded-xl bg-[#131820] border border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-900/80 text-slate-400 font-mono-arch text-[11px] border-b border-slate-800">
                  <th className="text-left px-3 py-2.5">Tag</th>
                  <th className="text-left px-3 py-2.5">Appliance / Fixture</th>
                  <th className="text-left px-3 py-2.5">Dimensions</th>
                  <th className="text-left px-3 py-2.5">Utility Requirements</th>
                  <th className="text-left px-3 py-2.5">Location</th>
                  <th className="text-right px-3 py-2.5">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {schedules.appliances.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => onLocateElement(row.id)}
                    className="hover:bg-slate-800/50 cursor-pointer"
                  >
                    <td className="px-3 py-2 font-mono-arch font-bold text-sky-300">{row.tag}</td>
                    <td className="px-3 py-2 text-slate-100 font-medium">{row.name}</td>
                    <td className="px-3 py-2 font-mono-arch text-slate-300">{row.dimensions}</td>
                    <td className="px-3 py-2 text-slate-300">{row.utilityReq}</td>
                    <td className="px-3 py-2 text-slate-400">{row.wall}</td>
                    <td className="px-3 py-2 text-right font-mono-arch text-slate-200">
                      ${row.cost.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === 'mep' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#131820] border border-slate-800 overflow-x-auto">
              <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-mono-arch font-bold text-slate-300">
                OPENING SCHEDULE (DOORS &amp; WINDOWS)
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-900/80 text-slate-400 font-mono-arch text-[11px] border-b border-slate-800">
                    <th className="text-left px-3 py-2">Tag</th>
                    <th className="text-left px-3 py-2">Type</th>
                    <th className="text-left px-3 py-2">Wall</th>
                    <th className="text-right px-3 py-2">Width</th>
                    <th className="text-right px-3 py-2">Height</th>
                    <th className="text-right px-3 py-2">Sill AFF</th>
                    <th className="text-left px-3 py-2">Swing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {schedules.openings.map((o) => (
                    <tr key={o.id}>
                      <td className="px-3 py-2 font-mono-arch font-bold text-slate-200">{o.tag}</td>
                      <td className="px-3 py-2 capitalize">{o.type}</td>
                      <td className="px-3 py-2 text-slate-400">{o.wall}</td>
                      <td className="px-3 py-2 text-right font-mono-arch">{o.width}</td>
                      <td className="px-3 py-2 text-right font-mono-arch">{o.height}</td>
                      <td className="px-3 py-2 text-right font-mono-arch">{o.sillHeight}</td>
                      <td className="px-3 py-2 text-slate-400">{o.swing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl bg-[#131820] border border-slate-800 overflow-x-auto">
              <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-mono-arch font-bold text-slate-300">
                MEP, ELECTRICAL &amp; LIGHTING SCHEDULE
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-900/80 text-slate-400 font-mono-arch text-[11px] border-b border-slate-800">
                    <th className="text-left px-3 py-2">Tag</th>
                    <th className="text-left px-3 py-2">Trade</th>
                    <th className="text-left px-3 py-2">Label</th>
                    <th className="text-right px-3 py-2">Mounting Height</th>
                    <th className="text-left px-3 py-2">Spec</th>
                    <th className="text-left px-3 py-2">Circuit</th>
                    <th className="text-right px-3 py-2">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {schedules.mep.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 font-mono-arch font-bold text-amber-300">{m.tag}</td>
                      <td className="px-3 py-2 uppercase font-mono-arch text-[10px] text-slate-400">{m.category}</td>
                      <td className="px-3 py-2 text-slate-100">{m.label}</td>
                      <td className="px-3 py-2 text-right font-mono-arch">{m.mountingHeight}</td>
                      <td className="px-3 py-2 font-mono-arch text-slate-300">{m.spec}</td>
                      <td className="px-3 py-2 font-mono-arch text-slate-400">{m.circuit}</td>
                      <td className="px-3 py-2 text-right font-mono-arch">${m.cost.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'cost' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-5xl">
            <div className="rounded-xl bg-[#131820] border border-slate-800 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 mb-3">
                <DollarSign className="w-4 h-4 text-amber-400" />
                <span>Itemized Rough Estimate — {option.name}</span>
              </div>
              <div className="divide-y divide-slate-800">
                {analysis.metrics.estimatedCost.lineItems.map((item) => (
                  <div key={item.label} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="text-slate-200 font-medium">{item.label}</div>
                      <div className="text-[11px] font-mono-arch text-slate-500">{item.quantity}</div>
                    </div>
                    <div className="font-mono-arch font-semibold text-slate-100">
                      ${item.amount.toLocaleString()}
                    </div>
                  </div>
                ))}
                <div className="pt-3 flex items-center justify-between text-sm font-bold">
                  <span className="text-amber-300">Estimated Total</span>
                  <span className="font-mono-arch text-amber-300 text-lg">
                    ${analysis.metrics.estimatedCost.total.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#131820] border border-slate-800 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 mb-3">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <span>Editable Unit Cost Assumptions</span>
              </div>
              <div className="space-y-3">
                {Object.entries(mergedCatalog)
                  .filter(([k]) => k !== 'install_labor_pct')
                  .map(([key, rule]) => (
                    <div key={key} className="flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="text-slate-200">{rule.label}</div>
                        <div className="text-[10px] font-mono-arch text-slate-500">
                          per {rule.unit.replace('_', ' ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-slate-400">$</span>
                        <input
                          type="number"
                          min={0}
                          value={rule.unitCost}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            onUpdateCostCatalog({
                              ...mergedCatalog,
                              [key]: { ...rule, unitCost: val },
                            });
                          }}
                          className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right font-mono-arch text-slate-100"
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
