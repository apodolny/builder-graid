import { DEFAULT_COST_CATALOG, findCatalogItem } from './catalog.js';
import { getElementFootprint } from './geometry.js';
import type {
  DesignOption,
  KitchenElement,
  MaterialSpec,
  MepItem,
  Opening,
  Project,
  RoomShell,
  Rotation,
  Wall,
} from './schema.js';

let idCounter = 1;
export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}

export function createStandardWalls(width: number, depth: number, ceilingHeight = 96): Wall[] {
  return [
    {
      id: 'wall-north',
      label: 'North Wall',
      side: 'north',
      x1: 0,
      y1: 0,
      x2: width,
      y2: 0,
      thickness: 6,
      height: ceilingHeight,
      structural: true,
      exterior: true,
    },
    {
      id: 'wall-east',
      label: 'East Wall',
      side: 'east',
      x1: width,
      y1: 0,
      x2: width,
      y2: depth,
      thickness: 4.5,
      height: ceilingHeight,
      structural: false,
      exterior: false,
    },
    {
      id: 'wall-south',
      label: 'South Wall',
      side: 'south',
      x1: width,
      y1: depth,
      x2: 0,
      y2: depth,
      thickness: 4.5,
      height: ceilingHeight,
      structural: true,
      exterior: false,
    },
    {
      id: 'wall-west',
      label: 'West Wall',
      side: 'west',
      x1: 0,
      y1: depth,
      x2: 0,
      y2: 0,
      thickness: 6,
      height: ceilingHeight,
      structural: true,
      exterior: true,
    },
  ];
}

function fromCatalog(
  key: string,
  overrides: Partial<KitchenElement> & { x: number; y: number }
): KitchenElement {
  const item = findCatalogItem(key);
  if (!item) {
    throw new Error(`Unknown catalog key: ${key}`);
  }
  return {
    id: overrides.id ?? makeId('el'),
    code: overrides.code ?? item.code,
    name: overrides.name ?? item.name,
    category: overrides.category ?? item.category,
    type: overrides.type ?? item.type,
    x: overrides.x,
    y: overrides.y,
    width: overrides.width ?? item.width,
    depth: overrides.depth ?? item.depth,
    height: overrides.height ?? item.height,
    elevation: overrides.elevation ?? item.elevation,
    rotation: (overrides.rotation ?? 0) as Rotation,
    wallId: overrides.wallId,
    doors: overrides.doors ?? item.doors,
    drawers: overrides.drawers ?? item.drawers,
    hingeSide: overrides.hingeSide ?? item.hingeSide,
    doorStyle: overrides.doorStyle ?? item.doorStyle,
    panelReady: overrides.panelReady ?? item.panelReady,
    interiorLight: overrides.interiorLight ?? item.interiorLight,
    drawerHeights: overrides.drawerHeights ?? item.drawerHeights,
    doorWidths: overrides.doorWidths ?? item.doorWidths,
    countertop: overrides.countertop ?? item.countertop,
    overhang: overrides.overhang ?? item.overhang,
    backFace: overrides.backFace ?? item.backFace,
    finish: overrides.finish,
    notes: overrides.notes,
    unitCost: overrides.unitCost ?? item.defaultCost,
  };
}

/**
 * Automatically generate realistic, NEC/NKBA-aligned Electrical, Lighting (RCP),
 * Plumbing, Gas, and Ventilation rough-ins from the placed cabinets & appliances.
 */
