import React, { useEffect, useState } from 'react';
import { RotateCw, Trash2 } from 'lucide-react';
import type {
  BackFaceStyle,
  DesignOption,
  KitchenElement,
  MepItem,
  Opening,
  Project,
  Rotation,
  UnitSystem,
} from '@shared/schema';
import { formatShortDim, parseDimension } from '@shared/units';
import type { SelectionTarget } from './PlanCanvas';

interface DimInputProps {
  label: string;
  valueInches: number;
  units: UnitSystem;
  onCommit: (nextInches: number) => void;
}

const DimInput: React.FC<DimInputProps> = ({ label, valueInches, units, onCommit }) => {
  const [text, setText] = useState(() => formatShortDim(valueInches, units));

  useEffect(() => {
    setText(formatShortDim(valueInches, units));
  }, [valueInches, units]);

  const commit = () => {
    const parsed = parseDimension(text, units);
    if (parsed !== null && Number.isFinite(parsed) && parsed >= 0) {
      onCommit(parsed);
      setText(formatShortDim(parsed, units));
    } else {
      setText(formatShortDim(valueInches, units));
    }
  };

  return (
    <div>
      <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
        {label}
      </label>
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full bg-slate-900 border border-slate-700/90 rounded px-2 py-1 text-xs font-mono-arch text-slate-100 focus:outline-none focus:border-amber-500"
      />
    </div>
  );
};

const DimListInput: React.FC<{
  label: string;
  placeholder: string;
  valuesInches?: number[];
  units: UnitSystem;
  onCommit: (next?: number[]) => void;
}> = ({ label, placeholder, valuesInches, units, onCommit }) => {
  const formatList = (vals?: number[]) =>
    vals && vals.length > 0 ? vals.map((v) => formatShortDim(v, units)).join(', ') : '';

  const [text, setText] = useState(() => formatList(valuesInches));

  useEffect(() => {
    setText(formatList(valuesInches));
  }, [valuesInches, units]);

  const commit = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      onCommit(undefined);
      setText('');
      return;
    }
    const parts = trimmed
      .split(/[,/]+/)
      .map((p) => parseDimension(p.trim(), units))
      .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0)
      .slice(0, 6);
    if (parts.length > 0) {
      onCommit(parts);
      setText(formatList(parts));
    } else {
      setText(formatList(valuesInches));
    }
  };

  return (
    <div>
      <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
        {label}
      </label>
      <input
        type="text"
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full bg-slate-900 border border-slate-700/90 rounded px-2 py-1 text-xs font-mono-arch text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
      />
    </div>
  );
};

