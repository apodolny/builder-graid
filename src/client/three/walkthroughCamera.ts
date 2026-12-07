import { getElementFootprint } from '@shared/geometry';
import type { KitchenElement } from '@shared/schema';
import { IN_TO_FT, type ObstacleBox2D } from './buildKitchenScene';

export type WalkPosture = 'stand' | 'sit' | 'stool';

export const DEFAULT_STANDING_EYE_IN = 66; // 5'-6" standing eye level (~5'-10" person)
export const MIN_EYE_HEIGHT_IN = 30; // 2'-6" low seat / child / crouch eye level
export const MAX_EYE_HEIGHT_IN = 84; // 7'-0" tall standing / elevated vantage
export const DINING_SIT_OFFSET_IN = 22; // 66" -> 44" (3'-8") dining chair eye level
export const STOOL_SIT_OFFSET_IN = 15; // 66" -> 51" (4'-3") counter stool eye level
export const PLAYER_RADIUS_FT = 0.72;

export function clampEyeHeightIn(inches: number, ceilingHeightIn = 96): number {
  const maxAllowed = Math.max(MIN_EYE_HEIGHT_IN + 6, Math.min(MAX_EYE_HEIGHT_IN, ceilingHeightIn - 6));
  return Math.max(MIN_EYE_HEIGHT_IN, Math.min(maxAllowed, Math.round(inches)));
}

export function deriveSeatedEyeHeights(
  standingEyeIn: number,
  ceilingHeightIn = 96
): { sit: number; stool: number } {
  return {
    sit: clampEyeHeightIn(standingEyeIn - DINING_SIT_OFFSET_IN, ceilingHeightIn),
    stool: clampEyeHeightIn(standingEyeIn - STOOL_SIT_OFFSET_IN, ceilingHeightIn),
  };
}

export function collidesWithObstacles(
  x: number,
  z: number,
  obstacles: ObstacleBox2D[],
  roomW: number,
  roomD: number
): boolean {
  const wallPad = 0.85;
  if (x < wallPad || x > roomW - wallPad || z < wallPad || z > roomD - wallPad) {
    return true;
  }
  for (const box of obstacles) {
    if (
      x + PLAYER_RADIUS_FT > box.minX &&
      x - PLAYER_RADIUS_FT < box.maxX &&
      z + PLAYER_RADIUS_FT > box.minZ &&
      z - PLAYER_RADIUS_FT < box.maxZ
    ) {
      return true;
    }
  }
  return false;
}

export function findSafeWalkSpot(
  preferredX: number,
  preferredZ: number,
  obstacles: ObstacleBox2D[],
  roomW: number,
  roomD: number
): { x: number; z: number } {
  const clampX = (v: number) => Math.max(1.0, Math.min(roomW - 1.0, v));
  const clampZ = (v: number) => Math.max(1.0, Math.min(roomD - 1.0, v));

  const px = clampX(preferredX);
  const pz = clampZ(preferredZ);
  if (!collidesWithObstacles(px, pz, obstacles, roomW, roomD)) {
    return { x: px, z: pz };
  }

  // Spiral search for nearest collision-free point
  for (let radius = 0.25; radius <= 8; radius += 0.25) {
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
      const cx = clampX(px + Math.cos(angle) * radius);
      const cz = clampZ(pz + Math.sin(angle) * radius);
      if (!collidesWithObstacles(cx, cz, obstacles, roomW, roomD)) {
        return { x: cx, z: cz };
      }
    }
  }
  return { x: roomW / 2, z: roomD / 2 };
}

export interface SeatCameraPose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  posture: 'sit' | 'stool';
}

/**
 * Compute a realistic, collision-free seated walkthrough camera pose for a
 * dining chair, dining bench, or bar stool, facing the associated table/island.
 */