export function autoGenerateMep(room: RoomShell, option: DesignOption): MepItem[] {
  const mep: MepItem[] = [];
  let circuitNum = 1;

  const sink =
    option.elements.find((e) => e.type === 'sink') ??
    option.elements.find((e) => e.type === 'sink_base');
  const range =
    option.elements.find((e) => e.type === 'range') ??
    option.elements.find((e) => e.type === 'cooktop');
  const fridge = option.elements.find((e) => e.type === 'refrigerator');
  const dw = option.elements.find((e) => e.type === 'dishwasher');
  const mwd = option.elements.find((e) => e.type === 'microwave_drawer');
  const ovenTall = option.elements.find((e) => e.type === 'oven_tall');
  const islands = option.elements.filter((e) => e.category === 'island');

  // Helper to get wall-back point for an element
  const backPoint = (el: KitchenElement) => {
    const fp = getElementFootprint(el);
    if (el.rotation === 0) return { x: fp.cx, y: Math.max(2, fp.y + 2) };
    if (el.rotation === 90) return { x: Math.min(room.width - 2, fp.x + fp.w - 2), y: fp.cy };
    if (el.rotation === 180) return { x: fp.cx, y: Math.min(room.depth - 2, fp.y + fp.h - 2) };
    return { x: Math.max(2, fp.x + 2), y: fp.cy };
  };

  // Plumbing & dedicated circuits
  if (sink) {
    const pt = backPoint(sink);
    mep.push({
      id: makeId('mep'),
      category: 'plumbing',
      type: 'water_supply',
      label: 'H/C Water + DW',
      x: pt.x - 4,
      y: pt.y,
      elevation: 20,
      wallId: sink.wallId,
      notes: '1/2" hot/cold copper/PEX stubs with quarter-turn stops',
    });
    mep.push({
      id: makeId('mep'),
      category: 'plumbing',
      type: 'drain_stack',
      label: '2" Drain/Vent',
      x: pt.x + 4,
      y: pt.y,
      elevation: 18,
      wallId: sink.wallId,
      notes: '2" sanitary tee w/ disposal & DW tailpiece',
    });
  }

  if (dw) {
    const pt = backPoint(dw);
    mep.push({
      id: makeId('mep'),
      category: 'electrical',
      type: 'dedicated_circuit',
      label: 'DW 20A',
      x: pt.x,
      y: pt.y,
      elevation: 18,
      wallId: dw.wallId,
      voltage: 120,
      amperage: 20,
      circuit: `K-${circuitNum++}`,
      notes: 'Dedicated GFCI/AFCI dishwasher circuit in adjacent sink base',
    });
  }

  if (fridge) {
    const pt = backPoint(fridge);
    mep.push({
      id: makeId('mep'),
      category: 'electrical',
      type: 'dedicated_circuit',
      label: 'REF 20A',
      x: pt.x,
      y: pt.y,
      elevation: 36,
      wallId: fridge.wallId,
      voltage: 120,
      amperage: 20,
      circuit: `K-${circuitNum++}`,
      notes: 'Dedicated refrigerator receptacle',
    });
    mep.push({
      id: makeId('mep'),
      category: 'plumbing',
      type: 'ice_maker',
      label: 'Ice Box',
      x: pt.x + (fridge.rotation === 0 || fridge.rotation === 180 ? 6 : 0),
      y: pt.y + (fridge.rotation === 90 || fridge.rotation === 270 ? 6 : 0),
      elevation: 24,
      wallId: fridge.wallId,
      notes: 'Recessed ice maker box w/ hammer arrestor',
    });
  }

  if (range) {
    const pt = backPoint(range);
    mep.push({
      id: makeId('mep'),
      category: 'electrical',
      type: 'outlet_240v',
      label: '240V 50A',
      x: pt.x,
      y: pt.y,
      elevation: 12,
      wallId: range.wallId,
      voltage: 240,
      amperage: 50,
      circuit: `K-${circuitNum++}`,
      notes: 'NEMA 14-50 range/cooktop receptacle',
    });
    if (range.type === 'range') {
      mep.push({
        id: makeId('mep'),
        category: 'gas',
        type: 'gas_stub',
        label: '3/4" Gas',
        x: pt.x + (range.rotation === 0 || range.rotation === 180 ? 8 : 0),
        y: pt.y + (range.rotation === 90 || range.rotation === 270 ? 8 : 0),
        elevation: 12,
        wallId: range.wallId,
        notes: '3/4" gas shutoff stub in lower rear recess',
      });
    }
    mep.push({
      id: makeId('mep'),
      category: 'ventilation',
      type: 'exhaust_duct',
      label: '6" Duct',
      x: pt.x,
      y: pt.y,
      elevation: 86,
      wallId: range.wallId,
      notes: 'Rigid 6"-8" duct vented to exterior',
    });
  }

  if (ovenTall) {
    const pt = backPoint(ovenTall);
    mep.push({
      id: makeId('mep'),
      category: 'electrical',
      type: 'outlet_240v',
      label: 'OVN 40A',
      x: pt.x,
      y: pt.y,
      elevation: 24,
      wallId: ovenTall.wallId,
      voltage: 240,
      amperage: 40,
      circuit: `K-${circuitNum++}`,
      notes: 'Double wall oven junction box',
    });
  }

  if (mwd) {
    const fp = getElementFootprint(mwd);
    mep.push({
      id: makeId('mep'),
      category: 'electrical',
      type: 'dedicated_circuit',
      label: 'MW 20A',
      x: fp.cx,
      y: fp.cy,
      elevation: 18,
      wallId: mwd.wallId,
      voltage: 120,
      amperage: 20,
      circuit: `K-${circuitNum++}`,
      notes: 'Dedicated microwave drawer receptacle',
    });
  }

  // Countertop GFCI outlets along perimeter countertop cabinets (every ~36"-42")
  const perimeterCounters = option.elements.filter(
    (e) =>
      e.countertop &&
      e.category !== 'island' &&
      e.type !== 'sink_base' &&
      e.type !== 'dishwasher'
  );
  const gfciPlaced: Array<{ x: number; y: number }> = [];
  for (const cab of perimeterCounters) {
    const pt = backPoint(cab);
    const tooClose = gfciPlaced.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 34);
    if (!tooClose) {
      gfciPlaced.push(pt);
      mep.push({
        id: makeId('mep'),
        category: 'electrical',
        type: 'gfci_outlet',
        label: 'GFCI 20A',
        x: pt.x,
        y: pt.y,
        elevation: 44,
        wallId: cab.wallId,
        voltage: 120,
        amperage: 20,
        circuit: `SA-${(gfciPlaced.length % 2) + 1}`,
        notes: 'NEC 210.52 countertop small-appliance GFCI',
      });
    }
  }

  // Island GFCI receptacle(s) + Pendant lights
  for (const isl of islands) {
    const fp = getElementFootprint(isl);
    mep.push({
      id: makeId('mep'),
      category: 'electrical',
      type: 'gfci_outlet',
      label: 'ISL GFCI',
      x: fp.x + 12,
      y: fp.cy,
      elevation: 30,
      voltage: 120,
      amperage: 20,
      circuit: 'SA-2',
      notes: 'Pop-up / end-panel island GFCI outlet',
    });

    const pendantCount = isl.width >= 72 ? 3 : 2;
    for (let i = 0; i < pendantCount; i++) {
      const frac = (i + 1) / (pendantCount + 1);
      const horizontal = isl.rotation === 0 || isl.rotation === 180;
      mep.push({
        id: makeId('mep'),
        category: 'lighting',
        type: 'pendant_light',
        label: `P${i + 1}`,
        x: horizontal ? fp.x + fp.w * frac : fp.cx,
        y: horizontal ? fp.cy : fp.y + fp.h * frac,
        elevation: 68,
        voltage: 120,
        amperage: 15,
        circuit: 'LT-1',
        switchGroup: 'B',
        notes: 'Suspended island pendant (32" above countertop)',
      });
    }
  }

  // Under-cabinet LED task lights under upper cabinets
  const uppers = option.elements.filter((e) => e.category === 'upper_cabinet' && e.elevation <= 60);
  for (const up of uppers) {
    const fp = getElementFootprint(up);
    mep.push({
      id: makeId('mep'),
      category: 'lighting',
      type: 'under_cabinet_light',
      label: 'UC LED',
      x: fp.cx,
      y: fp.cy,
      elevation: up.elevation,
      wallId: up.wallId,
      voltage: 24,
      circuit: 'LT-1',
      switchGroup: 'C',
      notes: '3000K dimmable under-cabinet LED bar',
    });
  }

  // Ceiling recessed LED downlight grid (4" cans positioned along work perimeter ~30" from walls)
  const cols = room.width >= 156 ? 3 : 2;
  const rows = room.depth >= 132 ? 2 : 2;
  let canIdx = 1;
  for (let r = 0; r < rows; r++) {
    const y = r === 0 ? 32 : room.depth - 32;
    for (let c = 0; c < cols; c++) {
      const x = 32 + ((room.width - 64) * c) / Math.max(1, cols - 1);
      mep.push({
        id: makeId('mep'),
        category: 'lighting',
        type: 'recessed_light',
        label: `R${canIdx++}`,
        x: Math.round(x),
        y: Math.round(y),
        elevation: room.ceilingHeight,
        voltage: 120,
        amperage: 15,
        circuit: 'LT-1',
        switchGroup: 'A',
        notes: '4" LED gimble downlight, 3000K CRI 90+',
      });
    }
  }

  // Main 3-gang dimmer switch bank near south/east entrance
  mep.push({
    id: makeId('mep'),
    category: 'electrical',
    type: 'switch',
    label: 'SW A/B/C',
    x: room.width - 8,
    y: room.depth - 14,
    elevation: 48,
    wallId: 'wall-east',
    voltage: 120,
    amperage: 15,
    circuit: 'LT-1',
    switchGroup: 'A/B/C',
    notes: '3-gang Lutron dimmer bank (Recessed / Pendants / Under-Cab)',
  });

  return mep;
}

