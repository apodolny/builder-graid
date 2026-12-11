import React, { useEffect, useState } from 'react';
import {
  Armchair,
  Box,
  DoorOpen,
  Flame,
  LayoutGrid,
  Plus,
  Search,
  Shirt,
  Sparkles,
  Trees,
  Zap,
} from 'lucide-react';
import { ELEMENT_CATALOG, MEP_CATALOG, type CatalogItem, type MepCatalogItem } from '@shared/catalog';
import type { OpeningType, SpaceType, UnitSystem } from '@shared/schema';
import { formatShortDim } from '@shared/units';

interface LibrarySidebarProps {
  units: UnitSystem;
  spaceType?: SpaceType;
  onAddElement: (item: CatalogItem) => void;
  onOpenCustomAppliance?: () => void;
  onAddDiningSet?: (preset: 'rect_4' | 'rect_6' | 'round_4') => void;
  onAddMep: (item: MepCatalogItem) => void;
  onAddOpening: (type: OpeningType) => void;
  onAutoGenerateMep: () => void;
}

type PaletteTab = 'cabinets' | 'appliances' | 'closet' | 'exterior' | 'dining' | 'openings' | 'mep';

export const LibrarySidebar: React.FC<LibrarySidebarProps> = ({
  units,
  spaceType = 'kitchen',
  onAddElement,
  onOpenCustomAppliance,
  onAddDiningSet,
  onAddMep,
  onAddOpening,
  onAutoGenerateMep,
}) => {
  const [tab, setTab] = useState<PaletteTab>(
    spaceType === 'closet' ? 'closet' : spaceType === 'exterior' ? 'exterior' : 'cabinets'
  );
  const [query, setQuery] = useState('');

  useEffect(() => {
    setTab(spaceType === 'closet' ? 'closet' : spaceType === 'exterior' ? 'exterior' : 'cabinets');
  }, [spaceType]);

  const q = query.trim().toLowerCase();

  const cabinetItems = ELEMENT_CATALOG.filter(
    (c) =>
      (c.category === 'base_cabinet' ||
        c.category === 'upper_cabinet' ||
        c.category === 'tall_cabinet' ||
        c.category === 'corner_cabinet' ||
        c.category === 'island' ||
        c.category === 'countertop' ||
        c.category === 'shelf') &&
      (!q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.category.includes(q))
  );

  const applianceItems = ELEMENT_CATALOG.filter(
    (c) =>
      (c.category === 'appliance' || c.category === 'fixture') &&
      (!q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
  );

  const closetItems = ELEMENT_CATALOG.filter(
    (c) =>
      (c.category === 'closet' || c.type === 'closet_bench') &&
      (!q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q))
  );

  const exteriorItems = ELEMENT_CATALOG.filter(
    (c) =>
      (c.category === 'hardscape' ||
        c.category === 'structure' ||
        c.category === 'landscape' ||
        c.category === 'outdoor') &&
      (!q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q))
  );

  const diningItems = ELEMENT_CATALOG.filter(
    (c) =>
      (c.category === 'furniture' || (c.category === 'seating' && c.type !== 'closet_bench')) &&
      (!q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q))
  );

  const mepItems = MEP_CATALOG.filter(
    (m) =>
      !q ||
      m.label.toLowerCase().includes(q) ||
      m.category.includes(q) ||
      m.description.toLowerCase().includes(q)
  );

  const tabs: Array<{ id: PaletteTab; label: string; icon: React.ReactNode }> = [
    { id: 'cabinets', label: 'Cabs', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'appliances', label: 'Appl', icon: <Flame className="w-3.5 h-3.5" /> },
    { id: 'closet', label: 'Closet', icon: <Shirt className="w-3.5 h-3.5" /> },
    { id: 'exterior', label: 'Yard', icon: <Trees className="w-3.5 h-3.5" /> },
    { id: 'dining', label: 'Dining', icon: <Armchair className="w-3.5 h-3.5" /> },
    { id: 'openings', label: 'Open', icon: <DoorOpen className="w-3.5 h-3.5" /> },
    { id: 'mep', label: 'MEP', icon: <Zap className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside className="no-print w-64 shrink-0 bg-[#131820] border-r border-slate-800/90 flex flex-col overflow-hidden">
      <div className="p-2.5 border-b border-slate-800/80 space-y-2">
        <div className="grid grid-cols-4 gap-1 bg-slate-950/70 p-0.5 rounded-lg border border-slate-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-md text-[10px] font-medium transition ${
                tab === t.id
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.icon}
              <span className="mt-0.5">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter catalog..."
            className="w-full bg-slate-900 border border-slate-800 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {tab === 'cabinets' &&
          cabinetItems.map((item) => (
            <button
              key={item.key}
              onClick={() => onAddElement(item)}
              className="w-full text-left p-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800/90 hover:border-amber-500/40 transition group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-arch text-[11px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded">
                  {item.code}
                </span>
                <span className="font-mono-arch text-[10px] text-slate-400">
                  {formatShortDim(item.width, units)} × {formatShortDim(item.depth, units)}
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-200 flex items-center justify-between">
                <span className="truncate">{item.name}</span>
                <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 shrink-0" />
              </div>
              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                {item.description}
              </div>
            </button>
          ))}

        {tab === 'appliances' && (
          <>
            {onOpenCustomAppliance && (
              <button
                onClick={onOpenCustomAppliance}
                className="w-full mb-2 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 text-indigo-200 text-xs font-semibold transition"
              >
                <Box className="w-3.5 h-3.5" />
                Add Custom 3D Appliance
              </button>
            )}
            {applianceItems.map((item) => (
              <button
                key={item.key}
                onClick={() => onAddElement(item)}
                className="w-full text-left p-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800/90 hover:border-sky-500/40 transition group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-arch text-[11px] font-bold text-sky-300 bg-sky-500/10 px-1.5 py-0.5 rounded">
                    {item.code}
                  </span>
                  <span className="font-mono-arch text-[10px] text-slate-400">
                    {formatShortDim(item.width, units)} × {formatShortDim(item.depth, units)}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-200 flex items-center justify-between">
                  <span className="truncate">{item.name}</span>
                  <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-sky-400 shrink-0" />
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">
                  Est. ${item.defaultCost.toLocaleString()}
                </div>
              </button>
            ))}
          </>
        )}

        {tab === 'closet' &&
          closetItems.map((item) => (
            <button
              key={item.key}
              onClick={() => onAddElement(item)}
              className="w-full text-left p-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800/90 hover:border-amber-400/50 transition group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-arch text-[11px] font-bold text-amber-200 bg-amber-500/15 px-1.5 py-0.5 rounded">
                  {item.code}
                </span>
                <span className="font-mono-arch text-[10px] text-slate-400">
                  {formatShortDim(item.width, units)} × {formatShortDim(item.depth, units)}
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-200 flex items-center justify-between">
                <span className="truncate">{item.name}</span>
                <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-300 shrink-0" />
              </div>
              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                {item.description}
              </div>
            </button>
          ))}

        {tab === 'exterior' &&
          exteriorItems.map((item) => (
            <button
              key={item.key}
              onClick={() => onAddElement(item)}
              className="w-full text-left p-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800/90 hover:border-emerald-400/50 transition group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-arch text-[11px] font-bold text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">
                  {item.code}
                </span>
                <span className="font-mono-arch text-[10px] text-slate-400">
                  {formatShortDim(item.width, units)} × {formatShortDim(item.depth, units)}
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-200 flex items-center justify-between">
                <span className="truncate">{item.name}</span>
                <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-300 shrink-0" />
              </div>
              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                {item.description}
              </div>
            </button>
          ))}

        {tab === 'dining' && (
          <div className="space-y-2">
            {onAddDiningSet && !q && (
              <div className="space-y-1.5 pb-1.5 border-b border-slate-800/80">
                <div className="text-[10px] font-mono-arch uppercase text-slate-500 px-1">
                  Quick Dining Sets
                </div>
                {(
                  [
                    {
                      preset: 'rect_4' as const,
                      title: '60" Table + 4 Chairs',
                      desc: '60"×36" wood table with 4 dining chairs',
                    },
                    {
                      preset: 'rect_6' as const,
                      title: '78" Table + 6 Chairs',
                      desc: '78"×38" wood table with 6 dining chairs',
                    },
                    {
                      preset: 'round_4' as const,
                      title: '48" Round + 4 Chairs',
                      desc: '48" pedestal table with 4 radial chairs',
                    },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.preset}
                    onClick={() => onAddDiningSet(s.preset)}
                    className="w-full text-left p-2 rounded-lg bg-gradient-to-r from-emerald-500/15 to-amber-500/10 hover:from-emerald-500/25 hover:to-amber-500/20 border border-emerald-500/30 text-emerald-100 transition group"
                  >
                    <div className="text-xs font-semibold flex items-center justify-between">
                      <span>{s.title}</span>
                      <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{s.desc}</div>
                  </button>
                ))}
              </div>
            )}

            <div className="text-[10px] font-mono-arch uppercase text-slate-500 px-1">
              Individual Pieces
            </div>
            {diningItems.map((item) => (
              <button
                key={item.key}
                onClick={() => onAddElement(item)}
                className="w-full text-left p-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800/90 hover:border-emerald-500/40 transition group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-arch text-[11px] font-bold text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                    {item.code}
                  </span>
                  <span className="font-mono-arch text-[10px] text-slate-400">
                    {formatShortDim(item.width, units)} × {formatShortDim(item.depth, units)}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-200 flex items-center justify-between">
                  <span className="truncate">{item.name}</span>
                  <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 shrink-0" />
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">
                  {item.description}
                </div>
              </button>
            ))}
          </div>
        )}

        {tab === 'openings' && (
          <div className="space-y-2">
            <div className="text-[10px] font-mono-arch uppercase text-slate-500 px-1">
              Add To Room Shell
            </div>
            {(
              [
                {
                  type: 'window' as const,
                  title: 'Kitchen Window',
                  desc: '48" W × 44" H, sill +42" AFF',
                },
                {
                  type: 'door' as const,
                  title: 'Interior Door (Swing)',
                  desc: '32" W × 80" H, inward swing',
                },
                {
                  type: 'cased_opening' as const,
                  title: 'Cased Opening / Archway',
                  desc: '42" W × 84" H, open passage',
                },
              ] as const
            ).map((op) => (
              <button
                key={op.type}
                onClick={() => onAddOpening(op.type)}
                className="w-full text-left p-2.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 transition"
              >
                <div className="text-xs font-semibold text-slate-100 flex items-center justify-between">
                  <span>{op.title}</span>
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{op.desc}</div>
              </button>
            ))}
          </div>
        )}

        {tab === 'mep' && (
          <div className="space-y-2">
            <button
              onClick={onAutoGenerateMep}
              className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-amber-500/20 to-sky-500/20 hover:from-amber-500/30 hover:to-sky-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auto-Generate Code MEP</span>
            </button>

            {mepItems.map((m) => {
              const badge =
                m.category === 'electrical'
                  ? 'text-amber-300 bg-amber-500/10'
                  : m.category === 'lighting'
                    ? 'text-violet-300 bg-violet-500/10'
                    : m.category === 'plumbing'
                      ? 'text-sky-300 bg-sky-500/10'
                      : 'text-rose-300 bg-rose-500/10';
              return (
                <button
                  key={m.key}
                  onClick={() => onAddMep(m)}
                  className="w-full text-left p-2 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800/90 hover:border-slate-600 transition group"
                >
                  <div className="flex items-center justify-between">
                    <span className={`font-mono-arch text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${badge}`}>
                      {m.category}
                    </span>
                    <span className="font-mono-arch text-[10px] text-slate-400">
                      +{formatShortDim(m.defaultElevation, units)} AFF
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-200 flex items-center justify-between">
                    <span>{m.label}</span>
                    <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-white" />
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                    {m.description}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
