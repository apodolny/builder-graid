import { DEFAULT_COST_CATALOG, findCatalogItem, findMepCatalogItem } from './catalog.js';
import {
  getCountertopRect,
  getEffectiveWalls,
  getElementFootprint,
  isGroundSurfaceElement,
  isOverheadExteriorElement,
  pointDistance,
  rectGap,
  rectsOverlap,
  type Footprint,
  type Rect,
} from './geometry.js';
import type { CostRule, DesignOption, KitchenElement, Project, RoomShell } from './schema.js';
import { formatDimension, SQ_FT_PER_SQ_IN } from './units.js';

export type CheckSeverity = 'pass' | 'warn' | 'fail';

export interface ComplianceCheck {
  id: string;
  code: string; // e.g. 'NKBA-01', 'NKBA-04', 'NEC-210.52'
  title: string;
  category: 'work_triangle' | 'clearances' | 'landing_zones' | 'appliance' | 'mep';
  status: CheckSeverity;
  measured: string;
  required: string;
  message: string;
  elementIds: string[];
}

export interface WorkTriangleData {
  present: boolean;
  sink?: { x: number; y: number; elementId: string };
  cook?: { x: number; y: number; elementId: string };
  fridge?: { x: number; y: number; elementId: string };
  legSinkCookIn?: number;
  legCookFridgeIn?: number;
  legFridgeSinkIn?: number;
  perimeterIn?: number;
  islandObstructs: boolean;
}

export interface CostBreakdown {
  cabinets: number;
  appliances: number;
  fixturesAndSeating: number;
  countertops: number;
  backsplash: number;
  mep: number;
  structuralAndWalls: number;
  total: number;
  lineItems: Array<{ label: string; quantity: string; amount: number }>;
}

export interface OptionMetrics {
  countertopAreaSqIn: number;
  baseLinearIn: number;
  upperLinearIn: number;
  tallLinearIn: number;
  storageVolumeCuIn: number;
  seatingCount: number;
  applianceCount: number;
  cabinetCount: number;
  mepCount: number;
  minAisleIn: number | null;
  wallChangesCount: number;
  plumbingCount: number;
  nkbaScore: number; // 0..100
  passCount: number;
  warnCount: number;
  failCount: number;
  estimatedCost: CostBreakdown;
}

export interface OptionAnalysis {
  optionId: string;
  optionName: string;
  workTriangle: WorkTriangleData;
  checks: ComplianceCheck[];
  metrics: OptionMetrics;
  clearanceZones: Array<{
    id: string;
    label: string;
    rect: Rect;
    widthIn: number;
    status: CheckSeverity;
  }>;
}

function getFrontCenter(el: KitchenElement): { x: number; y: number } {
  const fp = getElementFootprint(el);
  return {
    x: fp.cx + fp.frontDir.dx * (Math.abs(fp.frontDir.dx) > 0 ? fp.w / 2 : 0),
    y: fp.cy + fp.frontDir.dy * (Math.abs(fp.frontDir.dy) > 0 ? fp.h / 2 : 0),
  };
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: Rect
): boolean {
  // Sample 20 points along segment (fast and exact enough for architectural scale)
  for (let i = 1; i < 20; i++) {
    const t = i / 20;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (x > r.x + 2 && x < r.x + r.w - 2 && y > r.y + 2 && y < r.y + r.h - 2) {
      return true;
    }
  }
  return false;
}

/**
 * Compute continuous countertop run lengths on the left and right sides of a given element
 * facing the same direction along the same wall plane.
 */
function measureLandingZones(
  target: KitchenElement,
  allElements: KitchenElement[]
): { leftIn: number; rightIn: number } {
  const tfp = getElementFootprint(target);
  const counterEls = allElements.filter(
    (e) =>
      e.id !== target.id &&
      e.countertop &&
      e.elevation <= 12 &&
      e.rotation === target.rotation
  );

  // Axis along front face: horizontal for rot 0/180, vertical for rot 90/270
  const horizontal = target.rotation === 0 || target.rotation === 180;
  const targetStart = horizontal ? tfp.x : tfp.y;
  const targetEnd = horizontal ? tfp.x + tfp.w : tfp.y + tfp.h;
  const targetLine = horizontal ? tfp.cy : tfp.cx;

  const aligned = counterEls
    .map((e) => {
      const fp = getElementFootprint(e);
      const line = horizontal ? fp.cy : fp.cx;
      return {
        start: horizontal ? fp.x : fp.y,
        end: horizontal ? fp.x + fp.w : fp.y + fp.h,
        lineDiff: Math.abs(line - targetLine),
      };
    })
    .filter((s) => s.lineDiff <= 14);

  // Merge touching segments on negative (left) side and positive (right) side
  let negEdge = targetStart;
  let changed = true;
  while (changed) {
    changed = false;
    for (const seg of aligned) {
      if (seg.end >= negEdge - 2 && seg.start < negEdge - 0.5) {
        negEdge = seg.start;
        changed = true;
      }
    }
  }

  let posEdge = targetEnd;
  changed = true;
  while (changed) {
    changed = false;
    for (const seg of aligned) {
      if (seg.start <= posEdge + 2 && seg.end > posEdge + 0.5) {
        posEdge = seg.end;
        changed = true;
      }
    }
  }

  return {
    leftIn: Math.max(0, targetStart - negEdge),
    rightIn: Math.max(0, posEdge - targetEnd),
  };
}

