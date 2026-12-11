import React, { useEffect, useRef, useState } from 'react';
import { Box, RotateCw, Trash2, Upload, X } from 'lucide-react';
import type {
  BackFaceStyle,
  CustomApplianceFinish,
  CustomAppliancePreset,
  CustomModelSpec,
  DesignOption,
  DoorMechanism,
  DoorStyle,
  KitchenElement,
  MaterialSpec,
  MepItem,
  Opening,
  OptionMaterials,
  Project,
  Rotation,
  SurfacePattern,
  UnitSystem,
} from '@shared/schema';
import { formatShortDim, parseDimension } from '@shared/units';
import { apiUploadModelAsset } from '../api';
import { resolveOptionMaterials } from '../three/buildKitchenScene';
import type { SelectionTarget } from './PlanCanvas';

const CABINET_PATTERNS: Array<{ value: SurfacePattern; label: string }> = [
  { value: 'wood_oak', label: 'Rift Oak' },
  { value: 'wood_walnut', label: 'Walnut' },
  { value: 'wood_maple', label: 'Maple' },
  { value: 'wood_ash', label: 'Ash' },
  { value: 'solid', label: 'Painted / Solid' },
];

const STONE_PATTERNS: Array<{ value: SurfacePattern; label: string }> = [
  { value: 'stone_quartzite', label: 'Quartzite' },
  { value: 'stone_marble', label: 'Marble' },
  { value: 'stone_soapstone', label: 'Soapstone' },
  { value: 'stone_concrete', label: 'Concrete' },
  { value: 'solid', label: 'Solid' },
];

const TILE_PATTERNS: Array<{ value: SurfacePattern; label: string }> = [
  { value: 'tile_zellige', label: 'Zellige' },
  { value: 'tile_square', label: 'Square Grid' },
  { value: 'tile_subway', label: 'Subway' },
  { value: 'tile_herringbone', label: 'Herringbone' },
  { value: 'tile_slab', label: 'Full Slab' },
];

const FLOOR_PATTERNS: Array<{ value: SurfacePattern; label: string }> = [
  { value: 'floor_oak_plank', label: 'Oak Plank' },
  { value: 'floor_walnut_plank', label: 'Walnut Plank' },
  { value: 'floor_herringbone', label: 'Herringbone' },
  { value: 'floor_terrazzo', label: 'Terrazzo' },
  { value: 'floor_slate', label: 'Slate Tile' },
  { value: 'floor_lawn', label: 'Grass Lawn' },
  { value: 'floor_pavers', label: 'Stone Pavers' },
  { value: 'floor_gravel', label: 'Gravel / DG' },
  { value: 'floor_deck', label: 'Cedar Deck' },
  { value: 'solid', label: 'Solid' },
];

