import type {
  BackFaceStyle,
  DesignOption,
  DoorStyle,
  KitchenElement,
  MepItem,
  Opening,
  RoomShell,
  Wall,
} from './schema.js';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Footprint extends Rect {
  cx: number;
  cy: number;
  frontDir: { dx: number; dy: number };
}

export function getElementFootprint(el: KitchenElement): Footprint {
  const rotated = el.rotation === 90 || el.rotation === 270;
  const w = rotated ? el.depth : el.width;
  const h = rotated ? el.width : el.depth;

  let frontDir = { dx: 0, dy: 1 };
  if (el.rotation === 90) frontDir = { dx: -1, dy: 0 };
  else if (el.rotation === 180) frontDir = { dx: 0, dy: -1 };
  else if (el.rotation === 270) frontDir = { dx: 1, dy: 0 };

  return {
    x: el.x,
    y: el.y,
    w,
    h,
    cx: el.x + w / 2,
    cy: el.y + h / 2,
    frontDir,
  };
}

export function getCountertopRect(el: KitchenElement): Rect | null {
  if (!el.countertop) return null;
  const fp = getElementFootprint(el);
  const oh = el.overhang ?? { front: 1.5, back: 0, left: 0, right: 0 };

  if (el.rotation === 0) {
    return {
      x: fp.x - oh.left,
      y: fp.y - oh.back,
      w: fp.w + oh.left + oh.right,
      h: fp.h + oh.front + oh.back,
    };
  }
  if (el.rotation === 90) {
    // Back is East (+X), Front is West (-X), Left is North (-Y), Right is South (+Y)
    return {
      x: fp.x - oh.front,
      y: fp.y - oh.left,
      w: fp.w + oh.front + oh.back,
      h: fp.h + oh.left + oh.right,
    };
  }
  if (el.rotation === 180) {
    // Back is South (+Y), Front is North (-Y), Left is East (+X), Right is West (-X)
    return {
      x: fp.x - oh.right,
      y: fp.y - oh.front,
      w: fp.w + oh.left + oh.right,
      h: fp.h + oh.front + oh.back,
    };
  }
  // 270: Back is West (-X), Front is East (+X), Left is South (+Y), Right is North (-Y)
  return {
    x: fp.x - oh.back,
    y: fp.y - oh.right,
    w: fp.w + oh.front + oh.back,
    h: fp.h + oh.left + oh.right,
  };
}

export function rectsOverlap(a: Rect, b: Rect, tolerance = 0.25): boolean {
  return (
    a.x + tolerance < b.x + b.w &&
    a.x + a.w - tolerance > b.x &&
    a.y + tolerance < b.y + b.h &&
    a.y + a.h - tolerance > b.y
  );
}

