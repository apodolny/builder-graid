import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildPhotorealPrompt,
  PHOTOREAL_PRESET_LABELS,
  type PhotorealStylePreset,
} from '@shared/photorealPrompt';
import type { DesignOption, Project } from '@shared/schema';
import {
  apiDeletePhotorealRender,
  apiGeneratePhotorealRender,
  apiGetPhotorealStatus,
  apiListPhotorealRenders,
  type SavedPhotorealRender,
} from '../api';

interface PhotorealModalProps {
  project: Project;
  option: DesignOption;
  lightingMood: 'daylight' | 'evening';
  initialCaptureDataUrl: string;
  onRecapture: () => string;
  onClose: () => void;
}

const SESSION_KEY_STORAGE = 'builder_graid_gemini_key';

export const PhotorealModal: React.FC<PhotorealModalProps> = ({
  project,
  option,
  lightingMood,
  initialCaptureDataUrl,
  onRecapture,
  onClose,
}) => {
  const [captureUrl, setCaptureUrl] = useState<string>(initialCaptureDataUrl);
  const [stylePreset, setStylePreset] = useState<PhotorealStylePreset>(
    lightingMood === 'evening' ? 'golden_hour' : 'architectural'
  );
  const [customNotes, setCustomNotes] = useState('');
  const [model, setModel] = useState('gemini-2.5-flash-image');
  const [serverConfigured, setServerConfigured] = useState<boolean>(false);
  const [apiKey, setApiKey] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(SESSION_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [showKeyInput, setShowKeyInput] = useState(false);

  const [renders, setRenders] = useState<SavedPhotorealRender[]>([]);
  const [activeRender, setActiveRender] = useState<SavedPhotorealRender | null>(null);
  const [splitPct, setSplitPct] = useState<number>(50);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const generatedPrompt = useMemo(
    () =>
      buildPhotorealPrompt({
        project,
        option,
        stylePreset,
        lightingMood,
        customNotes,
      }),
    [project, option, stylePreset, lightingMood, customNotes]
  );

  useEffect(() => {
    let alive = true;
    apiGetPhotorealStatus().then((st) => {
      if (!alive) return;
      setServerConfigured(st.configured);
      if (st.defaultModel) setModel(st.defaultModel);
      if (!st.configured) setShowKeyInput(true);
    });
    apiListPhotorealRenders(project.id, option.id).then((list) => {
      if (!alive) return;
      setRenders(list);
    });
    return () => {
      alive = false;
    };
  }, [project.id, option.id]);

  const handleSaveSessionKey = (val: string) => {
    setApiKey(val);
    try {
      if (val.trim()) window.sessionStorage.setItem(SESSION_KEY_STORAGE, val.trim());
      else window.sessionStorage.removeItem(SESSION_KEY_STORAGE);
    } catch {
      // ignore storage errors
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      const saved = await apiGeneratePhotorealRender(project.id, {
        optionId: option.id,
        imageBase64: captureUrl,
        stylePreset,
        lightingMood,
        customNotes,
        promptOverride: generatedPrompt,
        apiKey: apiKey.trim() || undefined,
        model,
      });
      setRenders((prev) => [saved, ...prev]);
      setActiveRender(saved);
      setSplitPct(50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate photoreal render');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (renderId: string) => {
    await apiDeletePhotorealRender(project.id, option.id, renderId);
    setRenders((prev) => prev.filter((r) => r.id !== renderId));
    if (activeRender?.id === renderId) setActiveRender(null);
  };

  const handleDownloadImage = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(generatedPrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] bg-[#131820] border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-slate-950">
              <Sparkles className="w-4 h-4 stroke-[2.3]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">Photoreal Render Studio</h2>
              <p className="text-[11px] text-slate-400">
                Turn your live 3D camera view into an architectural photograph while preserving exact layout &amp; materials
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1"
            aria-label="Close Photoreal Studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Body: Left Preview/Slider + Right Controls */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          {/* Left Stage: Live 3D Capture OR Interactive Before/After Slider */}
          <div className="lg:col-span-8 p-4 flex flex-col gap-3 bg-[#0d1117] border-b lg:border-b-0 lg:border-r border-slate-800">
            <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800 select-none">
              {activeRender ? (
                <>
                  {/* Full Photoreal After Image */}
                  <img
                    src={activeRender.renderUrl}
                    alt="Photoreal Render"
                    className="absolute inset-0 w-full h-full object-contain bg-slate-950"
                  />
                  {/* Clipped 3D Source Before Image */}
                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                  >
                    <img
                      src={activeRender.sourceUrl}
                      alt="3D CAD Capture"
                      className="w-full h-full object-contain bg-slate-950"
                    />
                  </div>
                  {/* Vertical Divider Line */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-lg pointer-events-none"
                    style={{ left: `${splitPct}%` }}
                  >
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-amber-500 text-slate-950 font-bold text-[10px] flex items-center justify-center shadow-xl border-2 border-white">
                      ↔
                    </div>
                  </div>
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono-arch uppercase text-slate-200">
                    3D Viewport
                  </span>
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-amber-500/90 text-[10px] font-mono-arch uppercase font-bold text-slate-950">
                    Photoreal
                  </span>
                  {/* Invisible Full-Overlay Range Input for smooth mouse & touch dragging */}
                  <input
                    type="range"
                    aria-label="Before and after comparison slider"
                    min={0}
                    max={100}
                    value={splitPct}
                    onChange={(e) => setSplitPct(Number(e.target.value))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                  />
                </>
              ) : (
                <>
                  <img
                    src={captureUrl}
                    alt="Current 3D Capture"
                    className="w-full h-full object-contain bg-slate-950"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono-arch uppercase text-slate-200">
                    Live 3D Capture
                  </span>
                </>
              )}

              {generating && (
                <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2.5 text-center p-4">
                  <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
                  <div className="text-xs font-semibold text-amber-200">
                    Rendering photoreal architectural photograph...
                  </div>
                  <div className="text-[11px] text-slate-400 max-w-xs">
                    Preserving exact cabinet dimensions, openings &amp; materials (~5–15 seconds)
                  </div>
                </div>
              )}
            </div>

            {/* Action Bar below Preview */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {activeRender ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveRender(null)}
                      className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                    >
                      Back to Live Capture
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadImage(
                          activeRender.renderUrl,
                          `${project.id}-${activeRender.id}.png`
                        )
                      }
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[11px] font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Photoreal PNG
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setCaptureUrl(onRecapture())}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Re-Capture View
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadImage(captureUrl, `${project.id}-3d-capture.png`)
                      }
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save 3D PNG
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleCopyPrompt}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
              >
                {copiedPrompt ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPrompt ? 'Prompt Copied!' : 'Copy Architectural Prompt'}</span>
              </button>
            </div>

            {/* Saved Option Render Gallery Strip */}
            {renders.length > 0 && (
              <div className="pt-2 border-t border-slate-800/90 space-y-1.5">
                <div className="text-[10px] font-mono-arch uppercase text-slate-400">
                  Saved Renders for {option.name} ({renders.length})
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {renders.map((r) => {
                    const isSel = activeRender?.id === r.id;
                    return (
                      <div
                        key={r.id}
                        className={`relative shrink-0 w-28 rounded-lg overflow-hidden border transition group ${
                          isSel
                            ? 'border-amber-400 ring-1 ring-amber-400'
                            : 'border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRender(r);
                            setSplitPct(50);
                          }}
                          className="block w-full aspect-video bg-slate-900"
                        >
                          <img
                            src={r.renderUrl}
                            alt={r.stylePreset}
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          title="Delete render"
                          className="absolute top-1 right-1 p-1 rounded bg-black/70 text-rose-300 opacity-0 group-hover:opacity-100 transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <div className="px-1.5 py-0.5 bg-slate-900 text-[9px] font-mono-arch text-slate-400 truncate">
                          {PHOTOREAL_PRESET_LABELS[r.stylePreset]?.label ?? r.stylePreset}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Controls Column */}
          <div className="lg:col-span-4 p-4 flex flex-col gap-3.5 text-xs">
            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1.5">
                Photography Style
              </label>
              <div className="space-y-1.5">
                {(Object.keys(PHOTOREAL_PRESET_LABELS) as PhotorealStylePreset[]).map((key) => {
                  const meta = PHOTOREAL_PRESET_LABELS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStylePreset(key)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition ${
                        stylePreset === key
                          ? 'bg-amber-500/15 border-amber-400/70 text-amber-100'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-semibold text-[11.5px]">{meta.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{meta.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono-arch uppercase text-slate-400 block mb-1">
                Extra Art Direction (Optional)
              </label>
              <textarea
                rows={2}
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="e.g. Warm California afternoon light, brass faucet sheen, olive branch in ceramic vase..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-2 border-t border-slate-800 pt-3">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-mono-arch uppercase text-slate-400 flex items-center gap-1">
                  <KeyRound className="w-3 h-3" />
                  Gemini Image Engine
                </label>
                <button
                  type="button"
                  onClick={() => setShowKeyInput((v) => !v)}
                  className="text-[10px] text-amber-300 hover:underline"
                >
                  {serverConfigured && !showKeyInput ? 'Server Key Active · Override' : 'API Key'}
                </button>
              </div>

              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-[11px] font-mono-arch text-slate-200"
              >
                <option value="gemini-2.5-flash-image">gemini-2.5-flash-image (Fast)</option>
                <option value="gemini-3-pro-image-preview">gemini-3-pro-image-preview (Highest Detail)</option>
                <option value="gemini-2.0-flash-exp-image-generation">gemini-2.0-flash-exp-image-generation</option>
              </select>

              {showKeyInput && (
                <div>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => handleSaveSessionKey(e.target.value)}
                    placeholder="Paste GEMINI_API_KEY (stored in session only)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 text-[11px] font-mono-arch text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Or set <code className="text-slate-400">GEMINI_API_KEY</code> in your shell before running Builder Graid. You can also copy the prompt + save 3D PNG for free.
                  </p>
                </div>
              )}
            </div>

            {error && (
              <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="mt-auto w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 font-bold text-xs shadow-xl flex items-center justify-center gap-2 transition"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Rendering...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Photoreal Render</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
