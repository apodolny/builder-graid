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
  SpaceType,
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

export function createExteriorWalls(
  width: number,
  depth: number,
  houseHeight = 108,
  fenceHeight = 72
): Wall[] {
  return [
    {
      id: 'wall-north',
      label: 'House Facade (North)',
      side: 'north',
      x1: 0,
      y1: 0,
      x2: width,
      y2: 0,
      thickness: 8,
      height: houseHeight,
      structural: true,
      exterior: true,
    },
    {
      id: 'wall-east',
      label: 'East Fence',
      side: 'east',
      x1: width,
      y1: 0,
      x2: width,
      y2: depth,
      thickness: 3,
      height: fenceHeight,
      structural: false,
      exterior: true,
    },
    {
      id: 'wall-south',
      label: 'South Fence',
      side: 'south',
      x1: width,
      y1: depth,
      x2: 0,
      y2: depth,
      thickness: 3,
      height: fenceHeight,
      structural: false,
      exterior: true,
    },
    {
      id: 'wall-west',
      label: 'West Fence',
      side: 'west',
      x1: 0,
      y1: depth,
      x2: 0,
      y2: 0,
      thickness: 3,
      height: fenceHeight,
      structural: false,
      exterior: true,
    },
  ];
}

export function createDefaultRoomShell(
  spaceType: SpaceType,
  widthIn?: number,
  depthIn?: number,
  ceilingHeightIn?: number
): RoomShell {
  if (spaceType === 'exterior') {
    const w = widthIn ?? 360; // 30'-0"
    const d = depthIn ?? 288; // 24'-0"
    const ch = ceilingHeightIn ?? 108; // 9'-0" house eaves
    const walls = createExteriorWalls(w, d, ch, 72);
    const openings: Opening[] = [
      {
        id: 'open-slider-north',
        wallId: 'wall-north',
        type: 'cased_opening',
        label: 'Patio Slider',
        offset: Math.max(24, Math.round(w * 0.22)),
        width: Math.min(96, Math.max(60, Math.round(w * 0.28))),
        height: 84,
        sillHeight: 0,
        swingDirection: 'none',
      },
      {
        id: 'open-win-north',
        wallId: 'wall-north',
        type: 'window',
        label: 'Kitchen Window',
        offset: Math.max(120, Math.round(w * 0.62)),
        width: Math.min(60, Math.max(36, Math.round(w * 0.18))),
        height: 44,
        sillHeight: 42,
        swingDirection: 'none',
      },
      {
        id: 'open-gate-east',
        wallId: 'wall-east',
        type: 'cased_opening',
        label: 'Side Yard Gate',
        offset: 24,
        width: 42,
        height: 68,
        sillHeight: 0,
        swingDirection: 'none',
      },
    ];
    return {
      width: w,
      depth: d,
      ceilingHeight: ch,
      wallThickness: 4.5,
      walls,
      openings,
    };
  }

  if (spaceType === 'closet') {
    const w = widthIn ?? 120; // 10'-0"
    const d = depthIn ?? 108; // 9'-0"
    const ch = ceilingHeightIn ?? 96; // 8'-0"
    const walls = createStandardWalls(w, d, ch);
    const doorW = Math.min(34, Math.max(28, Math.round(w * 0.3)));
    const openings: Opening[] = [
      {
        id: 'open-closet-entry',
        wallId: 'wall-south',
        type: 'door',
        label: 'Closet Entry',
        offset: Math.max(12, Math.round((w - doorW) / 2)),
        width: doorW,
        height: 80,
        sillHeight: 0,
        swingDirection: 'out-left',
      },
    ];
    return {
      width: w,
      depth: d,
      ceilingHeight: ch,
      wallThickness: 4.5,
      walls,
      openings,
    };
  }

  const w = widthIn ?? 168;
  const d = depthIn ?? 144;
  const ch = ceilingHeightIn ?? 96;
  const walls = createStandardWalls(w, d, ch);
  const openings: Opening[] = [
    {
      id: 'open-win-north',
      wallId: 'wall-north',
      type: 'window',
      label: 'Window',
      offset: Math.max(24, Math.round(w * 0.32)),
      width: Math.min(60, Math.round(w * 0.3)),
      height: 44,
      sillHeight: 42,
      swingDirection: 'none',
    },
    {
      id: 'open-door-south',
      wallId: 'wall-south',
      type: 'door',
      label: 'Entry',
      offset: Math.max(16, Math.round(w * 0.65)),
      width: 34,
      height: 80,
      sillHeight: 0,
      swingDirection: 'in-left',
    },
  ];
  return {
    width: w,
    depth: d,
    ceilingHeight: ch,
    wallThickness: 4.5,
    walls,
    openings,
  };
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
    doorMechanism: overrides.doorMechanism ?? item.doorMechanism,
    doorsOpen: overrides.doorsOpen ?? item.doorsOpen,
    interiorConfig: overrides.interiorConfig ?? (item.interiorConfig ? { ...item.interiorConfig } : undefined),
    panelReady: overrides.panelReady ?? item.panelReady,
    interiorLight: overrides.interiorLight ?? item.interiorLight,
    drawerHeights: overrides.drawerHeights ?? item.drawerHeights,
    doorWidths: overrides.doorWidths ?? item.doorWidths,
    countertop: overrides.countertop ?? item.countertop,
    overhang: overrides.overhang ?? item.overhang,
    backFace: overrides.backFace ?? item.backFace,
    customModel: overrides.customModel ?? (item.customModel ? { ...item.customModel } : undefined),
    purpose: overrides.purpose,
    material: overrides.material,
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

export type LayoutStyle =
  | 'l_shape_island'
  | 'u_shape_peninsula'
  | 'galley_pantry'
  | 'single_wall_island'
  | 'walk_in_u_closet'
  | 'walk_in_island_closet'
  | 'reach_in_closet'
  | 'backyard_patio_lounge'
  | 'pool_courtyard'
  | 'garden_retreat';

export function getDefaultLayoutStyle(spaceType: SpaceType): LayoutStyle {
  if (spaceType === 'closet') return 'walk_in_u_closet';
  if (spaceType === 'exterior') return 'backyard_patio_lounge';
  return 'l_shape_island';
}

export function generateSpaceOption(
  room: RoomShell,
  style: LayoutStyle,
  name?: string
): DesignOption {
  return generateKitchenOption(room, style, name);
}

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

  // ==================== CLOSET & DRESSING ROOM TEMPLATES ====================
  if (style === 'walk_in_u_closet' || style === 'walk_in_island_closet') {
    const isIslandCloset = style === 'walk_in_island_closet';
    const northUsableStart = 22;
    const northUsableEnd = Math.max(northUsableStart + 48, W - 22);
    const northSpan = northUsableEnd - northUsableStart;
    const centerTowerW = Math.min(36, Math.max(24, Math.round(northSpan * 0.42)));
    const centerX = Math.round(northUsableStart + (northSpan - centerTowerW) / 2);

    elements.push(
      fromCatalog('closet_drawer_tower_30', {
        x: centerX,
        y: 0,
        width: centerTowerW,
        rotation: 0,
        wallId: 'wall-north',
        purpose: 'Sweaters & Folded Basics',
      })
    );
    const leftGap = centerX - northUsableStart;
    if (leftGap >= 20) {
      elements.push(
        fromCatalog('closet_shoe_tower_24', {
          x: northUsableStart,
          y: 0,
          width: Math.min(28, leftGap),
          rotation: 0,
          wallId: 'wall-north',
          purpose: 'Everyday Shoes & Boots',
        })
      );
    }
    const rightStart = centerX + centerTowerW;
    const rightGap = northUsableEnd - rightStart;
    if (rightGap >= 20) {
      elements.push(
        fromCatalog('closet_shelves_24', {
          x: rightStart,
          y: 0,
          width: Math.min(28, rightGap),
          rotation: 0,
          wallId: 'wall-north',
          purpose: 'Handbags & Accessories',
        })
      );
    }

    let wy = 0;
    const westMax = Math.max(48, D - 18);
    if (wy + 36 <= westMax) {
      elements.push(
        fromCatalog('closet_double_hang_36', {
          x: 0,
          y: wy,
          rotation: 270,
          wallId: 'wall-west',
          purpose: 'Shirts & Jackets (Double Hang)',
        })
      );
      wy += 36;
    }
    if (wy + 30 <= westMax) {
      elements.push(
        fromCatalog('closet_single_hang_30', {
          x: 0,
          y: wy,
          rotation: 270,
          wallId: 'wall-west',
          purpose: 'Coats & Dresses (Long Hang)',
        })
      );
      wy += 30;
    }
    if (wy + 24 <= westMax) {
      elements.push(
        fromCatalog('closet_hamper_24', {
          x: 0,
          y: wy,
          rotation: 270,
          wallId: 'wall-west',
          purpose: 'Dual Laundry Hamper',
        })
      );
    }

    let ey = 0;
    const eastMax = Math.max(48, D - 18);
    if (ey + 36 <= eastMax) {
      elements.push(
        fromCatalog('closet_double_hang_36', {
          x: W - 22,
          y: ey,
          rotation: 90,
          wallId: 'wall-east',
          purpose: 'Trousers & Blouses (Double Hang)',
        })
      );
      ey += 36;
    }
    if (ey + 30 <= eastMax) {
      const segW = Math.min(30, eastMax - ey);
      elements.push(
        fromCatalog('closet_double_hang_24', {
          x: W - 22,
          y: ey,
          width: segW,
          rotation: 90,
          wallId: 'wall-east',
          purpose: 'Seasonal Hanging',
        })
      );
      ey += segW;
    }
    if (ey + 24 <= eastMax) {
      elements.push(
        fromCatalog('full_mirror_24', {
          x: W - 2,
          y: ey + 2,
          rotation: 90,
          wallId: 'wall-east',
        })
      );
    }

    if (isIslandCloset && W >= 112 && D >= 104) {
      const islW = Math.min(54, Math.max(36, W - 84));
      const islD = Math.min(26, Math.max(22, D - 82));
      elements.push(
        fromCatalog('closet_island_48', {
          x: Math.round((W - islW) / 2),
          y: Math.round((D - islD) / 2),
          width: islW,
          depth: islD,
          rotation: 0,
          purpose: 'Watches, Jewelry & Accessories',
        })
      );
    } else if (W >= 88 && D >= 84) {
      const benchW = Math.min(42, Math.max(30, W - 64));
      elements.push(
        fromCatalog('closet_bench_42', {
          x: Math.round((W - benchW) / 2),
          y: Math.round(D * 0.52),
          width: benchW,
          rotation: 0,
        })
      );
    }

    return {
      id: makeId('opt'),
      name:
        name ??
        (isIslandCloset
          ? 'Boutique Walk-In + Valet Island'
          : 'Walk-In U-Shape Closet'),
      summary: isIslandCloset
        ? 'Perimeter built-in oak wardrobe towers with illuminated shoe & sweater display plus a central glass-top jewelry island.'
        : 'High-capacity U-shape walk-in closet balancing double-hang, long-hang, shoe display, drawers, and a central dressing bench.',
      finishPalette: {
        cabinetColor: 'Warm White Oak / Linen Interior',
        countertopMaterial: 'Honed Calacatta Marble & Clear Glass',
        backsplashMaterial: 'Warm Plaster Wall',
        hardwareFinish: 'Brushed Brass',
        materials: {
          baseCabinets: { color: '#d5be9e', pattern: 'wood_oak' },
          upperCabinets: { color: '#d5be9e', pattern: 'wood_oak' },
          tallCabinets: { color: '#d5be9e', pattern: 'wood_oak' },
          island: { color: '#cbb18d', pattern: 'wood_oak' },
          shelves: { color: '#dfc9aa', pattern: 'wood_oak' },
          floor: { color: '#c4a47e', pattern: 'floor_oak_plank' },
          walls: { color: '#f6f3ee', pattern: 'solid' },
          hardware: { color: '#c8a258', pattern: 'metal_brass', metalness: 0.84, roughness: 0.28 },
        },
      },
      wallOverrides: [],
      openingOverrides: [],
      elements,
      mep: [
        {
          id: makeId('mep'),
          category: 'lighting',
          type: 'recessed_light',
          label: '4" LED Can',
          x: Math.round(W * 0.35),
          y: Math.round(D * 0.45),
          elevation: room.ceilingHeight,
        },
        {
          id: makeId('mep'),
          category: 'lighting',
          type: 'recessed_light',
          label: '4" LED Can',
          x: Math.round(W * 0.65),
          y: Math.round(D * 0.45),
          elevation: room.ceilingHeight,
        },
      ],
      annotations: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  if (style === 'reach_in_closet') {
    const centerW = Math.min(30, Math.max(20, Math.round(W * 0.32)));
    const sideW = Math.max(20, Math.floor((W - centerW) / 2));
    elements.push(
      fromCatalog('closet_double_hang_36', {
        x: 0,
        y: 0,
        width: sideW,
        rotation: 0,
        wallId: 'wall-north',
        purpose: 'Shirts & Pants (Double Hang)',
      }),
      fromCatalog('closet_drawer_tower_30', {
        x: sideW,
        y: 0,
        width: centerW,
        rotation: 0,
        wallId: 'wall-north',
        purpose: 'Folded Basics & Drawers',
      }),
      fromCatalog('closet_single_hang_30', {
        x: sideW + centerW,
        y: 0,
        width: Math.max(18, W - sideW - centerW),
        rotation: 0,
        wallId: 'wall-north',
        purpose: 'Coats & Dresses (Long Hang)',
      })
    );
    return {
      id: makeId('opt'),
      name: name ?? 'Organized Reach-In Closet',
      summary: 'Balanced reach-in wardrobe wall with center drawer tower flanked by double-hang and long-hang rods.',
      finishPalette: {
        cabinetColor: 'Warm White Oak',
        countertopMaterial: 'None',
        backsplashMaterial: 'Painted Drywall',
        hardwareFinish: 'Brushed Brass',
        materials: {
          baseCabinets: { color: '#d5be9e', pattern: 'wood_oak' },
          shelves: { color: '#dfc9aa', pattern: 'wood_oak' },
          floor: { color: '#c4a47e', pattern: 'floor_oak_plank' },
          walls: { color: '#f6f3ee', pattern: 'solid' },
          hardware: { color: '#c8a258', pattern: 'metal_brass', metalness: 0.84, roughness: 0.28 },
        },
      },
      wallOverrides: [],
      openingOverrides: [],
      elements,
      mep: [
        {
          id: makeId('mep'),
          category: 'lighting',
          type: 'recessed_light',
          label: '4" LED Can',
          x: Math.round(W / 2),
          y: Math.round(D / 2),
          elevation: room.ceilingHeight,
        },
      ],
      annotations: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  // ==================== EXTERIOR LANDSCAPING & YARD TEMPLATES ====================
  if (
    style === 'backyard_patio_lounge' ||
    style === 'pool_courtyard' ||
    style === 'garden_retreat'
  ) {
    if (style === 'backyard_patio_lounge') {
      const patioW = Math.min(180, Math.round(W * 0.52));
      const patioD = Math.min(132, Math.round(D * 0.46));
      const patioX = Math.max(24, Math.round(W * 0.08));

      elements.push(
        fromCatalog('patio_paver_144', {
          x: patioX,
          y: 6,
          width: patioW,
          depth: patioD,
          rotation: 0,
        }),
        fromCatalog('pergola_144', {
          x: patioX + 6,
          y: 12,
          width: patioW - 12,
          depth: patioD - 12,
          rotation: 0,
        }),
        ...buildDiningSetElements({
          shape: 'rectangular',
          x: patioX + Math.round((patioW - 72) / 2),
          y: 44,
          width: 72,
          depth: 36,
          chairCount: 6,
          name: 'Outdoor Teak Dining Table',
          code: 'ODT72',
        }).elements
      );

      const bbqX = Math.min(W - 96, patioX + patioW + 24);
      if (bbqX + 84 <= W - 8) {
        elements.push(
          fromCatalog('outdoor_kitchen_84', {
            x: bbqX,
            y: 8,
            rotation: 0,
            wallId: 'wall-north',
            purpose: 'Outdoor BBQ & Prep Bar',
          })
        );
      }

      const courtW = Math.min(132, Math.round(W * 0.38));
      const courtD = Math.min(114, Math.round(D * 0.4));
      const courtX = Math.max(patioX + 60, W - courtW - 24);
      const courtY = Math.max(patioD + 22, D - courtD - 24);
      elements.push(
        fromCatalog('gravel_court_120', {
          x: courtX,
          y: courtY,
          width: courtW,
          depth: courtD,
          rotation: 0,
        }),
        fromCatalog('fire_pit_42', {
          x: courtX + Math.round((courtW - 42) / 2),
          y: courtY + Math.round((courtD - 42) / 2) - 8,
          rotation: 0,
        }),
        fromCatalog('outdoor_sofa_84', {
          x: courtX + Math.round((courtW - 84) / 2),
          y: courtY + courtD - 36,
          rotation: 180,
        }),
        fromCatalog('raised_bed_72', { x: 24, y: D - 62, rotation: 0 }),
        fromCatalog('tree_canopy_84', { x: 18, y: Math.min(D - 150, patioD + 16), rotation: 0 }),
        fromCatalog('privacy_hedge_72', { x: W - 26, y: Math.round(D * 0.34), rotation: 90 }),
        fromCatalog('ornamental_shrub_30', { x: patioX + patioW + 14, y: patioD - 18, rotation: 0 })
      );
    } else if (style === 'pool_courtyard') {
      const deckW = Math.min(156, Math.round(W * 0.44));
      const deckD = Math.min(108, Math.round(D * 0.38));
      elements.push(
        fromCatalog('wood_deck_144', { x: 24, y: 6, width: deckW, depth: deckD, rotation: 0 }),
        fromCatalog('pergola_144', { x: 30, y: 12, width: deckW - 12, depth: deckD - 12, rotation: 0 }),
        fromCatalog('outdoor_sofa_84', { x: 54, y: 24, rotation: 0 }),
        fromCatalog('outdoor_kitchen_84', {
          x: Math.min(W - 96, 24 + deckW + 24),
          y: 8,
          rotation: 0,
          wallId: 'wall-north',
          purpose: 'Poolside BBQ Bar',
        }),
        fromCatalog('patio_paver_144', {
          x: 24,
          y: deckD + 22,
          width: Math.min(W - 48, 288),
          depth: Math.min(132, D - deckD - 42),
          rotation: 0,
        }),
        fromCatalog('swimming_pool_168', {
          x: Math.round(W * 0.36),
          y: deckD + 38,
          width: Math.min(168, Math.round(W * 0.46)),
          depth: Math.min(96, Math.max(72, D - deckD - 74)),
          rotation: 0,
        }),
        fromCatalog('lounge_chair', { x: 36, y: deckD + 44, rotation: 0 }),
        fromCatalog('lounge_chair', { x: 74, y: deckD + 44, rotation: 0 }),
        fromCatalog('tree_canopy_84', { x: W - 98, y: deckD + 28, rotation: 0 }),
        fromCatalog('planter_box_48', { x: 36, y: D - 28, rotation: 180 }),
        fromCatalog('planter_box_48', { x: 96, y: D - 28, rotation: 180 })
      );
    } else {
      elements.push(
        fromCatalog('patio_paver_144', { x: 36, y: 6, width: 144, depth: 96, rotation: 0 }),
        ...buildDiningSetElements({
          shape: 'round',
          x: 84,
          y: 30,
          width: 48,
          chairCount: 4,
          name: 'Garden Bistro Table',
          code: 'BIST48',
        }).elements,
        fromCatalog('walkway_path_96', { x: 92, y: 104, width: 36, depth: 72, rotation: 0 }),
        fromCatalog('gravel_court_120', {
          x: Math.round(W * 0.48),
          y: Math.round(D * 0.36),
          width: 120,
          depth: 120,
          rotation: 0,
        }),
        fromCatalog('fire_pit_42', {
          x: Math.round(W * 0.48) + 39,
          y: Math.round(D * 0.36) + 39,
          rotation: 0,
        }),
        fromCatalog('raised_bed_72', { x: 24, y: D - 108, rotation: 0 }),
        fromCatalog('raised_bed_72', { x: 24, y: D - 56, rotation: 0 }),
        fromCatalog('raised_bed_72', { x: 112, y: D - 56, rotation: 0 }),
        fromCatalog('tree_canopy_84', { x: W - 102, y: 24, rotation: 0 }),
        fromCatalog('privacy_hedge_72', { x: W - 26, y: Math.round(D * 0.55), rotation: 90 }),
        fromCatalog('ornamental_shrub_30', { x: 196, y: 26, rotation: 0 })
      );
    }

    const titleMap: Record<string, string> = {
      backyard_patio_lounge: 'Backyard Patio, Pergola & Fire Pit',
      pool_courtyard: 'Plunge Pool Courtyard & Sun Deck',
      garden_retreat: 'Edible Garden, Raised Beds & Fire Court',
    };
    const summaryMap: Record<string, string> = {
      backyard_patio_lounge:
        'Indoor-outdoor stone terrace under a cedar pergola, built-in BBQ grill bar, gravel fire-pit lounge, raised veggie beds, and shade canopy.',
      pool_courtyard:
        'Resort-inspired plunge pool framed by limestone pavers, slatted cedar sun deck with pergola, poolside loungers, and built-in outdoor kitchen.',
      garden_retreat:
        'Lush backyard sanctuary with flagstone bistro patio, cedar raised garden beds, permeable gravel fire-pit court, and layered plantings.',
    };

    return {
      id: makeId('opt'),
      name: name ?? titleMap[style],
      summary: summaryMap[style],
      finishPalette: {
        cabinetColor: 'Western Red Cedar & Honed Limestone',
        countertopMaterial: 'Honed Concrete / Bluestone',
        backsplashMaterial: 'Warm Architectural Stucco',
        hardwareFinish: 'Matte Black Exterior Steel',
        materials: {
          floor: { color: '#5b8a47', secondaryColor: '#487336', pattern: 'floor_lawn' },
          walls: { color: '#e8e2d7', pattern: 'exterior_stucco' },
          baseCabinets: { color: '#b47a4c', pattern: 'exterior_cedar' },
          shelves: { color: '#b47a4c', pattern: 'exterior_cedar' },
          countertops: { color: '#d4cfc5', pattern: 'stone_concrete' },
          hardware: { color: '#272a30', pattern: 'metal_black', metalness: 0.6, roughness: 0.4 },
        },
      },
      wallOverrides: [],
      openingOverrides: [],
      elements,
      mep: [],
      annotations: [],
      createdAt: now,
      updatedAt: now,
    };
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
    walk_in_u_closet: { name: 'Walk-In U-Shape Closet', summary: '' },
    walk_in_island_closet: { name: 'Boutique Walk-In + Valet Island', summary: '' },
    reach_in_closet: { name: 'Organized Reach-In Closet', summary: '' },
    backyard_patio_lounge: { name: 'Backyard Patio, Pergola & Fire Pit', summary: '' },
    pool_courtyard: { name: 'Plunge Pool Courtyard & Sun Deck', summary: '' },
    garden_retreat: { name: 'Edible Garden & Fire Court', summary: '' },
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
      spaceType: 'kitchen',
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