export function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export function pointDistance(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function getWallLength(wall: Wall): number {
  return Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
}

/** Walkable ground-plane hardscape slabs (patios, decks, paths, gravel courts) */
export function isGroundSurfaceElement(el: KitchenElement): boolean {
  return (
    el.type === 'patio_paver' ||
    el.type === 'wood_deck' ||
    el.type === 'walkway_path' ||
    el.type === 'gravel_court'
  );
}

/** Overhead walk-through exterior structures & tree canopies */
export function isOverheadExteriorElement(el: KitchenElement): boolean {
  return el.type === 'pergola' || el.type === 'tree_canopy';
}

export function getEffectiveWalls(
  room: RoomShell,
  option: DesignOption
): { walls: Wall[]; demolishedWallIds: Set<string>; addedWallIds: Set<string> } {
  const demolishedWallIds = new Set<string>();
  const addedWallIds = new Set<string>();
  const wallMap = new Map<string, Wall>();

  for (const w of room.walls) {
    wallMap.set(w.id, w);
  }

  for (const ov of option.wallOverrides ?? []) {
    if (ov.action === 'demolish') {
      wallMap.delete(ov.wallId);
      demolishedWallIds.add(ov.wallId);
    } else if (ov.action === 'add' && ov.wall) {
      wallMap.set(ov.wall.id, ov.wall);
      addedWallIds.add(ov.wall.id);
    } else if (ov.action === 'modify' && ov.wall) {
      wallMap.set(ov.wallId, ov.wall);
    }
  }

  return {
    walls: Array.from(wallMap.values()),
    demolishedWallIds,
    addedWallIds,
  };
}

export function getEffectiveOpenings(room: RoomShell, option: DesignOption): Opening[] {
  const map = new Map<string, Opening>();
  for (const o of room.openings) {
    map.set(o.id, o);
  }
  for (const ov of option.openingOverrides ?? []) {
    if (ov.action === 'remove') {
      map.delete(ov.openingId);
    } else if ((ov.action === 'add' || ov.action === 'modify') && ov.opening) {
      map.set(ov.opening.id, ov.opening);
    }
  }
  return Array.from(map.values());
}

export function getOpeningWorldSegment(
  wall: Wall,
  opening: Opening
): { x1: number; y1: number; x2: number; y2: number; nx: number; ny: number } {
  const len = getWallLength(wall) || 1;
  const ux = (wall.x2 - wall.x1) / len;
  const uy = (wall.y2 - wall.y1) / len;
  // Clockwise perimeter has inward normal (-uy, ux). Reverse it for outswing doors.
  const side = opening.type === 'door' && opening.swingDirection.startsWith('out-') ? -1 : 1;
  const nx = -uy * side;
  const ny = ux * side;
  return {
    x1: wall.x1 + ux * opening.offset,
    y1: wall.y1 + uy * opening.offset,
    x2: wall.x1 + ux * (opening.offset + opening.width),
    y2: wall.y1 + uy * (opening.offset + opening.width),
    nx,
    ny,
  };
}

export interface ElevationViewTarget {
  id: string;
  code: string;
  label: string;
  kind: 'wall' | 'island';
  length: number;
  ceilingHeight: number;
  wall?: Wall;
  islandElementId?: string;
  islandFace?: 'front' | 'back';
  /** Physical viewing orientation for architectural clarity */
  orientation?: {
    looking: 'North' | 'East' | 'South' | 'West';
    left: 'North' | 'East' | 'South' | 'West';
    right: 'North' | 'East' | 'South' | 'West';
  };
}

export interface EffectiveFaceConfig {
  style: BackFaceStyle;
  doors: number;
  drawers: number;
  hingeSide: 'left' | 'right' | 'both' | 'none';
  doorStyle?: DoorStyle;
  drawerHeights?: number[];
  doorWidths?: number[];
  panels?: number;
  notes?: string;
}

/** True if an element represents a pure countertop slab (no cabinet carcass / toe-kick). */
export function isCountertopOnlyElement(el: KitchenElement): boolean {
  return (
    el.category === 'countertop' ||
    el.type === 'countertop_slab' ||
    (el.countertop && el.height <= 3 && el.elevation >= 24)
  );
}

/** True if an element represents a floating open shelf (no cabinet doors / pulls). */
export function isFloatingShelfElement(el: KitchenElement): boolean {
  return (
    el.category === 'shelf' ||
    el.type === 'floating_shelf' ||
    (el.category === 'upper_cabinet' && el.height <= 3)
  );
}

/**
 * Compute unequal (or equal fallback) segment spans for cabinet drawer heights or door widths.
 * Custom values are normalized proportionally to fit `totalSpan` while preserving exact ratios.
 */
export function computeFrontSegments(
  totalSpan: number,
  count: number,
  customSizes?: number[]
): number[] {
  const validCustom = (customSizes ?? []).filter((v) => Number.isFinite(v) && v > 0);
  if (validCustom.length > 0) {
    const weights =
      count > 0 && validCustom.length >= count
        ? validCustom.slice(0, count)
        : validCustom;
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    return weights.map((w) => (w / sum) * totalSpan);
  }
  const n = Math.max(0, Math.round(count));
  if (n === 0) return [];
  return Array.from({ length: n }, () => totalSpan / n);
}

export interface ProjectedElevationElement {
  element: KitchenElement;
  /** Left edge along elevation horizontal axis (inches) */
  x: number;
  /** Width along elevation horizontal axis (inches) */
  w: number;
  /** Bottom elevation AFF (inches) */
  bottom: number;
  /** Vertical height (inches) */
  h: number;
  /** Which face of the element is being viewed in this elevation */
  face: 'front' | 'back';
  /** Resolved face graphics (doors/drawers/plain_panel/wainscoting/open_shelving) */
  faceConfig: EffectiveFaceConfig;
  /** True if this element is seen edge-on (perpendicular return cabinet) */
  isReturnProfile: boolean;
  /** Depth from the viewed wall plane (used for layering/sorting) */
  depthFromWall: number;
}

/** True if an element is a blank filler/fascia/end panel (no doors, drawers, or pulls). */
export function isBlankPanelElement(el: KitchenElement): boolean {
  return el.type === 'filler_panel' || el.type === 'end_panel';
}

export function resolveElementFaceConfig(
  el: KitchenElement,
  face: 'front' | 'back'
): EffectiveFaceConfig {
  if (
    isCountertopOnlyElement(el) ||
    isFloatingShelfElement(el) ||
    isBlankPanelElement(el) ||
    el.category === 'furniture' ||
    el.category === 'seating'
  ) {
    return {
      style: 'plain_panel',
      doors: 0,
      drawers: 0,
      hingeSide: 'none',
    };
  }

  if (face === 'back') {
    if (el.backFace) {
      return {
        style: el.backFace.style,
        doors: el.backFace.style === 'cabinets' ? el.backFace.doors : 0,
        drawers: el.backFace.style === 'cabinets' ? el.backFace.drawers : 0,
        hingeSide: el.backFace.style === 'cabinets' ? el.backFace.hingeSide : 'none',
        doorStyle: el.backFace.style === 'cabinets' ? el.backFace.doorStyle : undefined,
        drawerHeights:
          el.backFace.style === 'cabinets' ? el.backFace.drawerHeights : undefined,
        doorWidths: el.backFace.style === 'cabinets' ? el.backFace.doorWidths : undefined,
        panels: el.backFace.panels,
        notes: el.backFace.notes,
      };
    }
    return {
      style: 'plain_panel',
      doors: 0,
      drawers: 0,
      hingeSide: 'none',
    };
  }

  return {
    style: 'cabinets',
    doors: el.doors,
    drawers: el.drawers,
    hingeSide: el.hingeSide,
    doorStyle: el.doorStyle,
    drawerHeights: el.drawerHeights,
    doorWidths: el.doorWidths,
  };
}

export interface ProjectedElevationOpening {
  opening: Opening;
  x: number;
  w: number;
  bottom: number;
  h: number;
}

export interface ProjectedElevationMep {
  item: MepItem;
  x: number;
  y: number; // Height AFF
}

export interface WallElevationData {
  target: ElevationViewTarget;
  elements: ProjectedElevationElement[];
  openings: ProjectedElevationOpening[];
  mep: ProjectedElevationMep[];
  horizontalDimensions: Array<{ x1: number; x2: number; label?: string; tier: 1 | 2 }>;
  verticalKeyHeights: Array<{ y: number; label: string }>;
}

const CALLOUT_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function orientationFromFaceNormal(
  dx: number,
  dy: number
): NonNullable<ElevationViewTarget['orientation']> {
  // Outward face normal points toward viewer; viewer looks in (-dx, -dy)
  if (dy > 0.5) return { looking: 'North', left: 'West', right: 'East' };
  if (dy < -0.5) return { looking: 'South', left: 'East', right: 'West' };
  if (dx < -0.5) return { looking: 'East', left: 'North', right: 'South' };
  return { looking: 'West', left: 'South', right: 'North' };
}

export function listElevationTargets(room: RoomShell, option: DesignOption): ElevationViewTarget[] {
  const { walls } = getEffectiveWalls(room, option);
  const targets: ElevationViewTarget[] = walls.map((wall, idx) => {
    const orientation =
      wall.side === 'north'
        ? { looking: 'North' as const, left: 'West' as const, right: 'East' as const }
        : wall.side === 'east'
          ? { looking: 'East' as const, left: 'North' as const, right: 'South' as const }
          : wall.side === 'south'
            ? { looking: 'South' as const, left: 'East' as const, right: 'West' as const }
            : wall.side === 'west'
              ? { looking: 'West' as const, left: 'South' as const, right: 'North' as const }
              : undefined;
    return {
      id: wall.id,
      code: CALLOUT_LETTERS[idx] ?? `W${idx + 1}`,
      label: wall.label,
      kind: 'wall',
      length: getWallLength(wall),
      ceilingHeight: wall.height || room.ceilingHeight,
      wall,
      orientation,
    };
  });

  // Add front & back elevations for islands / peninsulas
  const islands = option.elements.filter(
    (e) => e.category === 'island' || e.type === 'island_base' || e.type === 'peninsula_base'
  );
  islands.forEach((isl, idx) => {
    const codeBase = `I${idx + 1}`;
    const fp = getElementFootprint(isl);
    targets.push({
      id: `island:${isl.id}:front`,
      code: `${codeBase}F`,
      label: `${isl.name} (Work Side)`,
      kind: 'island',
      length: isl.width + (isl.overhang?.left ?? 0) + (isl.overhang?.right ?? 0),
      ceilingHeight: room.ceilingHeight,
      islandElementId: isl.id,
      islandFace: 'front',
      orientation: orientationFromFaceNormal(fp.frontDir.dx, fp.frontDir.dy),
    });
    targets.push({
      id: `island:${isl.id}:back`,
      code: `${codeBase}B`,
      label: `${isl.name} (Seating Side)`,
      kind: 'island',
      length: isl.width + (isl.overhang?.left ?? 0) + (isl.overhang?.right ?? 0),
      ceilingHeight: room.ceilingHeight,
      islandElementId: isl.id,
      islandFace: 'back',
      orientation: orientationFromFaceNormal(-fp.frontDir.dx, -fp.frontDir.dy),
    });
  });

  return targets;
}

/**
 * Project a room wall (or island face) into crisp 2D interior architectural elevation coordinates.
 */
export function projectWallElevation(
  room: RoomShell,
  option: DesignOption,
  targetId: string
): WallElevationData | null {
  const targets = listElevationTargets(room, option);
  const target = targets.find((t) => t.id === targetId) ?? targets[0];
  if (!target) return null;

  if (target.kind === 'island' && target.islandElementId) {
    return projectIslandElevation(room, option, target);
  }

  const wall = target.wall!;
  const wallLen = getWallLength(wall);
  const ux = (wall.x2 - wall.x1) / (wallLen || 1);
  const uy = (wall.y2 - wall.y1) / (wallLen || 1);
  // Inward normal pointing into room for standard CW walls:
  const nx = -uy;
  const ny = ux;

  // Expected facing rotation for cabinets backed against this wall:
  let expectedRotation: 0 | 90 | 180 | 270 = 0;
  if (wall.side === 'north') expectedRotation = 0;
  else if (wall.side === 'east') expectedRotation = 90;
  else if (wall.side === 'south') expectedRotation = 180;
  else if (wall.side === 'west') expectedRotation = 270;

  const projectedElements: ProjectedElevationElement[] = [];

  for (const el of option.elements) {
    if (el.category === 'island' || el.category === 'seating') continue;

    const fp = getElementFootprint(el);
    // Project element center onto wall line (u) and inward normal (d)
    const relX = fp.cx - wall.x1;
    const relY = fp.cy - wall.y1;
    const along = relX * ux + relY * uy;
    const dist = relX * nx + relY * ny;

    // Determine back-face distance to wall
    const halfDepthAlongNormal = Math.abs(nx) > 0.5 ? fp.w / 2 : fp.h / 2;
    const halfSpanAlongWall = Math.abs(ux) > 0.5 ? fp.w / 2 : fp.h / 2;
    const backDist = dist - halfDepthAlongNormal;

    const explicitlyAssigned = el.wallId === wall.id;
    const facingFromWall = el.rotation === expectedRotation;

    if (
      (explicitlyAssigned || (facingFromWall && backDist >= -6 && backDist <= 14)) &&
      along + halfSpanAlongWall > 0 &&
      along - halfSpanAlongWall < wallLen
    ) {
      projectedElements.push({
        element: el,
        x: Math.max(0, along - halfSpanAlongWall),
        w: Math.min(wallLen, along + halfSpanAlongWall) - Math.max(0, along - halfSpanAlongWall),
        bottom: el.elevation,
        h: el.height,
        face: 'front',
        faceConfig: resolveElementFaceConfig(el, 'front'),
        isReturnProfile: false,
        depthFromWall: Math.max(0, backDist),
      });
    } else if (
      !facingFromWall &&
      el.rotation !== ((expectedRotation + 180) % 360) &&
      backDist >= -4 &&
      backDist <= 8 &&
      along + halfSpanAlongWall > 0 &&
      along - halfSpanAlongWall < wallLen
    ) {
      // Side return profile of adjacent perpendicular cabinets touching this wall!
      projectedElements.push({
        element: el,
        x: Math.max(0, along - halfSpanAlongWall),
        w: Math.min(wallLen, along + halfSpanAlongWall) - Math.max(0, along - halfSpanAlongWall),
        bottom: el.elevation,
        h: el.height,
        face: 'front',
        faceConfig: resolveElementFaceConfig(el, 'front'),
        isReturnProfile: true,
        depthFromWall: 0,
      });
    }
  }

  // Sort: return profiles first, then deeper elements, then upper/hood/fixtures in front
  projectedElements.sort((a, b) => {
    if (a.isReturnProfile !== b.isReturnProfile) return a.isReturnProfile ? -1 : 1;
    if (a.element.category === 'fixture' && b.element.category !== 'fixture') return 1;
    if (b.element.category === 'fixture' && a.element.category !== 'fixture') return -1;
    return a.x - b.x;
  });

  // Project openings on this wall
  const effectiveOpenings = getEffectiveOpenings(room, option).filter(
    (o) => o.wallId === wall.id
  );
  const projectedOpenings: ProjectedElevationOpening[] = effectiveOpenings.map((o) => ({
    opening: o,
    x: o.offset,
    w: o.width,
    bottom: o.sillHeight,
    h: o.height,
  }));

  // Project MEP items attached to or near this wall
  const projectedMep: ProjectedElevationMep[] = [];
  for (const m of option.mep) {
    if (m.category === 'lighting' && m.type === 'recessed_light') continue;
    const relX = m.x - wall.x1;
    const relY = m.y - wall.y1;
    const along = relX * ux + relY * uy;
    const dist = Math.abs(relX * nx + relY * ny);
    if ((m.wallId === wall.id || dist <= 18) && along >= 0 && along <= wallLen) {
      projectedMep.push({
        item: m,
        x: along,
        y: m.elevation,
      });
    }
  }

  // Build horizontal dimension chains (primary non-overlapping base runs & overall wall)
  const horizontalDimensions: Array<{ x1: number; x2: number; label?: string; tier: 1 | 2 }> = [];
  const baseCandidates = projectedElements
    .filter(
      (p) =>
        !p.isReturnProfile &&
        p.bottom <= 24 &&
        p.w >= 3 &&
        p.element.category !== 'fixture' &&
        p.element.type !== 'full_mirror'
    )
    .sort((a, b) => a.x - b.x || b.w - a.w || b.h - a.h);

  const acceptedSpans: Array<{ x1: number; x2: number }> = [];
  for (const item of baseCandidates) {
    const x1 = item.x;
    const x2 = item.x + item.w;
    const overlapsExisting = acceptedSpans.some((s) => {
      const overlap = Math.min(s.x2, x2) - Math.max(s.x1, x1);
      return overlap > Math.min(item.w, s.x2 - s.x1) * 0.45;
    });
    if (overlapsExisting) continue;
    acceptedSpans.push({ x1, x2 });
    horizontalDimensions.push({ x1, x2, tier: 1 });
  }
  horizontalDimensions.push({ x1: 0, x2: wallLen, tier: 2 });

  const verticalKeyHeights = [
    { y: 0, label: 'FFL' },
    { y: 36, label: 'CTR' },
    { y: 54, label: 'UPR BTM' },
    { y: 90, label: 'TOP CAB' },
    { y: target.ceilingHeight, label: 'CLG' },
  ];

  return {
    target,
    elements: projectedElements,
    openings: projectedOpenings,
    mep: projectedMep,
    horizontalDimensions,
    verticalKeyHeights,
  };
}

function projectIslandElevation(
  room: RoomShell,
  option: DesignOption,
  target: ElevationViewTarget
): WallElevationData {
  const island = option.elements.find((e) => e.id === target.islandElementId)!;
  const face: 'front' | 'back' = target.islandFace ?? 'front';
  const ohLeft = island.overhang?.left ?? 0;
  const ohRight = island.overhang?.right ?? 0;
  const islFp = getElementFootprint(island);

  // Physical viewing geometry:
  // `faceNormal` points outward from the viewed face toward the viewer.
  // Viewer looks in `-faceNormal`, so viewer's LEFT->RIGHT vector in 2D plan (+X=East, +Y=South)
  // is `rightVec = (faceNormal.dy, -faceNormal.dx)`.
  const faceNormal =
    face === 'front'
      ? islFp.frontDir
      : { dx: -islFp.frontDir.dx, dy: -islFp.frontDir.dy };
  const rightVec = { dx: faceNormal.dy, dy: -faceNormal.dx };
  const viewerLeftOverhang = face === 'front' ? ohLeft : ohRight;

  // Helper: project a plan footprint onto viewer's left->right elevation axis [0 .. target.length]
  const projectFootprintAlong = (fp: Rect): { along: number; span: number } => {
    if (rightVec.dx > 0.5) {
      // Looking North: West -> East (+X)
      const startX = islFp.x - viewerLeftOverhang;
      return { along: fp.x - startX, span: fp.w };
    }
    if (rightVec.dx < -0.5) {
      // Looking South: East -> West (-X)
      const startX = islFp.x + islFp.w + viewerLeftOverhang;
      return { along: startX - (fp.x + fp.w), span: fp.w };
    }
    if (rightVec.dy > 0.5) {
      // Looking East: North -> South (+Y)
      const startY = islFp.y - viewerLeftOverhang;
      return { along: fp.y - startY, span: fp.h };
    }
    // Looking West: South -> North (-Y)
    const startY = islFp.y + islFp.h + viewerLeftOverhang;
    return { along: startY - (fp.y + fp.h), span: fp.h };
  };

  const projectPointAlong = (px: number, py: number): number => {
    if (rightVec.dx > 0.5) return px - (islFp.x - viewerLeftOverhang);
    if (rightVec.dx < -0.5) return islFp.x + islFp.w + viewerLeftOverhang - px;
    if (rightVec.dy > 0.5) return py - (islFp.y - viewerLeftOverhang);
    return islFp.y + islFp.h + viewerLeftOverhang - py;
  };

  const islandProj = projectFootprintAlong(islFp);
  const islandX = islandProj.along;

  const elements: ProjectedElevationElement[] = [
    {
      element: island,
      x: islandX,
      w: island.width,
      bottom: island.elevation,
      h: island.height,
      face,
      faceConfig: resolveElementFaceConfig(island, face),
      isReturnProfile: false,
      depthFromWall: 0,
    },
  ];

  // Include any cabinets/appliances/sinks/stools located on or adjacent to this island
  const expandedIsl: Rect = {
    x: islFp.x - 18,
    y: islFp.y - 18,
    w: islFp.w + 36,
    h: islFp.h + 36,
  };

  const oppositeRot = (island.rotation + 180) % 360;
  for (const el of option.elements) {
    if (el.id === island.id) continue;
    const fp = getElementFootprint(el);
    if (!rectsOverlap(fp, expandedIsl, 0)) continue;
    if (face === 'front' && el.category === 'seating') continue;

    // Show front-facing cabinets/appliances on Work Side, back-facing ones on Seating Side
    if (
      el.category === 'appliance' ||
      el.category === 'base_cabinet' ||
      el.category === 'corner_cabinet'
    ) {
      if (face === 'front' && el.rotation === oppositeRot) continue;
      if (face === 'back' && el.rotation === island.rotation) continue;
    }

    const { along, span } = projectFootprintAlong(fp);
    elements.push({
      element: el,
      x: Math.max(0, Math.min(target.length - span, along)),
      w: span,
      bottom: el.elevation,
      h: el.height,
      face: 'front',
      faceConfig: resolveElementFaceConfig(el, 'front'),
      isReturnProfile: false,
      depthFromWall: 0,
    });
  }

  // Project pendant lights & island MEP items
  const mep: ProjectedElevationMep[] = [];
  for (const m of option.mep) {
    const insideX = m.x >= expandedIsl.x && m.x <= expandedIsl.x + expandedIsl.w;
    const insideY = m.y >= expandedIsl.y && m.y <= expandedIsl.y + expandedIsl.h;
    if (insideX && insideY) {
      const along = projectPointAlong(m.x, m.y);
      mep.push({ item: m, x: Math.max(0, Math.min(target.length, along)), y: m.elevation });
    }
  }

  return {
    target,
    elements,
    openings: [],
    mep,
    horizontalDimensions: [
      { x1: islandX, x2: islandX + island.width, tier: 1 },
      { x1: 0, x2: target.length, tier: 2 },
    ],
    verticalKeyHeights: [
      { y: 0, label: 'FFL' },
      { y: 36, label: 'CTR' },
      { y: 68, label: 'PENDANT' },
      { y: room.ceilingHeight, label: 'CLG' },
    ],
  };
}