function toHexColor(c: string): string {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  return '#d4b48c';
}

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
  const modelFileRef = useRef<HTMLInputElement>(null);
  const [modelUploading, setModelUploading] = useState(false);
  const [modelUploadErr, setModelUploadErr] = useState<string | null>(null);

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
              <div>
                <label className="text-[10px] font-mono-arch uppercase text-amber-300/90 block mb-1">
                  Purpose <span className="text-slate-500 normal-case font-sans">(3D floating label)</span>
                </label>
                <input
                  type="text"
                  list="cabinet-purpose-suggestions"
                  value={selectedEl.purpose ?? ''}
                  onChange={(e) =>
                    onUpdateElement(selectedEl.id, {
                      purpose: e.target.value || undefined,
                    })
                  }
                  placeholder="e.g. Pots & Pans, Coffee Station, Trash..."
                  className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500/80 focus:outline-none rounded px-2 py-1 text-xs text-amber-100 placeholder:text-slate-600"
                />
                <datalist id="cabinet-purpose-suggestions">
                  <option value="Pots & Pans" />
                  <option value="Spices & Oils" />
                  <option value="Trash & Recycling" />
                  <option value="Everyday Dishes" />
                  <option value="Glasses & Mugs" />
                  <option value="Utensils & Flatware" />
                  <option value="Coffee Station" />
                  <option value="Baking & Sheets" />
                  <option value="Pantry / Dry Goods" />
                  <option value="Small Appliances" />
                  <option value="Cleaning Supplies" />
                  <option value="Serving & Linens" />
                  <option value="Food Prep" />
                </datalist>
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
                selectedEl.category === 'closet' ||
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

                  {(selectedEl.doors > 0 || selectedEl.drawers > 0) && (
                    <div className="space-y-2 pt-1">
                      {selectedEl.doors > 0 && (
                        <>
                          <div>
                            <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                              Door Style
                            </label>
                            <select
                              value={selectedEl.doorStyle ?? 'shaker'}
                              onChange={(e) =>
                                onUpdateElement(selectedEl.id, {
                                  doorStyle: e.target.value as DoorStyle,
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                            >
                              <option value="shaker">Shaker (Recessed Panel)</option>
                              <option value="solid">Flat Slab (Solid)</option>
                              <option value="glass">Clear Glass Display</option>
                              <option value="reeded_glass">Reeded / Fluted Glass</option>
                              <option value="mullion_glass">Mullion Glass</option>
                              <option value="open">Open Display Shelves</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                              Door Mechanism
                            </label>
                            <select
                              value={selectedEl.doorMechanism ?? 'hinged'}
                              onChange={(e) => {
                                const mech = e.target.value as DoorMechanism;
                                const isTallCab =
                                  selectedEl.category === 'tall_cabinet' ||
                                  selectedEl.height >= 60;
                                onUpdateElement(selectedEl.id, {
                                  doorMechanism: mech,
                                  ...(mech === 'pocket' && !selectedEl.interiorConfig
                                    ? {
                                        interiorConfig: isTallCab
                                          ? {
                                              counterHeight: 34,
                                              shelves: 2,
                                              rolloutDrawers: 4,
                                              rolloutColumns: 1,
                                              upperBridgeHeight: 16,
                                            }
                                          : { shelves: 2, rolloutDrawers: 0 },
                                      }
                                    : {}),
                                });
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                            >
                              <option value="hinged">Standard Hinged Swing</option>
                              <option value="pocket">Retractable Pocket Doors</option>
                            </select>
                          </div>
                        </>
                      )}

                      {/* Open / Closed Visualization State */}
                      <div className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded px-2 py-1.5">
                        <label className="text-xs text-slate-200 font-medium">
                          {selectedEl.doorMechanism === 'pocket'
                            ? 'Pocket Doors Retracted (Open)'
                            : selectedEl.doors > 0
                              ? 'Visualize Doors Open'
                              : 'Visualize Drawers Open'}
                        </label>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedEl.doorsOpen)}
                          onChange={(e) =>
                            onUpdateElement(selectedEl.id, {
                              doorsOpen: e.target.checked,
                            })
                          }
                          className="accent-amber-500"
                        />
                      </div>

                      {/* Pocket-Door Interior Bay Configurator */}
                      {selectedEl.doorMechanism === 'pocket' && (
                        <div className="space-y-2 bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                          <div className="text-[10px] font-mono-arch uppercase text-amber-300 tracking-wider">
                            Pocket-Door Interior Bay
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <DimInput
                              label="Counter Shelf H"
                              valueInches={selectedEl.interiorConfig?.counterHeight ?? 0}
                              units={units}
                              onCommit={(val) =>
                                onUpdateElement(selectedEl.id, {
                                  interiorConfig: {
                                    ...(selectedEl.interiorConfig ?? {}),
                                    counterHeight: Math.max(0, val),
                                  },
                                })
                              }
                            />
                            <DimInput
                              label="Upper Bridge H"
                              valueInches={selectedEl.interiorConfig?.upperBridgeHeight ?? 0}
                              units={units}
                              onCommit={(val) =>
                                onUpdateElement(selectedEl.id, {
                                  interiorConfig: {
                                    ...(selectedEl.interiorConfig ?? {}),
                                    upperBridgeHeight: Math.max(0, val),
                                  },
                                })
                              }
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <div>
                              <label className="text-[10px] text-slate-400 block mb-0.5">
                                Shelves
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={8}
                                value={selectedEl.interiorConfig?.shelves ?? 2}
                                onChange={(e) =>
                                  onUpdateElement(selectedEl.id, {
                                    interiorConfig: {
                                      ...(selectedEl.interiorConfig ?? {}),
                                      shelves: Math.max(0, Math.min(8, Number(e.target.value) || 0)),
                                    },
                                  })
                                }
                                className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-xs font-mono-arch text-slate-100"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-400 block mb-0.5">
                                Roll-Outs
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={6}
                                value={selectedEl.interiorConfig?.rolloutDrawers ?? 0}
                                onChange={(e) =>
                                  onUpdateElement(selectedEl.id, {
                                    interiorConfig: {
                                      ...(selectedEl.interiorConfig ?? {}),
                                      rolloutDrawers: Math.max(
                                        0,
                                        Math.min(6, Number(e.target.value) || 0)
                                      ),
                                    },
                                  })
                                }
                                className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-xs font-mono-arch text-slate-100"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-400 block mb-0.5">
                                Stacks
                              </label>
                              <select
                                value={selectedEl.interiorConfig?.rolloutColumns ?? 1}
                                onChange={(e) =>
                                  onUpdateElement(selectedEl.id, {
                                    interiorConfig: {
                                      ...(selectedEl.interiorConfig ?? {}),
                                      rolloutColumns: Number(e.target.value) === 2 ? 2 : 1,
                                    },
                                  })
                                }
                                className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-xs text-slate-100"
                              >
                                <option value={1}>1 Col</option>
                                <option value={2}>2 Cols</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      )}

                      {(selectedEl.doorStyle === 'glass' ||
                        selectedEl.doorStyle === 'reeded_glass' ||
                        selectedEl.doorStyle === 'mullion_glass' ||
                        selectedEl.doorStyle === 'open' ||
                        selectedEl.doorMechanism === 'pocket' ||
                        selectedEl.doorsOpen) && (
                        <div className="flex items-center justify-between">
                          <label className="text-xs text-slate-300">Interior Display Light</label>
                          <input
                            type="checkbox"
                            checked={Boolean(selectedEl.interiorLight)}
                            onChange={(e) =>
                              onUpdateElement(selectedEl.id, {
                                interiorLight: e.target.checked,
                              })
                            }
                            className="accent-amber-500"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(selectedEl.type === 'refrigerator' ||
                selectedEl.type === 'dishwasher' ||
                selectedEl.type === 'microwave_drawer' ||
                selectedEl.type === 'wine_cooler') && (
                <div className="flex items-center justify-between pt-1">
                  <label className="text-xs text-slate-300">Panel-Ready Cabinetry Front</label>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedEl.panelReady)}
                    onChange={(e) =>
                      onUpdateElement(selectedEl.id, { panelReady: e.target.checked })
                    }
                    className="accent-amber-500"
                  />
                </div>
              )}

              <div className="border-t border-slate-800/80 pt-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono-arch uppercase text-slate-400">
                    Element Material Override
                  </span>
                  {selectedEl.material && (
                    <button
                      onClick={() => onUpdateElement(selectedEl.id, { material: undefined })}
                      className="text-[10px] text-amber-400 hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={toHexColor(selectedEl.material?.color ?? '#caa77b')}
                    onChange={(e) =>
                      onUpdateElement(selectedEl.id, {
                        material: { ...(selectedEl.material ?? {}), color: e.target.value },
                      })
                    }
                    className="w-7 h-6 rounded border border-slate-700 bg-slate-900 cursor-pointer shrink-0"
                  />
                  <select
                    value={selectedEl.material?.pattern ?? ''}
                    onChange={(e) =>
                      onUpdateElement(selectedEl.id, {
                        material: e.target.value
                          ? {
                              ...(selectedEl.material ?? {}),
                              pattern: e.target.value as SurfacePattern,
                            }
                          : undefined,
                      })
                    }
                    className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="">Inherit Option Material</option>
                    {[...CABINET_PATTERNS, ...STONE_PATTERNS].map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Custom 3D Appliance & External .GLB / .GLTF / .OBJ Model Controls */}
              {(selectedEl.category === 'appliance' ||
                selectedEl.type === 'custom_appliance' ||
                selectedEl.category === 'furniture' ||
                Boolean(selectedEl.customModel)) && (
                <div className="border-t border-slate-800/80 pt-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono-arch uppercase text-indigo-300 tracking-wider flex items-center gap-1">
                      <Box className="w-3 h-3" />
                      3D Appliance / Mesh
                    </span>
                    {(selectedEl.customModel?.url || selectedEl.customModel?.dataUrl) && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateElement(selectedEl.id, {
                            customModel:
                              selectedEl.type === 'custom_appliance'
                                ? {
                                    preset: selectedEl.customModel?.preset ?? 'generic_box',
                                    finish: selectedEl.customModel?.finish ?? 'stainless',
                                    rotationY: 0,
                                    fit: 'contain',
                                  }
                                : undefined,
                          })
                        }
                        className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-0.5"
                      >
                        <X className="w-2.5 h-2.5" />
                        Clear Mesh
                      </button>
                    )}
                  </div>

                  {selectedEl.type === 'custom_appliance' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">3D Preset</label>
                        <select
                          value={selectedEl.customModel?.preset ?? 'generic_box'}
                          onChange={(e) =>
                            onUpdateElement(selectedEl.id, {
                              customModel: {
                                ...(selectedEl.customModel ?? { rotationY: 0, fit: 'contain' }),
                                preset: e.target.value as CustomAppliancePreset,
                              },
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-100"
                        >
                          <option value="espresso_machine">Espresso Machine</option>
                          <option value="stand_mixer">Stand Mixer</option>
                          <option value="toaster_oven">Toaster / Air-Fryer</option>
                          <option value="builtin_coffee">Built-In Coffee</option>
                          <option value="steam_oven">Steam / Speed Oven</option>
                          <option value="ice_maker">Ice Maker</option>
                          <option value="generic_box">Custom Box</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Finish</label>
                        <select
                          value={selectedEl.customModel?.finish ?? 'stainless'}
                          onChange={(e) =>
                            onUpdateElement(selectedEl.id, {
                              customModel: {
                                ...(selectedEl.customModel ?? { rotationY: 0, fit: 'contain' }),
                                finish: e.target.value as CustomApplianceFinish,
                              },
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-100"
                        >
                          <option value="stainless">Stainless</option>
                          <option value="matte_black">Matte Black</option>
                          <option value="white">White</option>
                          <option value="brass">Brass</option>
                          <option value="panel_ready">Panel-Ready</option>
                          <option value="custom">Custom</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <input
                    ref={modelFileRef}
                    type="file"
                    accept=".glb,.gltf,.obj"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setModelUploadErr(null);
                      setModelUploading(true);
                      try {
                        const uploaded = await apiUploadModelAsset(file);
                        const nextSpec: CustomModelSpec = {
                          ...(selectedEl.customModel ?? { rotationY: 0, fit: 'contain' }),
                          url: uploaded.url,
                          dataUrl: uploaded.dataUrl,
                          filename: uploaded.filename,
                          format: uploaded.format,
                        };
                        onUpdateElement(selectedEl.id, { customModel: nextSpec });
                      } catch (err) {
                        setModelUploadErr(
                          err instanceof Error ? err.message : 'Upload failed'
                        );
                      } finally {
                        setModelUploading(false);
                      }
                    }}
                  />

                  <button
                    type="button"
                    disabled={modelUploading}
                    onClick={() => modelFileRef.current?.click()}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 text-[11px] font-medium transition"
                  >
                    <Upload className="w-3 h-3" />
                    {modelUploading
                      ? 'Uploading 3D model...'
                      : selectedEl.customModel?.filename
                        ? `Replace: ${selectedEl.customModel.filename}`
                        : 'Upload .GLB / .GLTF / .OBJ'}
                  </button>

                  {modelUploadErr && (
                    <div className="text-[10px] text-rose-400">{modelUploadErr}</div>
                  )}

                  <div>
                    <label className="text-[10px] text-slate-400 block mb-0.5">
                      3D Model URL (.glb / .gltf / .obj)
                    </label>
                    <input
                      type="text"
                      value={selectedEl.customModel?.url ?? ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        if (!val && !selectedEl.customModel?.dataUrl && selectedEl.type !== 'custom_appliance') {
                          onUpdateElement(selectedEl.id, { customModel: undefined });
                        } else {
                          onUpdateElement(selectedEl.id, {
                            customModel: {
                              ...(selectedEl.customModel ?? { rotationY: 0, fit: 'contain' }),
                              url: val || undefined,
                              dataUrl: val ? undefined : selectedEl.customModel?.dataUrl,
                            },
                          });
                        }
                      }}
                      placeholder="https://... or /api/assets/..."
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono-arch text-slate-200 placeholder:text-slate-600"
                    />
                  </div>

                  {(selectedEl.customModel?.url || selectedEl.customModel?.dataUrl) && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateElement(selectedEl.id, {
                            customModel: {
                              ...(selectedEl.customModel ?? { rotationY: 0, fit: 'contain' }),
                              rotationY: ((selectedEl.customModel?.rotationY ?? 0) + 90) % 360,
                            },
                          })
                        }
                        className="bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono-arch text-slate-200 flex items-center justify-between"
                        title="Rotate custom 3D mesh orientation"
                      >
                        <span>Mesh {selectedEl.customModel?.rotationY ?? 0}°</span>
                        <RotateCw className="w-3 h-3 text-indigo-300" />
                      </button>
                      <select
                        value={selectedEl.customModel?.fit ?? 'contain'}
                        onChange={(e) =>
                          onUpdateElement(selectedEl.id, {
                            customModel: {
                              ...(selectedEl.customModel ?? { rotationY: 0, fit: 'contain' }),
                              fit: e.target.value as 'contain' | 'stretch',
                            },
                          })
                        }
                        className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-200"
                      >
                        <option value="contain">Fit: Contain</option>
                        <option value="stretch">Fit: Stretch</option>
                      </select>
                    </div>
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

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="text-[10px] font-mono-arch uppercase text-amber-400 tracking-wider">
                3D Surface Materials
              </div>
              {(() => {
                const resolved = resolveOptionMaterials(option);
                const updateSurface = (key: keyof OptionMaterials, patch: Partial<MaterialSpec>) => {
                  const cur = option.finishPalette.materials ?? {};
                  onUpdateOption({
                    finishPalette: {
                      ...option.finishPalette,
                      materials: {
                        ...cur,
                        [key]: { ...(cur[key] ?? {}), ...patch },
                      },
                    },
                  });
                };

                const rows: Array<{
                  key: keyof OptionMaterials;
                  label: string;
                  patterns: Array<{ value: SurfacePattern; label: string }>;
                }> = [
                  { key: 'baseCabinets', label: 'Base Cabinets', patterns: CABINET_PATTERNS },
                  { key: 'upperCabinets', label: 'Upper Cabinets', patterns: CABINET_PATTERNS },
                  { key: 'tallCabinets', label: 'Tall / Pantry', patterns: CABINET_PATTERNS },
                  { key: 'island', label: 'Island', patterns: CABINET_PATTERNS },
                  { key: 'shelves', label: 'Open Shelves', patterns: CABINET_PATTERNS },
                  { key: 'toeKicks', label: 'Toe Kicks', patterns: CABINET_PATTERNS },
                  { key: 'countertops', label: 'Countertops', patterns: STONE_PATTERNS },
                  { key: 'backsplash', label: 'Backsplash Tile', patterns: TILE_PATTERNS },
                  { key: 'floor', label: 'Flooring', patterns: FLOOR_PATTERNS },
                ];

                return (
                  <div className="space-y-1.5">
                    {rows.map((r) => {
                      const spec = resolved[r.key];
                      return (
                        <div key={r.key} className="grid grid-cols-[1fr_auto_108px] items-center gap-1.5">
                          <span className="text-[11px] text-slate-300 truncate">{r.label}</span>
                          <input
                            type="color"
                            title={`${r.label} color`}
                            value={toHexColor(spec.color)}
                            onChange={(e) => updateSurface(r.key, { color: e.target.value })}
                            className="w-6 h-6 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                          />
                          <select
                            value={spec.pattern}
                            onChange={(e) =>
                              updateSurface(r.key, {
                                pattern: e.target.value as SurfacePattern,
                              })
                            }
                            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10.5px] text-slate-200"
                          >
                            {r.patterns.map((p) => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded px-2 py-1">
                        <span className="text-[10.5px] text-slate-400">Wall Paint</span>
                        <input
                          type="color"
                          value={toHexColor(resolved.walls.color)}
                          onChange={(e) => updateSurface('walls', { color: e.target.value, pattern: 'solid' })}
                          className="w-5 h-5 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded px-2 py-1">
                        <span className="text-[10.5px] text-slate-400">Grout</span>
                        <input
                          type="color"
                          value={toHexColor(resolved.backsplash.secondaryColor)}
                          onChange={(e) =>
                            updateSurface('backsplash', { secondaryColor: e.target.value })
                          }
                          className="w-5 h-5 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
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