export function analyzeOption(project: Project, option: DesignOption): OptionAnalysis {
  const units = project.meta.units;
  const spaceType = project.meta.spaceType ?? 'kitchen';
  const room: RoomShell = project.room;
  const elements = option.elements;
  const checks: ComplianceCheck[] = [];
  const clearanceZones: OptionAnalysis['clearanceZones'] = [];

  // 1. Identify primary work triangle nodes (Kitchen only)
  const sinkEl =
    elements.find((e) => e.type === 'sink') ??
    elements.find((e) => e.type === 'sink_base');
  const cookEl =
    elements.find((e) => e.type === 'range') ??
    elements.find((e) => e.type === 'cooktop');
  const fridgeEl = elements.find((e) => e.type === 'refrigerator');
  const dwEl = elements.find((e) => e.type === 'dishwasher');
  const islands = elements.filter((e) => e.category === 'island' || e.type === 'closet_island');

  const workTriangle: WorkTriangleData = {
    present: spaceType === 'kitchen' && Boolean(sinkEl && cookEl && fridgeEl),
    islandObstructs: false,
  };

  if (spaceType === 'kitchen' && sinkEl && cookEl && fridgeEl) {
    const sPt = getFrontCenter(sinkEl);
    const cPt = getFrontCenter(cookEl);
    const fPt = getFrontCenter(fridgeEl);

    const legSC = pointDistance(sPt.x, sPt.y, cPt.x, cPt.y);
    const legCF = pointDistance(cPt.x, cPt.y, fPt.x, fPt.y);
    const legFS = pointDistance(fPt.x, fPt.y, sPt.x, sPt.y);
    const perimeter = legSC + legCF + legFS;

    let islandObstructs = false;
    for (const isl of islands) {
      const r = getElementFootprint(isl);
      if (
        segmentIntersectsRect(sPt.x, sPt.y, cPt.x, cPt.y, r) ||
        segmentIntersectsRect(cPt.x, cPt.y, fPt.x, fPt.y, r) ||
        segmentIntersectsRect(fPt.x, fPt.y, sPt.x, sPt.y, r)
      ) {
        islandObstructs = true;
      }
    }

    workTriangle.sink = { ...sPt, elementId: sinkEl.id };
    workTriangle.cook = { ...cPt, elementId: cookEl.id };
    workTriangle.fridge = { ...fPt, elementId: fridgeEl.id };
    workTriangle.legSinkCookIn = legSC;
    workTriangle.legCookFridgeIn = legCF;
    workTriangle.legFridgeSinkIn = legFS;
    workTriangle.perimeterIn = perimeter;
    workTriangle.islandObstructs = islandObstructs;

    const minLeg = Math.min(legSC, legCF, legFS);
    const maxLeg = Math.max(legSC, legCF, legFS);
    const legsOk = minLeg >= 48 && maxLeg <= 108;
    const perimOk = perimeter >= 156 && perimeter <= 312;

    checks.push({
      id: 'nkba-triangle-perimeter',
      code: 'NKBA-01',
      title: 'Work Triangle Perimeter',
      category: 'work_triangle',
      status: perimOk ? 'pass' : perimeter <= 336 && perimeter >= 144 ? 'warn' : 'fail',
      measured: formatDimension(perimeter, units),
      required: `${formatDimension(156, units)} – ${formatDimension(312, units)}`,
      message: perimOk
        ? 'Work triangle perimeter is within optimal NKBA ergonomics.'
        : 'Work triangle perimeter is outside the recommended 13\'–26\' range.',
      elementIds: [sinkEl.id, cookEl.id, fridgeEl.id],
    });

    checks.push({
      id: 'nkba-triangle-legs',
      code: 'NKBA-02',
      title: 'Work Triangle Leg Lengths',
      category: 'work_triangle',
      status: legsOk ? 'pass' : minLeg >= 36 && maxLeg <= 120 ? 'warn' : 'fail',
      measured: `${formatDimension(minLeg, units)} min / ${formatDimension(maxLeg, units)} max`,
      required: `${formatDimension(48, units)} – ${formatDimension(108, units)} each`,
      message: legsOk
        ? 'All three work triangle legs are well-proportioned.'
        : 'One or more legs between sink, cooktop, and fridge is too short or too long.',
      elementIds: [sinkEl.id, cookEl.id, fridgeEl.id],
    });

    checks.push({
      id: 'nkba-triangle-obstruction',
      code: 'NKBA-03',
      title: 'Unobstructed Work Triangle',
      category: 'work_triangle',
      status: islandObstructs ? 'warn' : 'pass',
      measured: islandObstructs ? 'Island intersects leg' : 'Clear',
      required: 'No cabinetry cutting > 12" into triangle',
      message: islandObstructs
        ? 'An island intersects a work-triangle path; verify prep flow around the island.'
        : 'No island or cabinet blocks the work triangle.',
      elementIds: [sinkEl.id, cookEl.id, fridgeEl.id, ...islands.map((i) => i.id)],
    });
  } else if (spaceType === 'kitchen') {
    checks.push({
      id: 'nkba-triangle-missing',
      code: 'NKBA-01',
      title: 'Work Triangle Completeness',
      category: 'work_triangle',
      status: 'warn',
      measured: 'Incomplete',
      required: 'Sink, Cooktop/Range, and Refrigerator',
      message: 'Add sink, cooking appliance, and refrigerator to evaluate work triangle.',
      elementIds: [],
    });
  }

  // 2. Work Aisle Clearances (between facing base/tall/appliance/island/closet runs)
  const floorEls = elements.filter(
    (e) =>
      e.elevation < 30 &&
      e.category !== 'fixture' &&
      e.category !== 'seating' &&
      e.category !== 'furniture' &&
      e.category !== 'upper_cabinet' &&
      e.type !== 'full_mirror' &&
      !isGroundSurfaceElement(e) &&
      !isOverheadExteriorElement(e)
  );

  let minAisleIn: number | null = null;
  const checkedPairs = new Set<string>();

  for (let i = 0; i < floorEls.length; i++) {
    for (let j = i + 1; j < floorEls.length; j++) {
      const a = floorEls[i];
      const b = floorEls[j];
      const pairKey = `${a.id}:${b.id}`;
      if (checkedPairs.has(pairKey)) continue;
      checkedPairs.add(pairKey);

      const fpA = getElementFootprint(a);
      const fpB = getElementFootprint(b);
      const rA = getCountertopRect(a) ?? fpA;
      const rB = getCountertopRect(b) ?? fpB;

      // Check opposing runs (either island vs perimeter, or opposing walls)
      const isIslandPair = a.category === 'island' || b.category === 'island';
      const oppositeFacing = Math.abs(a.rotation - b.rotation) === 180;
      if (!isIslandPair && !oppositeFacing) continue;

      // Check overlapping projection on one axis and gap on the other
      const overlapX = Math.min(rA.x + rA.w, rB.x + rB.w) - Math.max(rA.x, rB.x);
      const overlapY = Math.min(rA.y + rA.h, rB.y + rB.h) - Math.max(rA.y, rB.y);

      if (overlapX > 12 && overlapY <= 0) {
        const gap = Math.max(rB.y - (rA.y + rA.h), rA.y - (rB.y + rB.h));
        if (gap >= 12 && gap <= 84) {
          const xStart = Math.max(rA.x, rB.x);
          const yStart = rA.y < rB.y ? rA.y + rA.h : rB.y + rB.h;
          const aisleRect: Rect = { x: xStart, y: yStart, w: overlapX, h: gap };
          const occupied = floorEls.some(
            (other) =>
              other.id !== a.id &&
              other.id !== b.id &&
              rectsOverlap(getCountertopRect(other) ?? getElementFootprint(other), aisleRect, 2)
          );
          if (occupied) continue;
          if (minAisleIn === null || gap < minAisleIn) minAisleIn = gap;
          const status: CheckSeverity = gap >= 42 ? 'pass' : gap >= 36 ? 'warn' : 'fail';
          clearanceZones.push({
            id: `aisle-${a.id}-${b.id}`,
            label: formatDimension(gap, units),
            rect: aisleRect,
            widthIn: gap,
            status,
          });
        }
      } else if (overlapY > 12 && overlapX <= 0) {
        const gap = Math.max(rB.x - (rA.x + rA.w), rA.x - (rB.x + rB.w));
        if (gap >= 12 && gap <= 84) {
          const yStart = Math.max(rA.y, rB.y);
          const xStart = rA.x < rB.x ? rA.x + rA.w : rB.x + rB.w;
          const aisleRect: Rect = { x: xStart, y: yStart, w: gap, h: overlapY };
          const occupied = floorEls.some(
            (other) =>
              other.id !== a.id &&
              other.id !== b.id &&
              rectsOverlap(getCountertopRect(other) ?? getElementFootprint(other), aisleRect, 2)
          );
          if (occupied) continue;
          if (minAisleIn === null || gap < minAisleIn) minAisleIn = gap;
          const status: CheckSeverity = gap >= 42 ? 'pass' : gap >= 36 ? 'warn' : 'fail';
          clearanceZones.push({
            id: `aisle-${a.id}-${b.id}`,
            label: formatDimension(gap, units),
            rect: aisleRect,
            widthIn: gap,
            status,
          });
        }
      }
    }
  }

  // Deduplicate overlapping clearance zones to keep visual overlay crisp (keep smallest gap per region)
  const dedupedZones: OptionAnalysis['clearanceZones'] = [];
  for (const z of clearanceZones.sort((a, b) => a.widthIn - b.widthIn)) {
    const overlapsExisting = dedupedZones.some((e) => rectsOverlap(e.rect, z.rect, 4));
    if (!overlapsExisting) dedupedZones.push(z);
  }

  if (spaceType === 'kitchen' && minAisleIn !== null) {
    const aisleStatus: CheckSeverity =
      minAisleIn >= 42 ? 'pass' : minAisleIn >= 36 ? 'warn' : 'fail';
    checks.push({
      id: 'nkba-work-aisle',
      code: 'NKBA-04',
      title: 'Minimum Work Aisle Clearance',
      category: 'clearances',
      status: aisleStatus,
      measured: formatDimension(minAisleIn, units),
      required: `≥ ${formatDimension(42, units)} (1-cook) / ${formatDimension(48, units)} (2-cook)`,
      message:
        aisleStatus === 'pass'
          ? 'Work aisle meets or exceeds the 42" NKBA single-cook standard.'
          : aisleStatus === 'warn'
            ? 'Aisle is between 36" and 42" — acceptable for tight walkways, below ideal 42" work aisle.'
            : 'Work aisle is narrower than 36" minimum walkway clearance.',
      elementIds: [],
    });
  } else if (spaceType === 'closet') {
    if (minAisleIn !== null) {
      const ok = minAisleIn >= 36;
      const warn = minAisleIn >= 30;
      checks.push({
        id: 'closet-walkway-width',
        code: 'CLOSET-01',
        title: 'Dressing Walkway Clearance',
        category: 'clearances',
        status: ok ? 'pass' : warn ? 'warn' : 'fail',
        measured: formatDimension(minAisleIn, units),
        required: `≥ ${formatDimension(36, units)} (${formatDimension(42, units)} ideal)`,
        message: ok
          ? 'Walk-in dressing aisle provides comfortable standing & drawer clearance.'
          : warn
            ? 'Walkway is snug (30"–35"); 36"+ is ideal for pulling out drawers.'
            : 'Walkway is too narrow (< 30") for comfortable dressing access.',
        elementIds: [],
      });
    }

    const hangingLinearIn = elements.reduce((acc, el) => {
      if (el.type === 'closet_double_hang') return acc + el.width * 2;
      if (el.type === 'closet_single_hang') return acc + el.width;
      return acc;
    }, 0);
    const hangingFt = hangingLinearIn / 12;
    checks.push({
      id: 'closet-hanging-capacity',
      code: 'CLOSET-02',
      title: 'Hanging Rod Capacity',
      category: 'clearances',
      status: hangingFt >= 6 ? 'pass' : hangingFt > 0 ? 'warn' : 'fail',
      measured: `${hangingFt.toFixed(1)} linear ft`,
      required: '≥ 6.0 linear ft (double + long hang)',
      message:
        hangingFt >= 6
          ? `Provides ${hangingFt.toFixed(1)} ft of hanging rod length across double-hang and long-hang zones.`
          : 'Add double-hang or long-hang wardrobe towers for hanging garments.',
      elementIds: elements
        .filter((e) => e.type === 'closet_double_hang' || e.type === 'closet_single_hang')
        .map((e) => e.id),
    });

    const hasFoldedOrShoes = elements.some(
      (e) =>
        e.type === 'closet_drawer_tower' ||
        e.type === 'closet_shelves' ||
        e.type === 'closet_shoe_tower' ||
        e.type === 'closet_island' ||
        e.drawers > 0
    );
    checks.push({
      id: 'closet-storage-balance',
      code: 'CLOSET-03',
      title: 'Folded, Drawer & Shoe Storage',
      category: 'clearances',
      status: hasFoldedOrShoes ? 'pass' : 'warn',
      measured: hasFoldedOrShoes ? 'Balanced' : 'Hanging only',
      required: 'Drawers / shelves / shoe tower',
      message: hasFoldedOrShoes
        ? 'Closet balances hanging rods with dedicated drawer, shelf, or shoe organization.'
        : 'Consider adding a drawer tower, sweater shelves, or angled shoe rack.',
      elementIds: [],
    });
  } else if (spaceType === 'exterior') {
    const lotAreaSqIn = Math.max(1, room.width * room.depth);
    const hardscapeSqIn = elements
      .filter(
        (e) =>
          e.type === 'patio_paver' ||
          e.type === 'wood_deck' ||
          e.type === 'walkway_path' ||
          e.type === 'swimming_pool' ||
          e.type === 'hot_tub' ||
          e.type === 'outdoor_kitchen'
      )
      .reduce((sum, e) => sum + e.width * e.depth, 0);
    const hardscapePct = Math.min(100, Math.round((hardscapeSqIn / lotAreaSqIn) * 100));
    checks.push({
      id: 'site-hardscape-coverage',
      code: 'SITE-01',
      title: 'Hardscape & Impervious Coverage',
      category: 'clearances',
      status: hardscapePct <= 55 ? 'pass' : hardscapePct <= 70 ? 'warn' : 'fail',
      measured: `${hardscapePct}% of yard`,
      required: '≤ 55% ideal (permeable lawn/beds balance)',
      message:
        hardscapePct <= 55
          ? 'Healthy balance of patio/hardscape and permeable lawn or garden space.'
          : hardscapePct <= 70
            ? 'Hardscape coverage is high; consider permeable gravel or additional planting beds.'
            : 'Excessive impervious coverage (> 70%); add greenery or permeable surfaces for drainage.',
      elementIds: [],
    });

    const plantCount = elements.filter((e) => e.category === 'landscape').length;
    const hasShade = elements.some((e) => e.type === 'pergola' || e.type === 'tree_canopy');
    checks.push({
      id: 'site-shade-greenery',
      code: 'SITE-02',
      title: 'Shade & Landscape Planting Balance',
      category: 'clearances',
      status: plantCount >= 2 && hasShade ? 'pass' : plantCount >= 1 || hasShade ? 'warn' : 'fail',
      measured: `${plantCount} planting(s) · ${hasShade ? 'Shade present' : 'No shade'}`,
      required: '≥ 2 plantings + pergola or shade tree',
      message:
        plantCount >= 2 && hasShade
          ? 'Yard pairs architectural shade (pergola/trees) with layered plantings.'
          : 'Add a shade tree, pergola, raised beds, or privacy hedges to soften the hardscape.',
      elementIds: [],
    });

    const firePits = elements.filter((e) => e.type === 'fire_pit');
    const pergolas = elements.filter((e) => e.type === 'pergola');
    if (firePits.length > 0) {
      const underPergola = firePits.some((fp) => {
        const fRect = getElementFootprint(fp);
        return pergolas.some((pg) => rectsOverlap(fRect, getElementFootprint(pg), -6));
      });
      checks.push({
        id: 'site-fire-safety',
        code: 'SITE-03',
        title: 'Fire Pit Overhead & Fence Clearance',
        category: 'appliance',
        status: underPergola ? 'fail' : 'pass',
        measured: underPergola ? 'Under pergola' : 'Open sky',
        required: 'Unobstructed sky above fire pit',
        message: underPergola
          ? 'Fire pit overlaps an overhead pergola — relocate to open sky for fire safety.'
          : 'Fire pit is positioned cleanly under open sky.',
        elementIds: firePits.map((f) => f.id),
      });
    }
  }

  // 3. Appliance Landing Zones (Kitchen only)
  if (spaceType === 'kitchen' && sinkEl) {
    const baseSink =
      elements.find(
        (e) =>
          e.type === 'sink_base' &&
          rectsOverlap(getElementFootprint(e), getElementFootprint(sinkEl), 0)
      ) ?? sinkEl;
    const lz = measureLandingZones(baseSink, elements);
    const maxSide = Math.max(lz.leftIn, lz.rightIn);
    const minSide = Math.min(lz.leftIn, lz.rightIn);
    const ok = maxSide >= 24 && minSide >= 18;
    const warn = maxSide >= 18 && minSide >= 12;
    checks.push({
      id: 'nkba-sink-landing',
      code: 'NKBA-05',
      title: 'Sink Landing Area',
      category: 'landing_zones',
      status: ok ? 'pass' : warn ? 'warn' : 'fail',
      measured: `${formatDimension(maxSide, units)} / ${formatDimension(minSide, units)}`,
      required: `${formatDimension(24, units)} one side, ${formatDimension(18, units)} other`,
      message: ok
        ? 'Ample landing counter on both sides of the sink.'
        : 'Provide at least 24" on one side and 18" on the other side of the sink.',
      elementIds: [sinkEl.id],
    });
  }

  if (spaceType === 'kitchen' && cookEl) {
    const lz = measureLandingZones(cookEl, elements);
    const maxSide = Math.max(lz.leftIn, lz.rightIn);
    const minSide = Math.min(lz.leftIn, lz.rightIn);
    const ok = maxSide >= 15 && minSide >= 12;
    const warn = maxSide >= 12 && minSide >= 9;
    checks.push({
      id: 'nkba-cook-landing',
      code: 'NKBA-06',
      title: 'Cooking Surface Landing Area',
      category: 'landing_zones',
      status: ok ? 'pass' : warn ? 'warn' : 'fail',
      measured: `${formatDimension(maxSide, units)} / ${formatDimension(minSide, units)}`,
      required: `${formatDimension(15, units)} one side, ${formatDimension(12, units)} other`,
      message: ok
        ? 'Cooking surface has safe pot/pan landing space on both sides.'
        : 'Add at least 15" landing counter on one side and 12" on the other side of the range/cooktop.',
      elementIds: [cookEl.id],
    });
  }

  if (spaceType === 'kitchen' && fridgeEl) {
    const lz = measureLandingZones(fridgeEl, elements);
    const bestAdjacent = Math.max(lz.leftIn, lz.rightIn);
    // Or an island within 48" across from fridge counts under NKBA!
    const fFp = getElementFootprint(fridgeEl);
    const hasIslandOpposite = islands.some((isl) => rectGap(fFp, getElementFootprint(isl)) <= 48);
    const ok = bestAdjacent >= 15 || hasIslandOpposite;
    checks.push({
      id: 'nkba-fridge-landing',
      code: 'NKBA-07',
      title: 'Refrigerator Landing Area',
      category: 'landing_zones',
      status: ok ? 'pass' : bestAdjacent >= 12 ? 'warn' : 'fail',
      measured: hasIslandOpposite
        ? 'Island within 48"'
        : formatDimension(bestAdjacent, units),
      required: `≥ ${formatDimension(15, units)} adjacent or island ≤ ${formatDimension(48, units)}`,
      message: ok
        ? 'Refrigerator has a convenient landing counter nearby.'
        : 'Provide at least 15" of counter adjacent to or across from the refrigerator.',
      elementIds: [fridgeEl.id],
    });
  }

  // 4. Dishwasher Proximity to Sink (Kitchen only)
  if (spaceType === 'kitchen' && dwEl && sinkEl) {
    const dist = rectGap(getElementFootprint(dwEl), getElementFootprint(sinkEl));
    const ok = dist <= 36;
    checks.push({
      id: 'nkba-dw-proximity',
      code: 'NKBA-08',
      title: 'Dishwasher Proximity to Sink',
      category: 'appliance',
      status: ok ? 'pass' : dist <= 48 ? 'warn' : 'fail',
      measured: formatDimension(dist, units),
      required: `≤ ${formatDimension(36, units)} from sink`,
      message: ok
        ? 'Dishwasher is positioned right next to the primary sink.'
        : 'Move dishwasher closer to the sink (≤ 36") for plumbing and loading ergonomics.',
      elementIds: [dwEl.id, sinkEl.id],
    });
  }

  // 5. Overlap / Collision Detection between base-level cabinets/appliances (checking 3D vertical overlap too)
  const collisions: string[] = [];
  for (let i = 0; i < floorEls.length; i++) {
    for (let j = i + 1; j < floorEls.length; j++) {
      const a = floorEls[i];
      const b = floorEls[j];
      // Skip non-overlapping vertical stacks (e.g. drawer below microwave, plinth below wall oven, fascia panel above cooktop drawers)
      const verticalOverlap =
        a.elevation < b.elevation + b.height - 0.25 &&
        b.elevation < a.elevation + a.height - 0.25;
      if (!verticalOverlap) continue;
      if (a.type === 'filler_panel' || b.type === 'filler_panel') continue;
      const fpA = getElementFootprint(a);
      const fpB = getElementFootprint(b);
      if (rectsOverlap(fpA, fpB, 0.75)) {
        collisions.push(`${a.code} ↔ ${b.code}`);
      }
    }
  }
  checks.push({
    id: 'geom-collisions',
    code: 'CAD-01',
    title: 'Cabinet & Appliance Interference',
    category: 'clearances',
    status: collisions.length === 0 ? 'pass' : 'fail',
    measured: collisions.length === 0 ? '0 overlaps' : `${collisions.length} overlap(s)`,
    required: '0 overlaps',
    message:
      collisions.length === 0
        ? 'All base cabinets, tall units, and appliances fit cleanly without overlaps.'
        : `Overlapping elements detected: ${collisions.slice(0, 4).join(', ')}`,
    elementIds: [],
  });

  // 6. Island Seating Overhang Check (if counter bar stools exist)
  const stools = elements.filter((e) => e.type === 'bar_stool');
  const totalSeats = elements.reduce((acc, e) => {
    if (e.type === 'bar_stool' || e.type === 'dining_chair') return acc + 1;
    if (e.type === 'dining_bench') return acc + Math.max(2, Math.floor(e.width / 24));
    return acc;
  }, 0);
  if (stools.length > 0 && islands.length > 0) {
    const maxOverhang = Math.max(
      ...islands.map((i) => Math.max(i.overhang?.back ?? 0, i.overhang?.front ?? 0))
    );
    const ok = maxOverhang >= 15;
    const warn = maxOverhang >= 12;
    checks.push({
      id: 'nkba-seating-knee',
      code: 'NKBA-09',
      title: 'Counter Seating Knee Space',
      category: 'clearances',
      status: ok ? 'pass' : warn ? 'warn' : 'fail',
      measured: formatDimension(maxOverhang, units),
      required: `≥ ${formatDimension(15, units)} (36" counter height)`,
      message: ok
        ? 'Seating overhang meets NKBA 15" knee clearance.'
        : warn
          ? '12" overhang works for casual seating; 15" is recommended for full knee comfort.'
          : 'Insufficient knee overhang for bar stools.',
      elementIds: islands.map((i) => i.id),
    });
  }

  // 7. NEC 210.52 Countertop GFCI Check (Kitchen only)
  if (spaceType === 'kitchen') {
    const gfciCount = option.mep.filter((m) => m.type === 'gfci_outlet').length;
    const counterLinearFt =
      elements
        .filter((e) => e.countertop && e.category !== 'upper_cabinet')
        .reduce((acc, e) => acc + e.width, 0) / 12;
    const recommendedGfci = Math.max(2, Math.ceil(counterLinearFt / 4));
    checks.push({
      id: 'nec-gfci-outlets',
      code: 'NEC-210.52',
      title: 'Countertop GFCI Receptacle Coverage',
      category: 'mep',
      status:
        gfciCount >= recommendedGfci
          ? 'pass'
          : gfciCount >= Math.max(1, recommendedGfci - 1)
            ? 'warn'
            : 'fail',
      measured: `${gfciCount} GFCI outlet(s)`,
      required: `≥ ${recommendedGfci} (no point > 24" from outlet)`,
      message:
        gfciCount >= recommendedGfci
          ? 'Countertop GFCI count satisfies NEC 210.52 small-appliance circuit coverage.'
          : 'Add more countertop GFCI outlets (or run Auto-Generate MEP) to satisfy NEC spacing.',
      elementIds: [],
    });
  }

  // 8. Compute Metrics & Rough Cost Estimate
  let countertopAreaSqIn = 0;
  let baseLinearIn = 0;
  let upperLinearIn = 0;
  let tallLinearIn = 0;
  let storageVolumeCuIn = 0;
  let cabinetCount = 0;
  let applianceCount = 0;

  let cabinetsCost = 0;
  let appliancesCost = 0;
  let fixturesCost = 0;

  for (const el of elements) {
    const catItem = findCatalogItem(el.code) ?? findCatalogItem(el.type);
    const unitCost = el.unitCost ?? catItem?.defaultCost ?? 600;

    if (el.countertop) {
      const cr = getCountertopRect(el);
      if (cr) countertopAreaSqIn += cr.w * cr.h;
    }

    if (
      el.category === 'base_cabinet' ||
      el.category === 'corner_cabinet' ||
      el.category === 'island'
    ) {
      baseLinearIn += el.width;
      storageVolumeCuIn += el.width * el.depth * (el.height - 5.5) * 0.82;
      cabinetCount++;
      cabinetsCost += unitCost;
    } else if (el.category === 'upper_cabinet') {
      upperLinearIn += el.width;
      storageVolumeCuIn += el.width * el.depth * el.height * 0.85;
      cabinetCount++;
      cabinetsCost += unitCost;
    } else if (el.category === 'tall_cabinet' || el.category === 'closet') {
      tallLinearIn += el.width;
      storageVolumeCuIn += el.width * el.depth * Math.max(12, el.height - 4) * 0.84;
      cabinetCount++;
      cabinetsCost += unitCost;
    } else if (el.category === 'hardscape' || el.category === 'structure') {
      cabinetCount++;
      cabinetsCost += unitCost;
    } else if (el.category === 'appliance' || el.category === 'outdoor') {
      applianceCount++;
      appliancesCost += unitCost;
    } else if (
      el.category === 'fixture' ||
      el.category === 'seating' ||
      el.category === 'furniture' ||
      el.category === 'landscape'
    ) {
      fixturesCost += unitCost;
    }
  }

  const catalog: Record<string, CostRule> = {
    ...DEFAULT_COST_CATALOG,
    ...(project.costCatalog ?? {}),
  };

  const countertopSqFt = countertopAreaSqIn * SQ_FT_PER_SQ_IN;
  const countertopCost =
    spaceType === 'exterior'
      ? 0
      : Math.round(countertopSqFt * (catalog.countertop_sqft?.unitCost ?? 115));

  // Backsplash area: perimeter base runs (excluding islands) × 18" height (Kitchen only)
  const perimeterBaseIn =
    spaceType === 'kitchen'
      ? elements
          .filter((e) => e.countertop && e.category !== 'island')
          .reduce((sum, e) => sum + e.width, 0)
      : 0;
  const backsplashSqFt = (perimeterBaseIn * 18) * SQ_FT_PER_SQ_IN;
  const backsplashCost = Math.round(backsplashSqFt * (catalog.backsplash_sqft?.unitCost ?? 34));

  let mepCost = 0;
  for (const m of option.mep) {
    const mc = findMepCatalogItem(m.type);
    mepCost += mc?.defaultCost ?? 250;
  }

  const { demolishedWallIds, addedWallIds } = getEffectiveWalls(room, option);
  const structuralCost =
    demolishedWallIds.size * (catalog.wall_demo?.unitCost ?? 2200) +
    addedWallIds.size * (catalog.wall_add?.unitCost ?? 1800);

  const totalCost =
    cabinetsCost +
    appliancesCost +
    fixturesCost +
    countertopCost +
    backsplashCost +
    mepCost +
    structuralCost;

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const nkbaScore =
    checks.length > 0
      ? Math.round(((passCount + warnCount * 0.55) / checks.length) * 100)
      : 100;

  return {
    optionId: option.id,
    optionName: option.name,
    workTriangle,
    checks,
    clearanceZones: dedupedZones,
    metrics: {
      countertopAreaSqIn,
      baseLinearIn,
      upperLinearIn,
      tallLinearIn,
      storageVolumeCuIn,
      seatingCount: totalSeats,
      applianceCount,
      cabinetCount,
      mepCount: option.mep.length,
      minAisleIn,
      wallChangesCount: demolishedWallIds.size + addedWallIds.size,
      plumbingCount: option.mep.filter((m) => m.category === 'plumbing' || m.category === 'gas').length,
      nkbaScore,
      passCount,
      warnCount,
      failCount,
      estimatedCost: {
        cabinets: Math.round(cabinetsCost),
        appliances: Math.round(appliancesCost),
        fixturesAndSeating: Math.round(fixturesCost),
        countertops: countertopCost,
        backsplash: backsplashCost,
        mep: Math.round(mepCost),
        structuralAndWalls: Math.round(structuralCost),
        total: Math.round(totalCost),
        lineItems: [
          { label: 'Cabinetry (Base, Upper, Tall, Island)', quantity: `${cabinetCount} units`, amount: Math.round(cabinetsCost) },
          { label: 'Appliances Package', quantity: `${applianceCount} units`, amount: Math.round(appliancesCost) },
          { label: 'Plumbing Fixtures & Seating', quantity: `${elements.filter((e) => e.category === 'fixture' || e.category === 'seating').length} items`, amount: Math.round(fixturesCost) },
          { label: catalog.countertop_sqft?.label ?? 'Countertops', quantity: `${countertopSqFt.toFixed(1)} sq ft`, amount: countertopCost },
          { label: catalog.backsplash_sqft?.label ?? 'Backsplash Tile', quantity: `${backsplashSqFt.toFixed(1)} sq ft`, amount: backsplashCost },
          { label: 'MEP Rough-In & Lighting', quantity: `${option.mep.length} points`, amount: Math.round(mepCost) },
          { label: 'Wall Demo / Framing Modifications', quantity: `${demolishedWallIds.size + addedWallIds.size} wall(s)`, amount: Math.round(structuralCost) },
        ],
      },
    },
  };
}