export function computeSeatCameraPose(
  seat: KitchenElement,
  allElements: KitchenElement[],
  obstacles: ObstacleBox2D[],
  roomW: number,
  roomD: number,
  eyeHeightIn: number
): SeatCameraPose {
  const fp = getElementFootprint(seat);
  const posture: 'sit' | 'stool' = seat.type === 'bar_stool' ? 'stool' : 'sit';

  // Determine facing direction: prefer nearby table (for chairs/benches) or island (for stools)
  const preferredTargets = allElements.filter((el) =>
    posture === 'stool' ? el.category === 'island' : el.category === 'furniture'
  );
  let nearestTarget: KitchenElement | null = null;
  let nearestDist = Infinity;
  for (const t of preferredTargets) {
    const tfp = getElementFootprint(t);
    const dist = Math.hypot(tfp.cx - fp.cx, tfp.cy - fp.cy);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestTarget = t;
    }
  }

  let dirX = fp.frontDir.dx;
  let dirZ = fp.frontDir.dy;
  let lookX = (fp.cx + dirX * 36) * IN_TO_FT;
  let lookZ = (fp.cy + dirZ * 36) * IN_TO_FT;
  let lookY = (posture === 'stool' ? 38 : 34) * IN_TO_FT;

  if (nearestTarget && nearestDist <= 72) {
    const tfp = getElementFootprint(nearestTarget);
    lookX = tfp.cx * IN_TO_FT;
    lookZ = tfp.cy * IN_TO_FT;
    lookY = (nearestTarget.height + 4) * IN_TO_FT;
    const vx = tfp.cx - fp.cx;
    const vz = tfp.cy - fp.cy;
    const len = Math.hypot(vx, vz) || 1;
    // For stools & benches, face the nearby island/table directly; for chairs keep frontDir if aligned
    if (seat.type !== 'dining_chair' || vx * dirX + vz * dirZ > 0) {
      dirX = vx / len;
      dirZ = vz / len;
    }
  }

  // Place seated eyes near the back third of the seat cushion (natural seated head position)
  // and step back along -dir if tucked tightly under a table/island so collision never traps movement.
  const baseX = fp.cx * IN_TO_FT;
  const baseZ = fp.cy * IN_TO_FT;
  let seatPos: { x: number; z: number } | null = null;
  for (const backOffsetIn of [4, 6, 8, 10, 12, 15]) {
    const cx = Math.max(1.0, Math.min(roomW - 1.0, baseX - dirX * backOffsetIn * IN_TO_FT));
    const cz = Math.max(1.0, Math.min(roomD - 1.0, baseZ - dirZ * backOffsetIn * IN_TO_FT));
    if (!collidesWithObstacles(cx, cz, obstacles, roomW, roomD)) {
      seatPos = { x: cx, z: cz };
      break;
    }
  }
  const safe = seatPos ?? findSafeWalkSpot(baseX - dirX * 0.5, baseZ - dirZ * 0.5, obstacles, roomW, roomD);

  const dx = lookX - safe.x;
  const dz = lookZ - safe.z;
  const horiz = Math.hypot(dx, dz) || 1;
  const yaw = Math.atan2(-dx, -dz);
  const eyeFt = eyeHeightIn * IN_TO_FT;
  const pitch = Math.max(-0.45, Math.min(0.25, Math.atan2(lookY - eyeFt, horiz)));

  return {
    x: safe.x,
    z: safe.z,
    yaw,
    pitch,
    posture,
  };
}

export interface LabelAnchor3D {
  x: number;
  y: number;
  z: number;
}

/**
 * Compute a clean 3D anchor point (in feet) for a floating cabinet purpose label.
 * Biased slightly toward the element's front face and separated vertically by category
 * so stacked base + upper cabinets never overlap each other.
 */
export function computeElementLabelAnchor3D(el: KitchenElement): LabelAnchor3D {
  const fp = getElementFootprint(el);
  const frontBiasIn =
    el.category === 'island' || el.category === 'furniture'
      ? Math.min(8, el.depth * 0.28)
      : el.depth * 0.48;

  const anchorXIn = fp.cx + fp.frontDir.dx * frontBiasIn;
  const anchorZIn = fp.cy + fp.frontDir.dy * frontBiasIn;

  let anchorYIn: number;
  if (el.category === 'upper_cabinet' || el.category === 'shelf') {
    // Center-upper front of upper cabinet so it stays clear of base labels below
    anchorYIn = el.elevation + el.height * 0.56;
  } else if (el.category === 'tall_cabinet') {
    // Comfortable standing eye height on tall towers / pantries
    anchorYIn = el.elevation + Math.min(el.height * 0.72, 64);
  } else if (el.category === 'island' || el.category === 'furniture') {
    // Hover neatly right above tabletop / island counter
    anchorYIn = el.elevation + el.height + 3;
  } else {
    // Base cabinets & appliances: float over upper front drawer/door zone
    anchorYIn = el.elevation + Math.min(el.height * 0.78, Math.max(el.height - 4, el.height * 0.5));
  }

  return {
    x: anchorXIn * IN_TO_FT,
    y: anchorYIn * IN_TO_FT,
    z: anchorZIn * IN_TO_FT,
  };
}

export interface JoystickState {
  /** Normalized strafe axis: -1 (left) to +1 (right), deadzone applied */
  strafe: number;
  /** Normalized forward axis: -1 (backward) to +1 (forward/up), deadzone applied */
  forward: number;
  /** Clamped visual knob offset X in px */
  knobX: number;
  /** Clamped visual knob offset Y in px */
  knobY: number;
}

/**
 * Convert pointer offset (dx, dy in px from joystick center) into clamped visual knob coordinates
 * and smooth deadzoned analog movement axes (forward = -dy, strafe = +dx).
 */
export function computeJoystickVector(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone = 0.12
): JoystickState {
  const safeMax = Math.max(1, maxRadius);
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    return { strafe: 0, forward: 0, knobX: 0, knobY: 0 };
  }
  const clampedDist = Math.min(dist, safeMax);
  const ux = dx / dist;
  const uy = dy / dist;
  const knobX = ux * clampedDist;
  const knobY = uy * clampedDist;

  const normMag = clampedDist / safeMax;
  if (normMag <= deadzone) {
    return { strafe: 0, forward: 0, knobX, knobY };
  }
  // Smoothly rescale [deadzone..1] -> [0..1] so walking starts gently right past the deadzone
  const scaledMag = (normMag - deadzone) / (1 - deadzone);
  return {
    strafe: ux * scaledMag,
    forward: -uy * scaledMag,
    knobX,
    knobY,
  };
}