interface InspectorPanelProps {
  project: Project;
  option: DesignOption;
  selection: SelectionTarget;
  onUpdateElement: (id: string, patch: Partial<KitchenElement>) => void;
  onUpdateMep: (id: string, patch: Partial<MepItem>) => void;
  onUpdateOpening: (id: string, patch: Partial<Opening>) => void;
  onDeleteSelection: () => void;
  onUpdateRoom: (patch: { width?: number; depth?: number; ceilingHeight?: number }) => void;
  onUpdateOption: (patch: Partial<DesignOption>) => void;
  onDeleteOption: (optionId: string) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  option,
  selection,
  onUpdateElement,
  onUpdateMep,
  onUpdateOpening,
  onDeleteSelection,
  onUpdateRoom,
  onUpdateOption,
  onDeleteOption,
}) => {
  const units = project.meta.units;

  const selectedEl =
    selection?.kind === 'element'
      ? option.elements.find((e) => e.id === selection.id)
      : undefined;
  const selectedMep =
    selection?.kind === 'mep'
      ? option.mep.find((m) => m.id === selection.id)
      : undefined;
  const selectedOpening =
    selection?.kind === 'opening'
      ? project.room.openings.find((o) => o.id === selection.id)
      : undefined;

  return (
    <aside className="no-print w-72 shrink-0 bg-[#131820] border-l border-slate-800/90 flex flex-col overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
        <span className="text-[11px] font-mono-arch font-bold uppercase tracking-wider text-slate-300">
          {selectedEl
            ? `Element · ${selectedEl.code}`
            : selectedMep
              ? `MEP · ${selectedMep.category}`
              : selectedOpening
                ? `Opening · ${selectedOpening.type}`
                : 'Option & Room Shell'}
        </span>
        {(selectedEl || selectedMep || selectedOpening) && (
          <button
            onClick={onDeleteSelection}
            title="Delete selected item"
            className="p-1 rounded text-rose-400 hover:bg-rose-950/60"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
        {selectedEl ? (
          <>
            <div className="space-y-2">
              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Name
                </label>
                <input
                  type="text"
                  value={selectedEl.name}
                  onChange={(e) => onUpdateElement(selectedEl.id, { name: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                    Tag Code
                  </label>
                  <input
                    type="text"
                    value={selectedEl.code}
                    onChange={(e) => onUpdateElement(selectedEl.id, { code: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-amber-300"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                    Facing
                  </label>
                  <button
                    onClick={() =>
                      onUpdateElement(selectedEl.id, {
                        rotation: (((selectedEl.rotation + 90) % 360) as Rotation),
                      })
                    }
                    className="w-full bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-200 flex items-center justify-between"
                  >
                    <span>{selectedEl.rotation}°</span>
                    <RotateCw className="w-3 h-3 text-amber-400" />
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 grid grid-cols-2 gap-2">
              <DimInput
                label="Pos X"
                valueInches={selectedEl.x}
                units={units}
                onCommit={(x) => onUpdateElement(selectedEl.id, { x })}
              />
              <DimInput
                label="Pos Y"
                valueInches={selectedEl.y}
                units={units}
                onCommit={(y) => onUpdateElement(selectedEl.id, { y })}
              />
              <DimInput
                label="Width"
                valueInches={selectedEl.width}
                units={units}
                onCommit={(width) => onUpdateElement(selectedEl.id, { width })}
              />
              <DimInput
                label="Depth"
                valueInches={selectedEl.depth}
                units={units}
                onCommit={(depth) => onUpdateElement(selectedEl.id, { depth })}
              />
              <DimInput
                label="Height"
                valueInches={selectedEl.height}
                units={units}
                onCommit={(height) => onUpdateElement(selectedEl.id, { height })}
              />
              <DimInput
                label="Elev AFF"
                valueInches={selectedEl.elevation}
                units={units}
                onCommit={(elevation) => onUpdateElement(selectedEl.id, { elevation })}
              />
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Assigned Wall
                </label>
                <select
                  value={selectedEl.wallId ?? ''}
                  onChange={(e) =>
                    onUpdateElement(selectedEl.id, {
                      wallId: e.target.value || undefined,
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                >
                  <option value="">Freestanding / Island</option>
                  {project.room.walls.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-300">Has Countertop</label>
                <input
                  type="checkbox"
                  checked={selectedEl.countertop}
                  onChange={(e) =>
                    onUpdateElement(selectedEl.id, { countertop: e.target.checked })
                  }
                  className="accent-amber-500"
                />
              </div>

              {(selectedEl.category === 'base_cabinet' ||
                selectedEl.category === 'upper_cabinet' ||
                selectedEl.category === 'tall_cabinet' ||
                selectedEl.category === 'corner_cabinet' ||
                selectedEl.category === 'island' ||
                selectedEl.type === 'cooktop' ||
                selectedEl.type === 'microwave_drawer') && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                        {selectedEl.category === 'island' ? 'Front Doors' : 'Doors'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={6}
                        value={selectedEl.doors}
                        onChange={(e) =>
                          onUpdateElement(selectedEl.id, {
                            doors: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                        {selectedEl.category === 'island' ? 'Front Drawers' : 'Drawers'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={6}
                        value={selectedEl.drawers}
                        onChange={(e) =>
                          onUpdateElement(selectedEl.id, {
                            drawers: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                      />
                    </div>
                  </div>

                  {selectedEl.drawers > 0 && (
                    <DimListInput
                      label="Drawer Heights (Top→Btm)"
                      placeholder={units === 'metric' ? 'e.g. 200mm, 460mm' : 'e.g. 8", 18"'}
                      valuesInches={selectedEl.drawerHeights}
                      units={units}
                      onCommit={(drawerHeights) =>
                        onUpdateElement(selectedEl.id, {
                          drawerHeights,
                          ...(drawerHeights && selectedEl.doors === 0
                            ? { drawers: drawerHeights.length }
                            : {}),
                        })
                      }
                    />
                  )}

                  {selectedEl.doors > 1 && (
                    <DimListInput
                      label="Door Widths (Left→Right)"
                      placeholder={units === 'metric' ? 'e.g. 300mm, 600mm' : 'e.g. 12", 24"'}
                      valuesInches={selectedEl.doorWidths}
                      units={units}
                      onCommit={(doorWidths) =>
                        onUpdateElement(selectedEl.id, {
                          doorWidths,
                          ...(doorWidths ? { doors: doorWidths.length } : {}),
                        })
                      }
                    />
                  )}
                </div>
              )}

              {selectedEl.category === 'island' && (
                <div className="border-t border-slate-800/80 pt-2.5 space-y-2">
                  <div className="text-[10px] font-mono-arch uppercase text-amber-400 tracking-wider">
                    Seating / Back Elevation
                  </div>
                  <DimInput
                    label="Seating Overhang"
                    valueInches={selectedEl.overhang?.back ?? 12}
                    units={units}
                    onCommit={(back) =>
                      onUpdateElement(selectedEl.id, {
                        overhang: {
                          front: selectedEl.overhang?.front ?? 1.5,
                          back,
                          left: selectedEl.overhang?.left ?? 1.5,
                          right: selectedEl.overhang?.right ?? 1.5,
                        },
                      })
                    }
                  />
                  <div>
                    <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                      Back Face Style
                    </label>
                    <select
                      value={selectedEl.backFace?.style ?? 'plain_panel'}
                      onChange={(e) => {
                        const style = e.target.value as BackFaceStyle;
                        onUpdateElement(selectedEl.id, {
                          backFace: {
                            style,
                            doors:
                              style === 'cabinets'
                                ? Math.max(2, selectedEl.backFace?.doors ?? 4)
                                : 0,
                            drawers: style === 'cabinets' ? (selectedEl.backFace?.drawers ?? 0) : 0,
                            hingeSide: style === 'cabinets' ? 'both' : 'none',
                            panels:
                              style === 'wainscoting' || style === 'open_shelving'
                                ? (selectedEl.backFace?.panels ?? 3)
                                : undefined,
                            notes: selectedEl.backFace?.notes,
                          },
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="plain_panel">Plain Finished Panel</option>
                      <option value="wainscoting">Wainscoting / Shaker Panels</option>
                      <option value="cabinets">Storage Cabinets</option>
                      <option value="open_shelving">Open Shelving</option>
                    </select>
                  </div>

                  {selectedEl.backFace?.style === 'cabinets' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                          Back Doors
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={6}
                          value={selectedEl.backFace.doors}
                          onChange={(e) =>
                            onUpdateElement(selectedEl.id, {
                              backFace: {
                                ...selectedEl.backFace!,
                                doors: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                              },
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                          Back Drawers
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={6}
                          value={selectedEl.backFace.drawers}
                          onChange={(e) =>
                            onUpdateElement(selectedEl.id, {
                              backFace: {
                                ...selectedEl.backFace!,
                                drawers: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                              },
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                        />
                      </div>
                    </div>
                  )}

                  {(selectedEl.backFace?.style === 'wainscoting' ||
                    selectedEl.backFace?.style === 'open_shelving') && (
                    <div>
                      <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                        Panel / Shelf Bays
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={selectedEl.backFace.panels ?? 3}
                        onChange={(e) =>
                          onUpdateElement(selectedEl.id, {
                            backFace: {
                              ...selectedEl.backFace!,
                              panels: Math.max(1, Math.min(6, Number(e.target.value) || 3)),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Est. Unit Cost ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={selectedEl.unitCost ?? 0}
                  onChange={(e) =>
                    onUpdateElement(selectedEl.id, {
                      unitCost: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Construction Notes
                </label>
                <textarea
                  rows={2}
                  value={selectedEl.notes ?? ''}
                  onChange={(e) => onUpdateElement(selectedEl.id, { notes: e.target.value })}
                  placeholder="Spec notes, filler strips, panel-ready..."
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 resize-none"
                />
              </div>
            </div>
          </>
        ) : selectedMep ? (
          <div className="space-y-3">
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Label
              </label>
              <input
                type="text"
                value={selectedMep.label}
                onChange={(e) => onUpdateMep(selectedMep.id, { label: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <DimInput
                label="Pos X"
                valueInches={selectedMep.x}
                units={units}
                onCommit={(x) => onUpdateMep(selectedMep.id, { x })}
              />
              <DimInput
                label="Pos Y"
                valueInches={selectedMep.y}
                units={units}
                onCommit={(y) => onUpdateMep(selectedMep.id, { y })}
              />
              <DimInput
                label="Height AFF"
                valueInches={selectedMep.elevation}
                units={units}
                onCommit={(elevation) => onUpdateMep(selectedMep.id, { elevation })}
              />
              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Circuit
                </label>
                <input
                  type="text"
                  value={selectedMep.circuit ?? ''}
                  onChange={(e) => onUpdateMep(selectedMep.id, { circuit: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono-arch text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Trade Notes
              </label>
              <textarea
                rows={3}
                value={selectedMep.notes ?? ''}
                onChange={(e) => onUpdateMep(selectedMep.id, { notes: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 resize-none"
              />
            </div>
          </div>
        ) : selectedOpening ? (
          <div className="space-y-3">
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Opening Label
              </label>
              <input
                type="text"
                value={selectedOpening.label}
                onChange={(e) => onUpdateOpening(selectedOpening.id, { label: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Wall
              </label>
              <select
                value={selectedOpening.wallId}
                onChange={(e) => onUpdateOpening(selectedOpening.id, { wallId: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
              >
                {project.room.walls.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <DimInput
                label="Wall Offset"
                valueInches={selectedOpening.offset}
                units={units}
                onCommit={(offset) => onUpdateOpening(selectedOpening.id, { offset })}
              />
              <DimInput
                label="Width"
                valueInches={selectedOpening.width}
                units={units}
                onCommit={(width) => onUpdateOpening(selectedOpening.id, { width })}
              />
              <DimInput
                label="Height"
                valueInches={selectedOpening.height}
                units={units}
                onCommit={(height) => onUpdateOpening(selectedOpening.id, { height })}
              />
              <DimInput
                label="Sill AFF"
                valueInches={selectedOpening.sillHeight}
                units={units}
                onCommit={(sillHeight) => onUpdateOpening(selectedOpening.id, { sillHeight })}
              />
            </div>
          </div>
        ) : (
          /* Default: Option & Room Shell Inspector */
          <>
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono-arch uppercase text-amber-400 tracking-wider">
                Active Option
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Option Name</label>
                <input
                  type="text"
                  value={option.name}
                  onChange={(e) => onUpdateOption({ name: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Design Summary</label>
                <textarea
                  rows={3}
                  value={option.summary}
                  onChange={(e) => onUpdateOption({ summary: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 resize-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="text-[10px] font-mono-arch uppercase text-slate-400 tracking-wider">
                Room Shell Dimensions
              </div>
              <div className="grid grid-cols-2 gap-2">
                <DimInput
                  label="Width (X)"
                  valueInches={project.room.width}
                  units={units}
                  onCommit={(width) => onUpdateRoom({ width })}
                />
                <DimInput
                  label="Depth (Y)"
                  valueInches={project.room.depth}
                  units={units}
                  onCommit={(depth) => onUpdateRoom({ depth })}
                />
                <DimInput
                  label="Ceiling H"
                  valueInches={project.room.ceilingHeight}
                  units={units}
                  onCommit={(ceilingHeight) => onUpdateRoom({ ceilingHeight })}
                />
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="text-[10px] font-mono-arch uppercase text-slate-400 tracking-wider">
                Finish Palette
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Cabinet Finish</label>
                <input
                  type="text"
                  value={option.finishPalette.cabinetColor}
                  onChange={(e) =>
                    onUpdateOption({
                      finishPalette: { ...option.finishPalette, cabinetColor: e.target.value },
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Countertop</label>
                <input
                  type="text"
                  value={option.finishPalette.countertopMaterial}
                  onChange={(e) =>
                    onUpdateOption({
                      finishPalette: {
                        ...option.finishPalette,
                        countertopMaterial: e.target.value,
                      },
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Backsplash</label>
                <input
                  type="text"
                  value={option.finishPalette.backsplashMaterial}
                  onChange={(e) =>
                    onUpdateOption({
                      finishPalette: {
                        ...option.finishPalette,
                        backsplashMaterial: e.target.value,
                      },
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                />
              </div>
            </div>

            {project.options.length > 1 && (
              <div className="border-t border-slate-800 pt-3">
                <button
                  onClick={() => onDeleteOption(option.id)}
                  className="w-full py-1.5 rounded-md border border-rose-800/70 bg-rose-950/30 hover:bg-rose-950/60 text-rose-300 text-xs flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete This Option</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
