import React, { useRef, useState } from 'react';
import { Box, Check, Link2, RotateCw, Sparkles, Upload, X } from 'lucide-react';
import type {
  CustomApplianceFinish,
  CustomAppliancePreset,
  CustomModelSpec,
  KitchenElement,
  UnitSystem,
} from '@shared/schema';
import { formatShortDim, parseDimension } from '@shared/units';
import { apiUploadModelAsset } from '../api';

export interface CustomApplianceDraft {
  code: string;
  name: string;
  purpose?: string;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  unitCost: number;
  customModel: CustomModelSpec;
}

interface CustomApplianceModalProps {
  units: UnitSystem;
  onClose: () => void;
  onAdd: (draft: CustomApplianceDraft) => void;
}

const PRESET_OPTIONS: Array<{
  id: CustomAppliancePreset;
  label: string;
  defaultName: string;
  defaultCode: string;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  cost: number;
}> = [
  {
    id: 'espresso_machine',
    label: 'Espresso Machine',
    defaultName: 'Countertop Espresso Machine',
    defaultCode: 'ESPR',
    width: 13,
    depth: 16,
    height: 15,
    elevation: 36,
    cost: 1200,
  },
  {
    id: 'stand_mixer',
    label: 'Stand Mixer',
    defaultName: 'Countertop Stand Mixer',
    defaultCode: 'MIXR',
    width: 11,
    depth: 14,
    height: 14,
    elevation: 36,
    cost: 450,
  },
  {
    id: 'toaster_oven',
    label: 'Toaster / Air-Fryer',
    defaultName: 'Countertop Toaster / Air-Fryer Oven',
    defaultCode: 'TSTR',
    width: 20,
    depth: 16,
    height: 12,
    elevation: 36,
    cost: 350,
  },
  {
    id: 'builtin_coffee',
    label: 'Built-In Coffee',
    defaultName: '24" Built-In Coffee System',
    defaultCode: 'COF24',
    width: 24,
    depth: 22,
    height: 18,
    elevation: 48,
    cost: 3600,
  },
  {
    id: 'steam_oven',
    label: 'Steam / Speed Oven',
    defaultName: '24" Built-In Steam Oven',
    defaultCode: 'STM24',
    width: 24,
    depth: 22,
    height: 18,
    elevation: 48,
    cost: 3200,
  },
  {
    id: 'ice_maker',
    label: 'Under-Counter Ice',
    defaultName: '15" Under-Counter Ice Maker',
    defaultCode: 'ICE15',
    width: 15,
    depth: 24,
    height: 34.5,
    elevation: 0,
    cost: 2800,
  },
  {
    id: 'generic_box',
    label: 'Custom Appliance Box',
    defaultName: 'Custom 3D Appliance',
    defaultCode: 'CAPL',
    width: 18,
    depth: 18,
    height: 16,
    elevation: 36,
    cost: 600,
  },
];

const FINISH_OPTIONS: Array<{ id: CustomApplianceFinish; label: string; swatch: string }> = [
  { id: 'stainless', label: 'Stainless', swatch: '#cbd5e1' },
  { id: 'matte_black', label: 'Matte Black', swatch: '#22262c' },
  { id: 'white', label: 'White', swatch: '#f4f5f7' },
  { id: 'brass', label: 'Brass', swatch: '#c9a259' },
  { id: 'panel_ready', label: 'Panel-Ready', swatch: '#a68b6b' },
];