export type LayoutStyle = 'l_shape_island' | 'u_shape_peninsula' | 'galley_pantry' | 'single_wall_island';

export function generateKitchenOption(
  room: RoomShell,
  style: LayoutStyle,
  name?: string
): DesignOption {
  const now = new Date().toISOString();
  const elements: KitchenElement[] = [];

  const W = room.width;
  const D = room.depth;

  if (style === 'l_shape_island') {
    // North Wall (y=0, rot=0): Corner Lazy Susan -> B24 -> SB36+Sink -> DW24 -> DB30 -> B30
    // Fits nicely in 180" (36 + 24 + 36 + 24 + 30 + 30 = 180)
    const startX = 0;
    elements.push(
      fromCatalog('lazy_susan_36', { x: startX, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('drawer_base_24', { x: startX + 36, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('sink_base_36', { x: startX + 60, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('sink_33', { x: startX + 61.5, y: 1, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('dishwasher_24', { x: startX + 96, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('drawer_base_30', { x: startX + 120, y: 0, rotation: 0, wallId: 'wall-north' }),
      ...(W >= 180
        ? [fromCatalog('base_30', { x: startX + 150, y: 0, rotation: 0, wallId: 'wall-north' })]
        : []),
      // North uppers flanking the window (window at offset 54..114)
      fromCatalog('upper_36x36', { x: 12, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_30x36', { x: 120, y: 0, rotation: 0, wallId: 'wall-north' }),
      ...(W >= 180
        ? [fromCatalog('upper_30x36', { x: 150, y: 0, rotation: 0, wallId: 'wall-north' })]
        : [])
    );

    // West Wall (x=0, rot=270): After 36" Lazy Susan -> B18 -> Range 30 -> DB24 -> Fridge 36 (+ Bridge)
    // Total along Y: 36 + 18 + 30 + 24 + 36 = 144" (fits 156" room leaving 12" clearance to South wall)
    elements.push(
      fromCatalog('base_18', { x: 0, y: 36, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('range_30', { x: 0, y: 54, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('hood_30', { x: 0, y: 54, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('drawer_base_24', { x: 0, y: 84, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('fridge_36', { x: 0, y: 108, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('upper_24x36', { x: 0, y: 84, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('upper_bridge_36x18', { x: 0, y: 108, rotation: 270, wallId: 'wall-west' })
    );

    // Center Island: 84" x 39" placed for 44" North aisle & 46" West aisle
    const islW = Math.min(84, Math.max(60, W - 96));
    const islX = Math.max(68, Math.round((W - islW) / 2) + 12);
    const islY = 68; // 24" north base + 1.5" overhang + 42.5" aisle = 68"
    elements.push(
      fromCatalog(islW >= 84 ? 'island_84x39' : 'island_72x36', {
        x: islX,
        y: islY,
        width: islW,
        rotation: 180, // Front work drawers face North (towards sink), 15" seating overhang faces South!
      }),
      fromCatalog('bar_stool', { x: islX + 8, y: islY + 42, rotation: 180 }),
      fromCatalog('bar_stool', { x: islX + Math.round(islW / 2) - 9, y: islY + 42, rotation: 180 }),
      fromCatalog('bar_stool', { x: islX + islW - 26, y: islY + 42, rotation: 180 })
    );
  } else if (style === 'u_shape_peninsula') {
    // North Wall (y=0, rot=0): LS36 -> B24 -> SB36+Sink -> DW24 -> B24 -> LS36 (total 180")
    elements.push(
      fromCatalog('lazy_susan_36', { x: 0, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('base_24', { x: 36, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('sink_base_36', { x: 60, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('sink_33', { x: 61.5, y: 1, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('dishwasher_24', { x: 96, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('base_24', { x: 120, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('lazy_susan_36', { x: Math.max(144, W - 36), y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_36x36', { x: 12, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_36x36', { x: 120, y: 0, rotation: 0, wallId: 'wall-north' })
    );

    // West Wall (x=0, rot=270): B18 -> Range 30 -> DB30 -> Fridge 36
    elements.push(
      fromCatalog('base_18', { x: 0, y: 36, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('range_30', { x: 0, y: 54, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('hood_30', { x: 0, y: 54, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('drawer_base_30', { x: 0, y: 84, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('fridge_36', { x: 0, y: 114, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('upper_30x36', { x: 0, y: 84, rotation: 270, wallId: 'wall-west' }),
      fromCatalog('upper_bridge_36x18', { x: 0, y: 114, rotation: 270, wallId: 'wall-west' })
    );

    // East Wall (x=W-24, rot=90): DB30 -> Wine Cooler 24 -> Tall Pantry 24 (Coffee/Beverage Wall)
    elements.push(
      fromCatalog('drawer_base_30', { x: W - 24, y: 36, rotation: 90, wallId: 'wall-east' }),
      fromCatalog('wine_cooler_24', { x: W - 24, y: 66, rotation: 90, wallId: 'wall-east' }),
      fromCatalog('upper_30x36', { x: W - 12, y: 36, rotation: 90, wallId: 'wall-east' }),
      fromCatalog('upper_24x36', { x: W - 12, y: 66, rotation: 90, wallId: 'wall-east' })
    );

    // Peninsula extending West from East Wall at y=90 (rot=180 -> work face North, stools South)
    const penW = 72;
    const penX = W - 24 - penW;
    elements.push(
      fromCatalog('peninsula_72x36', {
        x: penX,
        y: 90,
        width: penW,
        rotation: 180,
        overhang: { front: 1.5, back: 15, left: 1.5, right: 0 },
      }),
      fromCatalog('bar_stool', { x: penX + 6, y: 130, rotation: 180 }),
      fromCatalog('bar_stool', { x: penX + 28, y: 130, rotation: 180 }),
      fromCatalog('bar_stool', { x: penX + 50, y: 130, rotation: 180 })
    );
  } else if (style === 'galley_pantry') {
    // North Wall (y=0, rot=0): Sink & Prep Run (DB30 -> B30 -> SB36+Sink -> DW24 -> DB36 -> B24 = 180")
    elements.push(
      fromCatalog('drawer_base_30', { x: 0, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('base_30', { x: 30, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('sink_base_36', { x: 60, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('sink_33', { x: 61.5, y: 1, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('dishwasher_24', { x: 96, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('drawer_base_36', { x: 120, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('base_24', { x: 156, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_30x36', { x: 0, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_24x36', { x: 30, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_36x36', { x: 120, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_24x36', { x: 156, y: 0, rotation: 0, wallId: 'wall-north' })
    );

    // Parallel Galley Cook & Tall Wall on South side (y=D-24, rot=180):
    // Tall Pantry 30 -> Fridge 36 (+ Bridge) -> DB24 -> 36" Pro Range (+ 36" Hood) -> DB24 -> Oven Tall 30 = 180"
    const southY = Math.max(84, D - 24);
    elements.push(
      fromCatalog('pantry_30x90', { x: 0, y: southY, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('fridge_36', { x: 30, y: southY - 4, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('upper_bridge_36x18', { x: 30, y: southY, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('drawer_base_24', { x: 66, y: southY, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('range_36', { x: 90, y: southY - 3, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('hood_36', { x: 90, y: southY + 2, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('drawer_base_24', { x: 126, y: southY, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('oven_tall_30x90', { x: 150, y: southY, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('upper_24x36', { x: 66, y: southY + 12, rotation: 180, wallId: 'wall-south' }),
      fromCatalog('upper_24x36', { x: 126, y: southY + 12, rotation: 180, wallId: 'wall-south' })
    );
  } else {
    // Single Wall + Island
    elements.push(
      fromCatalog('pantry_24x90', { x: 0, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('fridge_36', { x: 24, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_bridge_36x18', { x: 24, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('drawer_base_24', { x: 60, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('range_30', { x: 84, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('hood_30', { x: 84, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('drawer_base_30', { x: 114, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('base_36', { x: 144, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_24x36', { x: 60, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_30x36', { x: 114, y: 0, rotation: 0, wallId: 'wall-north' }),
      fromCatalog('upper_36x36', { x: 144, y: 0, rotation: 0, wallId: 'wall-north' })
    );

    const islW = 84;
    const islX = Math.round((W - islW) / 2);
    elements.push(
      fromCatalog('island_84x39', { x: islX, y: 70, rotation: 180 }),
      fromCatalog('sink_33', { x: islX + 25, y: 74, rotation: 180 }),
      fromCatalog('bar_stool', { x: islX + 8, y: 114, rotation: 180 }),
      fromCatalog('bar_stool', { x: islX + 33, y: 114, rotation: 180 }),
      fromCatalog('bar_stool', { x: islX + 58, y: 114, rotation: 180 })
    );
  }

  const defaultNames: Record<LayoutStyle, { name: string; summary: string }> = {
    l_shape_island: {
      name: 'Option A — L-Shape + 7\' Island',
      summary:
        'Open entertaining layout with 7\' central island (3 stools, 15" knee space), sink centered under North garden window, and clean West cooking leg.',
    },
    u_shape_peninsula: {
      name: 'Option B — U-Shape + Peninsula',
      summary:
        'Maximum perimeter countertop & storage with dedicated East coffee/wine bar and attached 6\' breakfast peninsula.',
    },
    galley_pantry: {
      name: 'Option C — Chef\'s Galley + Tall Wall',
      summary:
        'High-efficiency two-run chef\'s galley featuring 36" pro-style range, 30" tall pantry, and built-in double wall oven tower.',
    },
    single_wall_island: {
      name: 'Single-Wall + Social Island',
      summary: 'Streamlined open-concept wall run with central prep & sink island.',
    },
  };

  const opt: DesignOption = {
    id: makeId('opt'),
    name: name ?? defaultNames[style].name,
    summary: defaultNames[style].summary,
    finishPalette: {
      cabinetColor:
        style === 'galley_pantry'
          ? 'Smoked Walnut / Matte Charcoal'
          : style === 'u_shape_peninsula'
            ? 'Sage Green Painted Shaker'
            : 'Rift-Cut White Oak / Warm Alabaster',
      countertopMaterial: 'Honed Taj Mahal Quartzite (3cm)',
      backsplashMaterial: 'Handcrafted Ivory Zellige Tile',
      hardwareFinish: 'Unlacquered Brushed Brass',
    },
    wallOverrides: [],
    openingOverrides: [],
    elements,
    mep: [],
    annotations: [],
    createdAt: now,
    updatedAt: now,
  };

  opt.mep = autoGenerateMep(room, opt);
  return opt;
}

export function createStarterProject(): Project {
  const now = new Date().toISOString();
  const width = 180; // 15'-0"
  const depth = 156; // 13'-0"
  const ceilingHeight = 96; // 8'-0"

  const walls = createStandardWalls(width, depth, ceilingHeight);
  const openings: Opening[] = [
    {
      id: 'open-win-north',
      wallId: 'wall-north',
      type: 'window',
      label: 'Garden Window',
      offset: 54,
      width: 60,
      height: 44,
      sillHeight: 42,
      swingDirection: 'none',
    },
    {
      id: 'open-door-east',
      wallId: 'wall-east',
      type: 'cased_opening',
      label: 'To Dining Room',
      offset: 102,
      width: 42,
      height: 84,
      sillHeight: 0,
      swingDirection: 'none',
    },
    {
      id: 'open-door-south',
      wallId: 'wall-south',
      type: 'door',
      label: 'Hallway Entry',
      offset: 132,
      width: 34,
      height: 80,
      sillHeight: 0,
      swingDirection: 'in-left',
    },
  ];

  const room: RoomShell = {
    width,
    depth,
    ceilingHeight,
    wallThickness: 4.5,
    walls,
    openings,
  };

  const optA = generateKitchenOption(room, 'l_shape_island');
  optA.id = 'opt-a-l-island';
  optA.annotations = [
    {
      id: 'pin-1',
      number: 1,
      view: 'plan',
      x: 132,
      y: 78,
      category: 'design',
      status: 'open',
      author: 'user',
      title: 'Add under-counter microwave drawer in island?',
      body: 'Could we tuck a 24" microwave drawer into the work side of the island to keep the perimeter counters clear?',
      createdAt: now,
      replies: [],
    },
    {
      id: 'pin-2',
      number: 2,
      view: 'elevation',
      wallId: 'wall-north',
      x: 84,
      y: 89,
      category: 'mep',
      status: 'open',
      author: 'user',
      title: 'Confirm pendant or sconce over garden window',
      body: 'Let\'s check clearances for a small articulated wall sconce above the 60" sink window.',
      createdAt: now,
      replies: [],
    },
  ];

  const optB = generateKitchenOption(room, 'u_shape_peninsula');
  optB.id = 'opt-b-u-peninsula';

  const optC = generateKitchenOption(room, 'galley_pantry');
  optC.id = 'opt-c-galley';

  return {
    schemaVersion: 1,
    id: 'maple-st-kitchen',
    meta: {
      name: 'Maple St. Kitchen Remodel',
      description:
        'Full gut remodel comparing L-Shape Island, U-Shape Peninsula, and Chef\'s Galley options within the existing 15\' × 13\' shell.',
      address: '412 Maple St, Portland, OR',
      client: 'Homeowner Review',
      designer: 'Builder Graid Studio',
      units: 'imperial',
      createdAt: now,
      updatedAt: now,
    },
    room,
    costCatalog: { ...DEFAULT_COST_CATALOG },
    activeOptionId: optA.id,
    options: [optA, optB, optC],
  };
}

export interface DiningSetOptions {
  shape?: 'rectangular' | 'round';
  x: number;
  y: number;
  width?: number;
  depth?: number;
  height?: number;
  rotation?: Rotation;
  chairCount?: number;
  includeBench?: boolean;
  code?: string;
  name?: string;
  tableMaterial?: MaterialSpec;
  chairMaterial?: MaterialSpec;
  notes?: string;
}

/**
 * Create a dining table together with properly positioned and inward-facing
 * dining chairs (and an optional dining bench along one long side).
 */
export function buildDiningSetElements(opts: DiningSetOptions): {
  table: KitchenElement;
  seating: KitchenElement[];
  elements: KitchenElement[];
} {
  const shape = opts.shape ?? 'rectangular';
  const rotation: Rotation = opts.rotation ?? 0;
  const chairCount = Math.max(0, Math.min(8, Math.round(opts.chairCount ?? 4)));
  const includeBench = shape === 'rectangular' && Boolean(opts.includeBench);

  const defaultW = shape === 'round' ? 48 : chairCount >= 6 ? 78 : 60;
  const defaultD = shape === 'round' ? defaultW : chairCount >= 6 ? 38 : 36;
  const tableW = opts.width ?? defaultW;
  const tableD = shape === 'round' ? (opts.depth ?? tableW) : (opts.depth ?? defaultD);
  const tableH = opts.height ?? 30;

  const table: KitchenElement = {
    id: makeId('el'),
    code: opts.code ?? (shape === 'round' ? `RT${Math.round(tableW)}` : `DT${Math.round(tableW)}`),
    name:
      opts.name ??
      (shape === 'round'
        ? `${Math.round(tableW)}" Round Dining Table`
        : `${Math.round(tableW)}"×${Math.round(tableD)}" Dining Table`),
    category: 'furniture',
    type: shape === 'round' ? 'round_table' : 'dining_table',
    x: Math.round(opts.x * 10) / 10,
    y: Math.round(opts.y * 10) / 10,
    width: tableW,
    depth: tableD,
    height: tableH,
    elevation: 0,
    rotation,
    doors: 0,
    drawers: 0,
    hingeSide: 'none',
    countertop: false,
    material: opts.tableMaterial,
    unitCost: shape === 'round' ? 1150 : tableW >= 72 ? 1850 : 1250,
    notes: opts.notes,
  };

  const fp = getElementFootprint(table);
  const seating: KitchenElement[] = [];
  const chairW = 19;
  const chairD = 20;
  const tuck = 6; // tuck 6" of chair depth under the tabletop overhang

  let chairIdx = 1;
  const pushChair = (cx: number, cy: number, rot: Rotation) => {
    const rotW = rot === 90 || rot === 270 ? chairD : chairW;
    const rotH = rot === 90 || rot === 270 ? chairW : chairD;
    seating.push({
      id: makeId('el'),
      code: `CHR${chairIdx++}`,
      name: 'Dining Chair',
      category: 'seating',
      type: 'dining_chair',
      x: Math.round((cx - rotW / 2) * 10) / 10,
      y: Math.round((cy - rotH / 2) * 10) / 10,
      width: chairW,
      depth: chairD,
      height: 32,
      elevation: 0,
      rotation: rot,
      doors: 0,
      drawers: 0,
      hingeSide: 'none',
      countertop: false,
      material: opts.chairMaterial,
      unitCost: 280,
    });
  };

  if (shape === 'round') {
    const rx = fp.w / 2;
    const ry = fp.h / 2;
    for (let i = 0; i < chairCount; i++) {
      // Distribute chairs radially starting from North (-PI/2)
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / chairCount;
      const distX = rx + chairD / 2 - tuck;
      const distY = ry + chairD / 2 - tuck;
      const cx = fp.cx + Math.cos(angle) * distX;
      const cy = fp.cy + Math.sin(angle) * distY;
      // Pick cardinal rotation facing toward table center
      const dx = fp.cx - cx;
      const dy = fp.cy - cy;
      const rot: Rotation =
        Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 0 : 180) : dx >= 0 ? 270 : 90;
      pushChair(cx, cy, rot);
    }
  } else {
    const horizontal = fp.w >= fp.h;
    const longSpan = horizontal ? fp.w : fp.h;
    const maxPerLongSide = Math.max(1, Math.min(4, Math.floor((longSpan - 6) / 22)));

    if (includeBench) {
      const benchLen = Math.max(36, Math.round(longSpan - 12));
      const benchDepth = 16;
      const benchTuck = 4;
      if (horizontal) {
        seating.push({
          id: makeId('el'),
          code: `BCH${benchLen}`,
          name: `${benchLen}" Dining Bench`,
          category: 'seating',
          type: 'dining_bench',
          x: Math.round((fp.cx - benchLen / 2) * 10) / 10,
          y: Math.round((fp.y + fp.h - benchTuck) * 10) / 10,
          width: benchLen,
          depth: benchDepth,
          height: 18,
          elevation: 0,
          rotation: 180,
          doors: 0,
          drawers: 0,
          hingeSide: 'none',
          countertop: false,
          material: opts.tableMaterial,
          unitCost: 580,
        });
      } else {
        seating.push({
          id: makeId('el'),
          code: `BCH${benchLen}`,
          name: `${benchLen}" Dining Bench`,
          category: 'seating',
          type: 'dining_bench',
          x: Math.round((fp.x + fp.w - benchTuck) * 10) / 10,
          y: Math.round((fp.cy - benchLen / 2) * 10) / 10,
          width: benchLen,
          depth: benchDepth,
          height: 18,
          elevation: 0,
          rotation: 90,
          doors: 0,
          drawers: 0,
          hingeSide: 'none',
          countertop: false,
          material: opts.tableMaterial,
          unitCost: 580,
        });
      }

      // Place remaining chairs on the opposite long side, then the two short ends
      const sideA = Math.min(chairCount, maxPerLongSide);
      let rem = chairCount - sideA;
      const end1 = rem > 0 ? 1 : 0;
      rem -= end1;
      const end2 = rem > 0 ? 1 : 0;

      for (let i = 0; i < sideA; i++) {
        const frac = (i + 0.5) / sideA;
        if (horizontal) {
          pushChair(fp.x + fp.w * frac, fp.y - chairD / 2 + tuck, 0);
        } else {
          pushChair(fp.x - chairD / 2 + tuck, fp.y + fp.h * frac, 270);
        }
      }
      if (end1) {
        if (horizontal) pushChair(fp.x - chairD / 2 + tuck, fp.cy, 270);
        else pushChair(fp.cx, fp.y - chairD / 2 + tuck, 0);
      }
      if (end2) {
        if (horizontal) pushChair(fp.x + fp.w + chairD / 2 - tuck, fp.cy, 90);
        else pushChair(fp.cx, fp.y + fp.h + chairD / 2 - tuck, 180);
      }
    } else {
      // Standard chair arrangement around all 4 sides
      let sideA = 0;
      let sideB = 0;
      let end1 = 0;
      let end2 = 0;

      if (chairCount <= 2) {
        sideA = chairCount >= 1 ? 1 : 0;
        sideB = chairCount >= 2 ? 1 : 0;
      } else if (chairCount <= 4) {
        sideA = Math.min(maxPerLongSide, Math.ceil(chairCount / 2));
        sideB = Math.min(maxPerLongSide, Math.floor(chairCount / 2));
        let rem = chairCount - sideA - sideB;
        if (rem > 0) {
          end1 = 1;
          rem--;
        }
        if (rem > 0) end2 = 1;
      } else if (chairCount === 6 && longSpan >= 84) {
        sideA = 3;
        sideB = 3;
      } else {
        // Put 1 chair on each head end (when count >= 5) and split the rest across the two long sides
        end1 = 1;
        end2 = chairCount >= 6 ? 1 : 0;
        const sidesTotal = chairCount - end1 - end2;
        sideA = Math.min(maxPerLongSide, Math.ceil(sidesTotal / 2));
        sideB = Math.min(maxPerLongSide, sidesTotal - sideA);
      }

      for (let i = 0; i < sideA; i++) {
        const frac = (i + 0.5) / sideA;
        if (horizontal) pushChair(fp.x + fp.w * frac, fp.y - chairD / 2 + tuck, 0);
        else pushChair(fp.x - chairD / 2 + tuck, fp.y + fp.h * frac, 270);
      }
      for (let i = 0; i < sideB; i++) {
        const frac = (i + 0.5) / sideB;
        if (horizontal) pushChair(fp.x + fp.w * frac, fp.y + fp.h + chairD / 2 - tuck, 180);
        else pushChair(fp.x + fp.w + chairD / 2 - tuck, fp.y + fp.h * frac, 90);
      }
      if (end1) {
        if (horizontal) pushChair(fp.x - chairD / 2 + tuck, fp.cy, 270);
        else pushChair(fp.cx, fp.y - chairD / 2 + tuck, 0);
      }
      if (end2) {
        if (horizontal) pushChair(fp.x + fp.w + chairD / 2 - tuck, fp.cy, 90);
        else pushChair(fp.cx, fp.y + fp.h + chairD / 2 - tuck, 180);
      }
    }
  }

  return {
    table,
    seating,
    elements: [table, ...seating],
  };
}
