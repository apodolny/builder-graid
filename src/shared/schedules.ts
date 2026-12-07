import { findCatalogItem, findMepCatalogItem } from './catalog.js';
import { getEffectiveOpenings, getEffectiveWalls } from './geometry.js';
import type { DesignOption, Project } from './schema.js';
import { formatShortDim } from './units.js';

export interface CabinetScheduleRow {
  tag: string;
  id: string;
  name: string;
  purpose: string;
  category: string;
  width: string;
  depth: string;
  height: string;
  elevation: string;
  configuration: string;
  wall: string;
  cost: number;
  notes: string;
}

export interface ApplianceScheduleRow {
  tag: string;
  id: string;
  name: string;
  type: string;
  dimensions: string;
  utilityReq: string;
  wall: string;
  cost: number;
  notes: string;
}

export interface OpeningScheduleRow {
  tag: string;
  id: string;
  type: string;
  wall: string;
  width: string;
  height: string;
  sillHeight: string;
  swing: string;
}

export interface MepScheduleRow {
  tag: string;
  id: string;
  category: string;
  type: string;
  label: string;
  mountingHeight: string;
  spec: string;
  circuit: string;
  cost: number;
}

export interface ProjectSchedules {
  cabinets: CabinetScheduleRow[];
  appliances: ApplianceScheduleRow[];
  openings: OpeningScheduleRow[];
  mep: MepScheduleRow[];
}

function getUtilityRequirement(type: string): string {
  switch (type) {
    case 'refrigerator':
      return '120V/20A Ded. + 1/4" Water Line';
    case 'range':
      return '240V/50A or 3/4" Gas + 120V Igniter';
    case 'cooktop':
      return '240V/40-50A Dedicated Circuit';
    case 'wall_oven':
      return '240V/40A Dedicated Circuit';
    case 'dishwasher':
      return '120V/20A Ded. + Hot Water + 2" Drain';
    case 'range_hood':
      return '120V/15A + 6"-8" Exterior Duct';
    case 'microwave_drawer':
      return '120V/20A Dedicated Circuit';
    case 'wine_cooler':
      return '120V/15A Dedicated Receptacle';
    case 'sink':
      return '1/2" H/C Supply + 2" Sanitary Drain';
    case 'custom_appliance':
      return '120V/15-20A or per manufacturer spec';
    default:
      return 'Standard';
  }
}

export function generateSchedules(project: Project, option: DesignOption): ProjectSchedules {
  const units = project.meta.units;
  const { walls } = getEffectiveWalls(project.room, option);
  const wallLabels = new Map(walls.map((w) => [w.id, w.label]));

  const cabinets: CabinetScheduleRow[] = [];
  const appliances: ApplianceScheduleRow[] = [];

  let apIndex = 1;
  for (const el of option.elements) {
    const catItem = findCatalogItem(el.code) ?? findCatalogItem(el.type);
    const cost = el.unitCost ?? catItem?.defaultCost ?? 0;
    const wallName = el.wallId ? wallLabels.get(el.wallId) ?? el.wallId : el.category === 'island' ? 'Center Island' : 'Freestanding';

    if (
      el.category === 'base_cabinet' ||
      el.category === 'upper_cabinet' ||
      el.category === 'tall_cabinet' ||
      el.category === 'corner_cabinet' ||
      el.category === 'island'
    ) {
      const cfgParts: string[] = [];
      if (el.doors > 0) cfgParts.push(`${el.doors}D`);
      if (el.drawers > 0) cfgParts.push(`${el.drawers}Drw`);
      if (el.hingeSide !== 'none') cfgParts.push(`Hinge:${el.hingeSide}`);

      cabinets.push({
        tag: el.code,
        id: el.id,
        name: el.name,
        purpose: el.purpose ?? '',
        category: el.category.replace('_', ' '),
        width: formatShortDim(el.width, units),
        depth: formatShortDim(el.depth, units),
        height: formatShortDim(el.height, units),
        elevation: `${formatShortDim(el.elevation, units)} AFF`,
        configuration: cfgParts.join(' / ') || 'Open',
        wall: wallName,
        cost,
        notes: el.notes ?? '',
      });
    } else if (el.category === 'appliance' || el.category === 'fixture') {
      appliances.push({
        tag: el.category === 'fixture' ? `PL-${apIndex++}` : `AP-${apIndex++}`,
        id: el.id,
        name: el.name,
        type: el.type.replace('_', ' '),
        dimensions: `${formatShortDim(el.width, units)} W × ${formatShortDim(el.depth, units)} D × ${formatShortDim(el.height, units)} H`,
        utilityReq: getUtilityRequirement(el.type),
        wall: wallName,
        cost,
        notes: el.notes ?? '',
      });
    }
  }

  const effectiveOpenings = getEffectiveOpenings(project.room, option);
  const openings: OpeningScheduleRow[] = effectiveOpenings.map((o, idx) => ({
    tag: o.type === 'window' ? `W-${idx + 1}` : `D-${idx + 1}`,
    id: o.id,
    type: o.type.replace('_', ' '),
    wall: wallLabels.get(o.wallId) ?? o.wallId,
    width: formatShortDim(o.width, units),
    height: formatShortDim(o.height, units),
    sillHeight: `${formatShortDim(o.sillHeight, units)} AFF`,
    swing: o.swingDirection,
  }));

  const mep: MepScheduleRow[] = option.mep.map((m, idx) => {
    const mc = findMepCatalogItem(m.type);
    const specParts: string[] = [];
    if (m.voltage) specParts.push(`${m.voltage}V`);
    if (m.amperage) specParts.push(`${m.amperage}A`);
    if (m.switchGroup) specParts.push(`Grp ${m.switchGroup}`);
    return {
      tag: `${m.category.slice(0, 1).toUpperCase()}-${idx + 1}`,
      id: m.id,
      category: m.category,
      type: m.type.replace(/_/g, ' '),
      label: m.label,
      mountingHeight: `${formatShortDim(m.elevation, units)} AFF`,
      spec: specParts.join(' / ') || 'Standard',
      circuit: m.circuit ?? '—',
      cost: mc?.defaultCost ?? 250,
    };
  });

  return { cabinets, appliances, openings, mep };
}
