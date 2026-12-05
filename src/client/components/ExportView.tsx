import React, { useMemo, useState } from 'react';
import { Download, FileCode2, FileJson, Printer } from 'lucide-react';
import {
  renderComparisonSheetSvg,
  renderElevationsSheetSvg,
  renderFloorPlanSheetSvg,
  renderMepSheetSvg,
} from '@shared/svgExport';
import type { DesignOption, LayerVisibility, Project } from '@shared/schema';

interface ExportViewProps {
  project: Project;
  option: DesignOption;
  compareOptionId: string;
  layers: LayerVisibility;
  onUpdateMeta: (patch: Partial<Project['meta']>) => void;
}

type SheetKey = 'plan' | 'elevations' | 'mep' | 'comparison';

export const ExportView: React.FC<ExportViewProps> = ({
  project,
  option,
  compareOptionId,
  layers,
  onUpdateMeta,
}) => {
  const [sheet, setSheet] = useState<SheetKey>('plan');
  const compareOption =
    project.options.find((o) => o.id === compareOptionId) ??
    project.options.find((o) => o.id !== option.id) ??
    option;

  const svgMarkup = useMemo(() => {
    if (sheet === 'elevations') return renderElevationsSheetSvg(project, option);
    if (sheet === 'mep') return renderMepSheetSvg(project, option);
    if (sheet === 'comparison') return renderComparisonSheetSvg(project, option, compareOption);
    return renderFloorPlanSheetSvg(project, option, layers);
  }, [project, option, compareOption, sheet, layers]);

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sheets: Array<{ key: SheetKey; code: string; label: string }> = [
    { key: 'plan', code: 'A1.01', label: 'Kitchen Floor Plan' },
    { key: 'elevations', code: 'A2.01', label: 'Interior Elevations' },
    { key: 'mep', code: 'A3.01', label: 'MEP & Lighting RCP' },
    { key: 'comparison', code: 'A4.01', label: 'Option Comparison' },
  ];

  return (
    <div className="flex-1 flex bg-[#0f1318] overflow-hidden">
      {/* Left Export Controls */}
      <aside className="no-print w-72 shrink-0 bg-[#131820] border-r border-slate-800 p-4 flex flex-col gap-5 overflow-y-auto">
        <div>
          <div className="text-[10px] font-mono-arch uppercase tracking-wider text-slate-400 mb-2">
            Architectural Drawing Set
          </div>
          <div className="space-y-1.5">
            {sheets.map((s) => (
              <button
                key={s.key}
                onClick={() => setSheet(s.key)}
                className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition flex items-center justify-between ${
                  sheet === s.key
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-200 font-semibold'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>{s.label}</span>
                <span className="font-mono-arch text-[11px] opacity-80">{s.code}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Title Block Metadata */}
        <div className="space-y-2.5 border-t border-slate-800 pt-4">
          <div className="text-[10px] font-mono-arch uppercase tracking-wider text-slate-400">
            Title Block Metadata
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Project Name</label>
            <input
              type="text"
              value={project.meta.name}
              onChange={(e) => onUpdateMeta({ name: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Site Address</label>
            <input
              type="text"
              value={project.meta.address}
              onChange={(e) => onUpdateMeta({ address: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Client</label>
            <input
              type="text"
              value={project.meta.client}
              onChange={(e) => onUpdateMeta({ client: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Designer / Studio</label>
            <input
              type="text"
              value={project.meta.designer}
              onChange={(e) => onUpdateMeta({ designer: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
        </div>

        {/* Export Actions */}
        <div className="space-y-2 border-t border-slate-800 pt-4">
          <button
            onClick={() => window.print()}
            className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save Vector PDF</span>
          </button>

          <button
            onClick={() =>
              downloadBlob(
                svgMarkup,
                `${project.id}-${sheet}.svg`,
                'image/svg+xml;charset=utf-8'
              )
            }
            className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 border border-slate-700 transition"
          >
            <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
            <span>Download Scaled SVG</span>
          </button>

          <button
            onClick={() =>
              downloadBlob(
                JSON.stringify(project, null, 2),
                `${project.id}.bgraid.json`,
                'application/json'
              )
            }
            className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-medium flex items-center justify-center gap-2 border border-slate-800 transition"
          >
            <FileJson className="w-3.5 h-3.5 text-emerald-400" />
            <span>Download .bgraid.json</span>
          </button>

          <div className="text-[10.5px] text-slate-500 pt-1 leading-relaxed flex items-start gap-1.5">
            <Download className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
            <span>
              Persisted unit system (<strong className="text-slate-300">{project.meta.units}</strong>) is embedded in both JSON exports and drawing title blocks.
            </span>
          </div>
        </div>
      </aside>

      {/* Live Architectural Sheet Preview */}
      <div className="flex-1 p-6 bg-[#1a2029] overflow-auto flex items-center justify-center">
        <div
          className="print-sheet bg-white shadow-2xl border border-slate-700 rounded-sm overflow-hidden max-w-full max-h-full aspect-[1400/980]"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      </div>
    </div>
  );
};