export const CustomApplianceModal: React.FC<CustomApplianceModalProps> = ({
  units,
  onClose,
  onAdd,
}) => {
  const [mode, setMode] = useState<'preset' | 'mesh'>('preset');
  const [preset, setPreset] = useState<CustomAppliancePreset>('espresso_machine');
  const [finish, setFinish] = useState<CustomApplianceFinish>('stainless');

  const [name, setName] = useState('Countertop Espresso Machine');
  const [code, setCode] = useState('ESPR');
  const [purpose, setPurpose] = useState('');
  const [widthStr, setWidthStr] = useState(formatShortDim(13, units));
  const [depthStr, setDepthStr] = useState(formatShortDim(16, units));
  const [heightStr, setHeightStr] = useState(formatShortDim(15, units));
  const [elevStr, setElevStr] = useState(formatShortDim(36, units));
  const [unitCost, setUnitCost] = useState(1200);

  // External 3D mesh state
  const [modelUrl, setModelUrl] = useState('');
  const [modelDataUrl, setModelDataUrl] = useState<string | undefined>(undefined);
  const [modelFilename, setModelFilename] = useState<string | undefined>(undefined);
  const [modelFormat, setModelFormat] = useState<'glb' | 'gltf' | 'obj' | undefined>(undefined);
  const [rotationY, setRotationY] = useState<number>(0);
  const [fit, setFit] = useState<'contain' | 'stretch'>('contain');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectPreset = (p: (typeof PRESET_OPTIONS)[number]) => {
    setPreset(p.id);
    setName(p.defaultName);
    setCode(p.defaultCode);
    setWidthStr(formatShortDim(p.width, units));
    setDepthStr(formatShortDim(p.depth, units));
    setHeightStr(formatShortDim(p.height, units));
    setElevStr(formatShortDim(p.elevation, units));
    setUnitCost(p.cost);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await apiUploadModelAsset(file);
      setModelUrl(uploaded.url);
      setModelDataUrl(uploaded.dataUrl);
      setModelFilename(uploaded.filename);
      setModelFormat(uploaded.format);
      // Auto-populate a clean appliance name if user hasn't customized it away from defaults
      const stem = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (stem && (name === 'Countertop Espresso Machine' || name === 'Custom 3D Appliance')) {
        setName(stem.slice(0, 48));
        const derivedCode = stem
          .replace(/[^a-zA-Z0-9]/g, '')
          .slice(0, 5)
          .toUpperCase();
        if (derivedCode) setCode(derivedCode);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload 3D file');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(2, parseDimension(widthStr, units) ?? 18);
    const d = Math.max(2, parseDimension(depthStr, units) ?? 18);
    const h = Math.max(2, parseDimension(heightStr, units) ?? 16);
    const elev = Math.max(0, parseDimension(elevStr, units) ?? 36);

    const trimmedUrl = modelUrl.trim();
    const hasMesh = mode === 'mesh' && (Boolean(trimmedUrl) || Boolean(modelDataUrl));

    const customModel: CustomModelSpec = {
      preset,
      finish,
      rotationY,
      fit,
      ...(hasMesh && trimmedUrl ? { url: trimmedUrl } : {}),
      ...(hasMesh && modelDataUrl ? { dataUrl: modelDataUrl } : {}),
      ...(hasMesh && modelFilename ? { filename: modelFilename } : {}),
      ...(hasMesh && modelFormat ? { format: modelFormat } : {}),
    };

    onAdd({
      code: (code.trim() || 'CAPL').toUpperCase().slice(0, 12),
      name: name.trim() || 'Custom 3D Appliance',
      purpose: purpose.trim() || undefined,
      width: w,
      depth: d,
      height: h,
      elevation: elev,
      unitCost: Math.max(0, Number(unitCost) || 0),
      customModel,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#131820] border border-slate-700 rounded-2xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300">
              <Box className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">Add Custom 3D Appliance</h2>
              <p className="text-[11px] text-slate-400">
                Upload a .glb / .gltf / .obj 3D mesh or pick a built-in 3D silhouette
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-950/80 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setMode('preset')}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition ${
              mode === 'preset'
                ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            3D Preset Shapes
          </button>
          <button
            type="button"
            onClick={() => setMode('mesh')}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition ${
              mode === 'mesh'
                ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Upload / Link .GLB / .OBJ
          </button>
        </div>

        {/* Mode 1: Built-in 3D Presets */}
        {mode === 'preset' && (
          <div className="space-y-3">
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1.5">
                3D Silhouette Preset
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PRESET_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPreset(p)}
                    className={`text-left px-2.5 py-1.5 rounded-lg border text-xs transition flex items-center justify-between ${
                      preset === p.id
                        ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-100'
                        : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="truncate font-medium">{p.label}</span>
                    <span className="font-mono-arch text-[10px] text-slate-400 ml-1 shrink-0">
                      {p.width}×{p.depth}×{p.height}&quot;
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1.5">
                Finish
              </label>
              <div className="flex flex-wrap gap-1.5">
                {FINISH_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFinish(f.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition ${
                      finish === f.id
                        ? 'bg-slate-800 border-amber-400/70 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/25"
                      style={{ backgroundColor: f.swatch }}
                    />
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Upload / Link External .glb / .gltf / .obj */}
        {mode === 'mesh' && (
          <div className="space-y-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,.gltf,.obj"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="w-full py-4 px-3 rounded-lg border border-dashed border-indigo-400/50 hover:border-indigo-400 bg-indigo-950/20 hover:bg-indigo-950/35 transition flex flex-col items-center justify-center gap-1 text-xs text-indigo-200"
            >
              <Upload className="w-5 h-5 text-indigo-300" />
              <span className="font-medium">
                {uploading
                  ? 'Uploading 3D model...'
                  : modelFilename
                    ? `Uploaded: ${modelFilename}`
                    : 'Choose a .GLB, .GLTF, or .OBJ file (up to 25 MB)'}
              </span>
              <span className="text-[10px] text-slate-400">
                Auto-scaled &amp; grounded to your exact W × D × H dimensions
              </span>
            </button>

            {uploadError && (
              <div className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-md px-2.5 py-1.5">
                {uploadError}
              </div>
            )}

            {modelFilename && !uploadError && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                <Check className="w-3.5 h-3.5" />
                <span>Ready: {modelFilename} ({modelFormat?.toUpperCase()})</span>
              </div>
            )}

            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 flex items-center gap-1 mb-1">
                <Link2 className="w-3 h-3" />
                Or Direct Model URL (.glb / .gltf / .obj)
              </label>
              <input
                type="text"
                value={modelUrl}
                onChange={(e) => {
                  setModelUrl(e.target.value);
                  setModelDataUrl(undefined);
                }}
                placeholder="https://... or /api/assets/my-espresso.glb"
                className="w-full bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-mono-arch text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-indigo-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Mesh Facing Rotation
                </label>
                <button
                  type="button"
                  onClick={() => setRotationY((prev) => (prev + 90) % 360)}
                  className="w-full bg-slate-950 hover:bg-slate-800 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-mono-arch text-slate-200 flex items-center justify-between"
                >
                  <span>{rotationY}°</span>
                  <RotateCw className="w-3.5 h-3.5 text-indigo-300" />
                </button>
              </div>
              <div>
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                  Fit to Bounds
                </label>
                <select
                  value={fit}
                  onChange={(e) => setFit(e.target.value as 'contain' | 'stretch')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="contain">Contain (Keep Proportions)</option>
                  <option value="stretch">Stretch to Exact W×D×H</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Identity & Dimensions */}
        <div className="space-y-3 text-xs border-t border-slate-800 pt-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Appliance Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. La Marzocco Linea Micra"
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Tag Code
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 font-mono-arch text-amber-300 uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Purpose / 3D Label (Optional)
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Morning Espresso Bar"
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Est. Cost ($)
              </label>
              <input
                type="number"
                min={0}
                step={50}
                value={unitCost}
                onChange={(e) => setUnitCost(Number(e.target.value) || 0)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 font-mono-arch text-slate-100"
              />
            </div>
          </div>

          {/* Quick Placement Elevation Buttons */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-mono-arch uppercase text-slate-400">
                Dimensions &amp; Placement Height
              </label>
              <div className="flex gap-1">
                {[
                  { label: 'Counter 36"', val: 36 },
                  { label: 'Floor 0"', val: 0 },
                  { label: 'Built-In 48"', val: 48 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => setElevStr(formatShortDim(q.val, units))}
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono-arch text-slate-300"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <span className="text-[10px] text-slate-500 block mb-0.5">Width</span>
                <input
                  type="text"
                  value={widthStr}
                  onChange={(e) => setWidthStr(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 font-mono-arch text-slate-100"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block mb-0.5">Depth</span>
                <input
                  type="text"
                  value={depthStr}
                  onChange={(e) => setDepthStr(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 font-mono-arch text-slate-100"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block mb-0.5">Height</span>
                <input
                  type="text"
                  value={heightStr}
                  onChange={(e) => setHeightStr(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 font-mono-arch text-slate-100"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block mb-0.5">Elev AFF</span>
                <input
                  type="text"
                  value={elevStr}
                  onChange={(e) => setElevStr(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 font-mono-arch text-slate-100"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={uploading}
            className="px-4 py-1.5 rounded-md bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-semibold text-xs"
          >
            Add to Kitchen
          </button>
        </div>
      </form>
    </div>
  );
};

export function createCustomApplianceElement(
  draft: CustomApplianceDraft,
  roomWidth: number,
  roomDepth: number,
  makeId: (prefix: string) => string
): KitchenElement {
  return {
    id: makeId('el'),
    code: draft.code,
    name: draft.name,
    purpose: draft.purpose,
    category: 'appliance',
    type: 'custom_appliance',
    x: Math.max(0, Math.round(roomWidth / 2 - draft.width / 2)),
    y: Math.max(0, Math.round(roomDepth / 2 - draft.depth / 2)),
    width: draft.width,
    depth: draft.depth,
    height: draft.height,
    elevation: draft.elevation,
    rotation: 0,
    doors: 0,
    drawers: 0,
    hingeSide: 'none',
    countertop: false,
    unitCost: draft.unitCost,
    customModel: draft.customModel,
  };
}
