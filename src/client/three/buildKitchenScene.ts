import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import {
  computeFrontSegments,
  getEffectiveOpenings,
  getEffectiveWalls,
  getElementFootprint,
  getWallLength,
  isBlankPanelElement,
  isCountertopOnlyElement,
  isFloatingShelfElement,
  isGroundSurfaceElement,
  isOverheadExteriorElement,
  resolveElementFaceConfig,
} from '@shared/geometry';
import {
  buildClosetElement3D,
  buildExteriorElement3D,
  makeCedarFenceTexture,
  makeDeckTexture,
  makeGravelTexture,
  makeLawnTexture,
  makePaverTexture,
  makeWaterTexture,
} from './buildSpaceElements';
import type {
  CustomModelSpec,
  DesignOption,
  DoorStyle,
  KitchenElement,
  MaterialSpec,
  Opening,
  Project,
  SurfacePattern,
  Wall,
} from '@shared/schema';

export const IN_TO_FT = 1 / 12;

export type RenderStyle3D = 'realistic' | 'ultra' | 'clay';
export type LightingMood3D = 'daylight' | 'evening';
export type DoorStateOverride3D = 'auto' | 'open' | 'closed';

export interface CutawayWallRef {
  wallId: string;
  side: Wall['side'];
  group: THREE.Group;
  attachedGroups: THREE.Group[];
  /** Outward unit normal pointing AWAY from the room center */
  outwardNormal: THREE.Vector3;
}

export interface ObstacleBox2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CustomModelSlot {
  elementId: string;
  group: THREE.Group;
  placeholder: THREE.Group;
  spec: CustomModelSpec;
  widthFt: number;
  heightFt: number;
  depthFt: number;
}

export interface BuiltKitchenScene {
  root: THREE.Group;
  cutawayWalls: CutawayWallRef[];
  ceilingGroup: THREE.Group;
  mepLightingGroup: THREE.Group;
  selectableMeshes: THREE.Object3D[];
  customModelSlots: CustomModelSlot[];
  ambientLight: THREE.AmbientLight;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  mepLights: THREE.PointLight[];
  obstacles: ObstacleBox2D[];
  roomCenter: THREE.Vector3;
  roomSizeFt: { width: number; depth: number; height: number };
  dispose: () => void;
}

// ==================== PROCEDURAL CANVAS TEXTURES ====================

function createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function makeWoodTexture(
  baseHex: string,
  grainHex: string,
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = grainHex;
  ctx.globalAlpha = 0.2;
  for (let i = 0; i < 72; i++) {
    ctx.lineWidth = 0.7 + (i % 3) * 0.55;
    ctx.beginPath();
    const x = (i / 72) * 256;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + Math.sin(i * 0.8) * 2.5, 85, x - Math.cos(i * 0.6) * 2.5, 170, x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(scale, scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorPlankTexture(
  baseHex: string,
  seamHex: string,
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(512, 512);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  const base = new THREE.Color(baseHex);
  const tones = [-0.04, -0.02, 0, 0.02, 0.035].map((delta) => {
    const c = base.clone().offsetHSL(0, 0, delta);
    return `#${c.getHexString()}`;
  });
  const plankH = 64;

  ctx.fillStyle = tones[2];
  ctx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 8; row++) {
    const offset = (row % 3) * 140;
    for (let col = -2; col < 4; col++) {
      const x = col * 256 + offset;
      const y = row * plankH;
      const idx = (((row * 3 + col) % tones.length) + tones.length) % tones.length;
      ctx.fillStyle = tones[idx];
      ctx.fillRect(x, y, 256, plankH);

      ctx.strokeStyle = seamHex;
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        ctx.moveTo(x, y + g * 10 + 4);
        ctx.lineTo(x + 256, y + g * 10 + 6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.strokeStyle = seamHex;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x, y, 256, plankH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5 * scale, 3.5 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHerringboneTexture(
  baseHex: string,
  groutHex: string,
  repeatX = 4,
  repeatY = 4
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  const base = new THREE.Color(baseHex);
  const alt = base.clone().offsetHSL(0, 0, -0.03);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);

  const step = 32;
  ctx.strokeStyle = groutHex;
  ctx.lineWidth = 1.6;
  for (let y = -256; y < 512; y += step) {
    for (let x = -256; x < 512; x += step * 2) {
      const isAlt = ((Math.floor(x / step) + Math.floor(y / step)) & 1) === 0;
      ctx.fillStyle = isAlt ? `#${base.getHexString()}` : `#${alt.getHexString()}`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + step, y + step);
      ctx.lineTo(x + step, y + step * 2);
      ctx.lineTo(x, y + step);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isAlt ? `#${alt.getHexString()}` : `#${base.getHexString()}`;
      ctx.beginPath();
      ctx.moveTo(x + step, y + step);
      ctx.lineTo(x + step * 2, y);
      ctx.lineTo(x + step * 2, y + step);
      ctx.lineTo(x + step, y + step * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTerrazzoTexture(
  baseHex: string,
  fleckHex: string,
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const colors = [fleckHex, '#9ca3af', '#c2a88c', '#64748b', '#e5ded3'];
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 2 + rand() * 6;
    ctx.moveTo(x + r, y);
    for (let k = 1; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.lineTo(x + Math.cos(a) * r * (0.6 + rand() * 0.6), y + Math.sin(a) * r * (0.6 + rand() * 0.6));
    }
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3 * scale, 3 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneTexture(
  baseHex: string,
  veinHex: string,
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = veinHex;
  ctx.globalAlpha = 0.18;
  for (let i = 0; i < 16; i++) {
    ctx.lineWidth = 0.6 + (i % 4) * 0.65;
    ctx.beginPath();
    const startY = (i * 21) % 256;
    ctx.moveTo(0, startY);
    ctx.bezierCurveTo(
      70,
      startY + Math.sin(i * 1.7) * 28,
      170,
      startY - Math.cos(i * 1.3) * 24,
      256,
      (startY + 38) % 256
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2 * scale, 2 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTileTexture(
  baseHex: string,
  groutHex: string,
  kind: 'zellige' | 'subway' | 'square' | 'slate',
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  const base = new THREE.Color(baseHex);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const rows = kind === 'slate' ? 2 : kind === 'square' ? 4 : kind === 'zellige' ? 6 : 8;
  const cols = kind === 'slate' ? 2 : kind === 'square' ? 4 : kind === 'zellige' ? 6 : 4;
  const rh = 256 / rows;
  const cw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const off = kind === 'subway' ? (r % 2) * (cw / 2) : 0;
    for (let c = -1; c <= cols; c++) {
      const jitter = kind === 'zellige' ? (((r * 7 + c * 13) % 5) - 2) * 0.015 : ((r + c) % 2) * 0.008;
      const tileCol = base.clone().offsetHSL(0, 0, jitter);
      ctx.fillStyle = `#${tileCol.getHexString()}`;
      ctx.fillRect(c * cw + off, r * rh, cw, rh);
      ctx.strokeStyle = groutHex;
      ctx.lineWidth = kind === 'slate' ? 2.4 : 1.8;
      ctx.strokeRect(c * cw + off, r * rh, cw, rh);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const repX = kind === 'slate' ? 4 * scale : 5 * scale;
  const repY = kind === 'slate' ? 4 * scale : 1.6 * scale;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeReededGlassTexture(): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;

  const flutes = 24;
  const fw = 256 / flutes;
  for (let i = 0; i < flutes; i++) {
    const grad = ctx.createLinearGradient(i * fw, 0, (i + 1) * fw, 0);
    grad.addColorStop(0, '#c8d6df');
    grad.addColorStop(0.28, '#f8fafc');
    grad.addColorStop(0.55, '#dce7ee');
    grad.addColorStop(0.85, '#eef4f8');
    grad.addColorStop(1, '#b6c6d1');
    ctx.fillStyle = grad;
    ctx.fillRect(i * fw, 0, fw, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ==================== MATERIAL RESOLUTION ====================

interface ResolvedSurfaceSpecs {
  baseCabinets: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  upperCabinets: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  tallCabinets: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  island: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  shelves: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  toeKicks: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  countertops: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  islandCountertop: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  backsplash: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  floor: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  walls: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
  hardware: Required<Pick<MaterialSpec, 'color' | 'secondaryColor' | 'pattern' | 'roughness' | 'metalness' | 'tileScale'>>;
}

type FullMaterialSpec = ResolvedSurfaceSpecs['baseCabinets'];

function parseCabinetTextSpec(text: string): FullMaterialSpec {
  const t = text.toLowerCase();
  if (t.includes('walnut') || t.includes('espresso')) {
    return { color: '#6f523b', secondaryColor: '#3d2817', pattern: 'wood_walnut', roughness: 0.52, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('maple')) {
    return { color: '#e2cba5', secondaryColor: '#b89668', pattern: 'wood_maple', roughness: 0.5, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('ash')) {
    return { color: '#d8cbb8', secondaryColor: '#a6967f', pattern: 'wood_ash', roughness: 0.54, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('oak')) {
    return { color: '#caa77b', secondaryColor: '#8d6b43', pattern: 'wood_oak', roughness: 0.54, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('sage') || t.includes('green')) {
    return { color: '#7f9382', secondaryColor: '#5b6e5e', pattern: 'solid', roughness: 0.44, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('navy') || t.includes('blue')) {
    return { color: '#34495e', secondaryColor: '#1f2e3d', pattern: 'solid', roughness: 0.44, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('charcoal') || t.includes('black')) {
    return { color: '#333840', secondaryColor: '#1e2228', pattern: 'solid', roughness: 0.44, metalness: 0.04, tileScale: 1 };
  }
  if (t.includes('white') || t.includes('alabaster') || t.includes('ivory')) {
    return { color: '#f3efe6', secondaryColor: '#d6d0c4', pattern: 'solid', roughness: 0.42, metalness: 0.04, tileScale: 1 };
  }
  return { color: '#caa77b', secondaryColor: '#8d6b43', pattern: 'wood_oak', roughness: 0.54, metalness: 0.04, tileScale: 1 };
}

function mergeSpec(base: FullMaterialSpec, override?: MaterialSpec): FullMaterialSpec {
  if (!override) return { ...base };
  const pattern = override.pattern ?? base.pattern;
  // Provide natural default secondary colors when pattern switches
  let defaultSecondary = base.secondaryColor;
  if (override.pattern && !override.secondaryColor) {
    if (pattern.startsWith('wood_')) defaultSecondary = '#7c5d3a';
    else if (pattern.startsWith('tile_')) defaultSecondary = '#d6cfc4';
    else if (pattern.startsWith('stone_')) defaultSecondary = '#b5a998';
    else if (pattern.startsWith('floor_')) defaultSecondary = '#7f6241';
  }
  return {
    color: override.color ?? base.color,
    secondaryColor: override.secondaryColor ?? defaultSecondary,
    pattern,
    roughness: override.roughness ?? base.roughness,
    metalness: override.metalness ?? base.metalness,
    tileScale: override.tileScale ?? base.tileScale,
  };
}

export function resolveOptionMaterials(option: DesignOption): ResolvedSurfaceSpecs {
  const pal = option.finishPalette;
  const cabText = pal.cabinetColor || 'Rift-Cut White Oak';
  const hasTwoToneSplit = cabText.includes('/');
  const [firstTone, secondTone] = hasTwoToneSplit ? cabText.split('/') : [cabText, cabText];

  const defaultBase = parseCabinetTextSpec(firstTone);
  // IMPORTANT: Uppers match base cabinets unless the text explicitly defines a "/" two-tone split
  // OR explicit `materials.upperCabinets` is provided!
  const defaultUpper = hasTwoToneSplit ? parseCabinetTextSpec(secondTone) : { ...defaultBase };

  const ctText = (pal.countertopMaterial || '').toLowerCase();
  const defaultCounter: FullMaterialSpec = ctText.includes('soapstone') || ctText.includes('dark')
    ? { color: '#3b3e42', secondaryColor: '#676d75', pattern: 'stone_soapstone', roughness: 0.34, metalness: 0.06, tileScale: 1 }
    : ctText.includes('marble')
      ? { color: '#f5f4f0', secondaryColor: '#9ca3af', pattern: 'stone_marble', roughness: 0.22, metalness: 0.06, tileScale: 1 }
      : ctText.includes('concrete')
        ? { color: '#b5b2aa', secondaryColor: '#8d8a82', pattern: 'stone_concrete', roughness: 0.55, metalness: 0.04, tileScale: 1 }
        : { color: '#f3efe6', secondaryColor: '#c0b29d', pattern: 'stone_quartzite', roughness: 0.25, metalness: 0.06, tileScale: 1 };

  const bsText = (pal.backsplashMaterial || '').toLowerCase();
  const bsPattern: SurfacePattern = bsText.includes('herringbone')
    ? 'tile_herringbone'
    : bsText.includes('subway')
      ? 'tile_subway'
      : bsText.includes('square')
        ? 'tile_square'
        : bsText.includes('slab')
          ? 'tile_slab'
          : 'tile_zellige';
  const defaultBacksplash: FullMaterialSpec = {
    color: '#f5f1e8',
    secondaryColor: '#d4ccc0',
    pattern: bsPattern,
    roughness: 0.32,
    metalness: 0.05,
    tileScale: 1,
  };

  const hwText = (pal.hardwareFinish || '').toLowerCase();
  const defaultHardware: FullMaterialSpec = hwText.includes('black') || hwText.includes('bronze')
    ? { color: '#22262c', secondaryColor: '#111317', pattern: 'metal_black', roughness: 0.35, metalness: 0.85, tileScale: 1 }
    : hwText.includes('nickel') || hwText.includes('chrome') || hwText.includes('steel')
      ? { color: '#c7cdd4', secondaryColor: '#9aa2ad', pattern: 'metal_nickel', roughness: 0.26, metalness: 0.88, tileScale: 1 }
      : { color: '#c5a048', secondaryColor: '#997a2d', pattern: 'metal_brass', roughness: 0.28, metalness: 0.85, tileScale: 1 };

  const defaultFloor: FullMaterialSpec = {
    color: '#c6a77f',
    secondaryColor: '#856744',
    pattern: 'floor_oak_plank',
    roughness: 0.56,
    metalness: 0.04,
    tileScale: 1,
  };

  const defaultWalls: FullMaterialSpec = {
    color: '#f5f2eb',
    secondaryColor: '#e5e0d5',
    pattern: 'solid',
    roughness: 0.9,
    metalness: 0,
    tileScale: 1,
  };

  const m = pal.materials;
  const baseCabinets = mergeSpec(defaultBase, m?.baseCabinets);
  const upperCabinets = mergeSpec(defaultUpper, m?.upperCabinets);
  const tallCabinets = mergeSpec(baseCabinets, m?.tallCabinets);
  const island = mergeSpec(baseCabinets, m?.island);
  const shelves = mergeSpec(baseCabinets, m?.shelves);
  const toeKicks = mergeSpec(
    m?.toeKicks ? baseCabinets : { ...baseCabinets, color: new THREE.Color(baseCabinets.color).multiplyScalar(0.84).getStyle() },
    m?.toeKicks
  );
  const countertops = mergeSpec(defaultCounter, m?.countertops);
  const islandCountertop = mergeSpec(countertops, m?.islandCountertop);
  const backsplash = mergeSpec(defaultBacksplash, m?.backsplash);
  const floor = mergeSpec(defaultFloor, m?.floor);
  const walls = mergeSpec(defaultWalls, m?.walls);
  const hardware = mergeSpec(defaultHardware, m?.hardware);

  return {
    baseCabinets,
    upperCabinets,
    tallCabinets,
    island,
    shelves,
    toeKicks,
    countertops,
    islandCountertop,
    backsplash,
    floor,
    walls,
    hardware,
  };
}

function createStandardMaterial(
  spec: FullMaterialSpec,
  textures: THREE.Texture[],
  materials: THREE.Material[]
): THREE.MeshStandardMaterial {
  let map: THREE.CanvasTexture | undefined;
  const p = spec.pattern;

  if (p === 'wood_oak' || p === 'wood_walnut' || p === 'wood_maple' || p === 'wood_ash') {
    map = makeWoodTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (
    p === 'stone_quartzite' ||
    p === 'stone_marble' ||
    p === 'stone_soapstone' ||
    p === 'stone_concrete' ||
    p === 'tile_slab'
  ) {
    map = makeStoneTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'tile_zellige') {
    map = makeTileTexture(spec.color, spec.secondaryColor, 'zellige', spec.tileScale);
  } else if (p === 'tile_subway') {
    map = makeTileTexture(spec.color, spec.secondaryColor, 'subway', spec.tileScale);
  } else if (p === 'tile_square') {
    map = makeTileTexture(spec.color, spec.secondaryColor, 'square', spec.tileScale);
  } else if (p === 'tile_herringbone') {
    map = makeHerringboneTexture(spec.color, spec.secondaryColor, 5 * spec.tileScale, 2 * spec.tileScale);
  } else if (p === 'floor_oak_plank' || p === 'floor_walnut_plank') {
    map = makeFloorPlankTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'floor_herringbone') {
    map = makeHerringboneTexture(spec.color, spec.secondaryColor, 5 * spec.tileScale, 5 * spec.tileScale);
  } else if (p === 'floor_terrazzo') {
    map = makeTerrazzoTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'floor_slate') {
    map = makeTileTexture(spec.color, spec.secondaryColor, 'slate', spec.tileScale);
  } else if (p === 'floor_lawn') {
    map = makeLawnTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'floor_pavers') {
    map = makePaverTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'floor_gravel') {
    map = makeGravelTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'floor_deck') {
    map = makeDeckTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'exterior_cedar') {
    map = makeCedarFenceTexture(spec.color, spec.secondaryColor, spec.tileScale);
  } else if (p === 'water_pool') {
    map = makeWaterTexture(spec.color, spec.tileScale);
  }

  if (map) textures.push(map);
  const bumpScale = !map
    ? 0
    : p.startsWith('tile_') || p === 'floor_herringbone' || p === 'floor_slate' || p === 'floor_pavers'
      ? 0.022
      : p.startsWith('wood_') || p === 'floor_oak_plank' || p === 'floor_walnut_plank' || p === 'floor_deck' || p === 'exterior_cedar'
        ? 0.014
        : 0.01;
  const envMapIntensity =
    spec.metalness >= 0.5
      ? 1.0
      : p.startsWith('stone_') || p.startsWith('tile_')
        ? 0.38
        : p.startsWith('wood_') || p === 'floor_oak_plank' || p === 'floor_walnut_plank' || p === 'floor_herringbone' || p === 'floor_deck' || p === 'exterior_cedar'
          ? 0.22
          : 0.12;

  const mat = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : spec.color,
    ...(map ? { map, bumpMap: map, bumpScale } : {}),
    roughness: spec.roughness,
    metalness: spec.metalness,
    envMapIntensity,
  });
  materials.push(mat);
  return mat;
}

interface MaterialBank {
  specs: ResolvedSurfaceSpecs;
  wall: THREE.MeshStandardMaterial;
  wallTrim: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  backsplash: THREE.MeshStandardMaterial;
  baseCabinet: THREE.MeshStandardMaterial;
  upperCabinet: THREE.MeshStandardMaterial;
  tallCabinet: THREE.MeshStandardMaterial;
  islandCabinet: THREE.MeshStandardMaterial;
  shelf: THREE.MeshStandardMaterial;
  toeKick: THREE.MeshStandardMaterial;
  countertop: THREE.MeshStandardMaterial;
  islandCountertop: THREE.MeshStandardMaterial;
  cabinetInterior: THREE.MeshStandardMaterial;
  stainless: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshStandardMaterial;
  clearDoorGlass: THREE.MeshPhysicalMaterial;
  reededDoorGlass: THREE.MeshPhysicalMaterial;
  windowGlass: THREE.MeshPhysicalMaterial;
  hardware: THREE.MeshStandardMaterial;
  stoolSeat: THREE.MeshStandardMaterial;
  stoolLeg: THREE.MeshStandardMaterial;
  lightGlow: THREE.MeshStandardMaterial;
  edgeLine: THREE.LineBasicMaterial;
  textures: THREE.Texture[];
  materials: THREE.Material[];
  makeCustomMaterial: (override: MaterialSpec, fallback: FullMaterialSpec) => THREE.MeshStandardMaterial;
}

function createMaterialBank(option: DesignOption, style: RenderStyle3D): MaterialBank {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const specs = resolveOptionMaterials(option);

  const edgeLine = track(
    new THREE.LineBasicMaterial({
      color: style === 'clay' ? 0x334155 : 0x475569,
      transparent: true,
      opacity: style === 'clay' ? 0.65 : 0.16,
    })
  );

  const reededTex = makeReededGlassTexture();
  if (reededTex) textures.push(reededTex);

  const clearDoorGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f2f8,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.05,
    })
  );

  const reededDoorGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f8fa,
      ...(reededTex ? { map: reededTex } : {}),
      transparent: true,
      opacity: 0.56,
      roughness: 0.22,
      metalness: 0.06,
    })
  );

  if (style === 'clay') {
    const clayMat = (hex: number, rough = 0.88) =>
      track(new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0 }));
    const clayDefault = clayMat(0xe4e0d5);
    return {
      specs,
      wall: clayMat(0xf4f2ec, 0.92),
      wallTrim: clayMat(0xe6e2d8, 0.9),
      floor: clayMat(0xe9e6de, 0.95),
      ceiling: clayMat(0xfaf9f5, 0.95),
      backsplash: clayMat(0xeeebe3, 0.9),
      baseCabinet: clayDefault,
      upperCabinet: clayMat(0xedeae1),
      tallCabinet: clayMat(0xe2ddd2),
      islandCabinet: clayMat(0xdcd6c8),
      shelf: clayMat(0xd8d1c2),
      toeKick: clayMat(0xc9c3b6, 0.92),
      countertop: clayMat(0xf7f5f0, 0.72),
      islandCountertop: clayMat(0xf7f5f0, 0.72),
      cabinetInterior: clayMat(0xd4cfc4, 0.92),
      stainless: clayMat(0xd2d6dc, 0.65),
      darkGlass: clayMat(0x94a3b8, 0.5),
      clearDoorGlass,
      reededDoorGlass,
      windowGlass: track(
        new THREE.MeshPhysicalMaterial({
          color: 0xdbeafe,
          transparent: true,
          opacity: 0.28,
          roughness: 0.15,
        })
      ),
      hardware: clayMat(0x64748b, 0.5),
      stoolSeat: clayMat(0xe5e0d5, 0.85),
      stoolLeg: clayMat(0x94a3b8, 0.7),
      lightGlow: track(
        new THREE.MeshStandardMaterial({
          color: 0xfff8e7,
          emissive: 0xffd79a,
          emissiveIntensity: 1.4,
          roughness: 0.2,
        })
      ),
      edgeLine,
      textures,
      materials,
      makeCustomMaterial: () => clayDefault,
    };
  }

  return {
    specs,
    wall: createStandardMaterial(specs.walls, textures, materials),
    wallTrim: track(new THREE.MeshStandardMaterial({ color: 0xfaf8f5, roughness: 0.65, envMapIntensity: 0.12 })),
    floor: createStandardMaterial(specs.floor, textures, materials),
    ceiling: track(new THREE.MeshStandardMaterial({ color: 0xfaf9f6, roughness: 0.95, envMapIntensity: 0.1 })),
    backsplash: createStandardMaterial(specs.backsplash, textures, materials),
    baseCabinet: createStandardMaterial(specs.baseCabinets, textures, materials),
    upperCabinet: createStandardMaterial(specs.upperCabinets, textures, materials),
    tallCabinet: createStandardMaterial(specs.tallCabinets, textures, materials),
    islandCabinet: createStandardMaterial(specs.island, textures, materials),
    shelf: createStandardMaterial(specs.shelves, textures, materials),
    toeKick: createStandardMaterial(specs.toeKicks, textures, materials),
    countertop: createStandardMaterial(specs.countertops, textures, materials),
    islandCountertop: createStandardMaterial(specs.islandCountertop, textures, materials),
    cabinetInterior: track(new THREE.MeshStandardMaterial({ color: 0xdccbb2, roughness: 0.72, envMapIntensity: 0.15 })),
    stainless: track(
      new THREE.MeshStandardMaterial({
        color: 0xd4dae0,
        roughness: 0.24,
        metalness: 0.84,
        envMapIntensity: 1.15,
      })
    ),
    darkGlass: track(
      new THREE.MeshStandardMaterial({
        color: 0x161a20,
        roughness: 0.1,
        metalness: 0.45,
        envMapIntensity: 0.95,
      })
    ),
    clearDoorGlass,
    reededDoorGlass,
    windowGlass: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xcbe8ff,
        transparent: true,
        opacity: 0.32,
        roughness: 0.08,
        metalness: 0.05,
      })
    ),
    hardware: createStandardMaterial(specs.hardware, textures, materials),
    stoolSeat: track(new THREE.MeshStandardMaterial({ color: 0x9c7651, roughness: 0.6 })),
    stoolLeg: track(
      new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.45, metalness: 0.5 })
    ),
    lightGlow: track(
      new THREE.MeshStandardMaterial({
        color: 0xfff8e7,
        emissive: 0xffd28a,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      })
    ),
    edgeLine,
    textures,
    materials,
    makeCustomMaterial: (override, fallback) =>
      createStandardMaterial(mergeSpec(fallback, override), textures, materials),
  };
}

function makeBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  edgeMat: THREE.LineBasicMaterial,
  addEdges: boolean,
  castShadow = true
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  if (addEdges) {
    const edges = new THREE.EdgesGeometry(geo, 22);
    const lines = new THREE.LineSegments(edges, edgeMat);
    mesh.add(lines);
  }
  return mesh;
}

function isAppliancePanelReady(el: KitchenElement, option: DesignOption): boolean {
  if (el.panelReady !== undefined) return el.panelReady;
  const text = `${el.name} ${el.notes ?? ''}`.toLowerCase();
  if (text.includes('panel-ready') || text.includes('panel ready') || text.includes('integrated')) {
    return true;
  }
  const palText = (option.finishPalette.cabinetColor || '').toLowerCase();
  if (
    (el.type === 'refrigerator' || el.type === 'dishwasher') &&
    (palText.includes('matching appliance panel') || palText.includes('panel-ready'))
  ) {
    return true;
  }
  return false;
}

// ==================== WALLS WITH REAL OPENINGS ====================

function buildWallWithOpenings(
  wall: Wall,
  openings: Opening[],
  bank: MaterialBank,
  addEdges: boolean,
  roomCenter: THREE.Vector3,
  isExteriorYard = false,
  style: RenderStyle3D = 'realistic'
): CutawayWallRef {
  const group = new THREE.Group();
  const lenIn = getWallLength(wall);
  const len = lenIn * IN_TO_FT;
  const h = (wall.height || 96) * IN_TO_FT;
  const t = (wall.thickness || 4.5) * IN_TO_FT;

  // In Exterior / Yard projects, render non-North perimeter boundaries (or <= 78" walls) as cedar privacy fences!
  const isFenceWall = isExteriorYard && (wall.side !== 'north' || wall.height <= 78);
  let wallMat: THREE.Material = bank.wall;
  if (isFenceWall && style !== 'clay') {
    const tex = makeCedarFenceTexture('#b47a4c', '#4a2b14', Math.max(1, len / 12));
    if (tex) bank.textures.push(tex);
    const fenceMat = new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xb47a4c,
      map: tex,
      roughness: 0.74,
    });
    bank.materials.push(fenceMat);
    wallMat = fenceMat;
  }

  const angle = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
  const ux = (wall.x2 - wall.x1) / (lenIn || 1);
  const uy = (wall.y2 - wall.y1) / (lenIn || 1);
  const outX = uy;
  const outZ = -ux;

  group.position.set(
    wall.x1 * IN_TO_FT + outX * (t / 2),
    0,
    wall.y1 * IN_TO_FT + outZ * (t / 2)
  );
  group.rotation.y = -angle;

  const wallOpenings = openings
    .filter((o) => o.wallId === wall.id)
    .sort((a, b) => a.offset - b.offset);

  let cursor = 0;
  for (const op of wallOpenings) {
    const oStart = Math.max(cursor, op.offset * IN_TO_FT);
    const oW = Math.min(len - oStart, op.width * IN_TO_FT);
    const oEnd = oStart + oW;
    const sill = op.sillHeight * IN_TO_FT;
    const oH = op.height * IN_TO_FT;
    const head = Math.min(h, sill + oH);

    if (oStart - cursor > 0.02) {
      const segW = oStart - cursor;
      const seg = makeBox(segW, h, t, wallMat, bank.edgeLine, addEdges);
      seg.position.set(cursor + segW / 2, h / 2, 0);
      group.add(seg);
    }

    if (sill > 0.02) {
      const sillMesh = makeBox(oW, sill, t, wallMat, bank.edgeLine, addEdges);
      sillMesh.position.set(oStart + oW / 2, sill / 2, 0);
      group.add(sillMesh);
    }

    if (h - head > 0.02) {
      const headH = h - head;
      const headMesh = makeBox(oW, headH, t, wallMat, bank.edgeLine, addEdges);
      headMesh.position.set(oStart + oW / 2, head + headH / 2, 0);
      group.add(headMesh);
    }

    const frameT = 0.14;
    if (op.type === 'window') {
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.05, oW - frameT), Math.max(0.05, head - sill - frameT), 0.04),
        bank.windowGlass
      );
      glass.position.set(oStart + oW / 2, sill + (head - sill) / 2, 0);
      group.add(glass);

      const sillTrim = makeBox(oW + 0.16, 0.12, t + 0.12, bank.wallTrim, bank.edgeLine, addEdges, false);
      sillTrim.position.set(oStart + oW / 2, sill + 0.04, 0);
      group.add(sillTrim);

      const topTrim = makeBox(oW + 0.16, 0.1, t + 0.08, bank.wallTrim, bank.edgeLine, addEdges, false);
      topTrim.position.set(oStart + oW / 2, head - 0.04, 0);
      group.add(topTrim);

      const leftJamb = makeBox(0.1, head - sill, t + 0.08, bank.wallTrim, bank.edgeLine, addEdges, false);
      leftJamb.position.set(oStart + 0.05, sill + (head - sill) / 2, 0);
      group.add(leftJamb);

      const rightJamb = makeBox(0.1, head - sill, t + 0.08, bank.wallTrim, bank.edgeLine, addEdges, false);
      rightJamb.position.set(oEnd - 0.05, sill + (head - sill) / 2, 0);
      group.add(rightJamb);

      const mullion = makeBox(0.07, head - sill - 0.12, 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      mullion.position.set(oStart + oW / 2, sill + (head - sill) / 2, 0);
      group.add(mullion);
    } else {
      const leftJamb = makeBox(0.1, head, t + 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      leftJamb.position.set(oStart + 0.05, head / 2, 0);
      group.add(leftJamb);

      const rightJamb = makeBox(0.1, head, t + 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      rightJamb.position.set(oEnd - 0.05, head / 2, 0);
      group.add(rightJamb);

      const topTrim = makeBox(oW + 0.16, 0.12, t + 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      topTrim.position.set(oStart + oW / 2, head - 0.04, 0);
      group.add(topTrim);

      if (op.type === 'door') {
        const doorPivot = new THREE.Group();
        const side = op.swingDirection.startsWith('out-') ? -1 : 1;
        doorPivot.position.set(oStart + 0.1, 0, side * t / 2);
        doorPivot.rotation.y = -0.45 * side;
        const leafW = Math.max(0.5, oW - 0.2);
        const leaf = makeBox(leafW, head - 0.1, 0.12, bank.wallTrim, bank.edgeLine, addEdges);
        leaf.position.set(leafW / 2, (head - 0.1) / 2, 0);
        doorPivot.add(leaf);
        group.add(doorPivot);
      }
    }

    cursor = oEnd;
  }

  if (len - cursor > 0.02) {
    const segW = len - cursor;
    const seg = makeBox(segW, h, t, wallMat, bank.edgeLine, addEdges);
    seg.position.set(cursor + segW / 2, h / 2, 0);
    group.add(seg);
  }

  // Add fence posts & top cap rail on exterior perimeter fences
  if (isFenceWall) {
    const postSpacing = 6; // 6 ft on-center posts
    const postCount = Math.max(2, Math.floor(len / postSpacing) + 1);
    for (let i = 0; i < postCount; i++) {
      const px = (len * i) / (postCount - 1);
      const post = makeBox(0.32, h + 0.08, t + 0.14, bank.stoolLeg, bank.edgeLine, false, false);
      post.position.set(px, h / 2, 0);
      group.add(post);
    }
    const topCap = makeBox(len, 0.12, t + 0.14, bank.stoolLeg, bank.edgeLine, false, false);
    topCap.position.set(len / 2, h + 0.04, 0);
    group.add(topCap);
  }

  const wallMid = new THREE.Vector3(
    ((wall.x1 + wall.x2) / 2) * IN_TO_FT,
    0,
    ((wall.y1 + wall.y2) / 2) * IN_TO_FT
  );
  const outwardNormal = new THREE.Vector3(outX, 0, outZ).normalize();
  if (wallMid.clone().sub(roomCenter).dot(outwardNormal) < 0) {
    outwardNormal.negate();
  }

  return {
    wallId: wall.id,
    side: wall.side,
    group,
    attachedGroups: [],
    outwardNormal,
  };
}

// ==================== FRAMED SHAKER / GLASS / REEDED-GLASS DOORS ====================

function buildSingleDoorFront(
  parent: THREE.Group,
  cx: number,
  cy: number,
  zFront: number,
  faceDir: 1 | -1,
  doorW: number,
  doorH: number,
  doorStyle: DoorStyle,
  frameMat: THREE.Material,
  bank: MaterialBank,
  addEdges: boolean
) {
  const thick = 0.065;
  const rail = Math.min(0.18, doorW * 0.18, doorH * 0.14);
  const zPos = zFront + faceDir * (thick / 2);

  if (doorStyle === 'open') return;

  if (doorStyle === 'solid') {
    const slab = makeBox(doorW, doorH, thick, frameMat, bank.edgeLine, addEdges, false);
    slab.position.set(cx, cy, zPos);
    parent.add(slab);
    return;
  }

  // Outer Shaker / Display Door Frame (top rail, bottom rail, left stile, right stile)
  const topRail = makeBox(doorW, rail, thick, frameMat, bank.edgeLine, addEdges, false);
  topRail.position.set(cx, cy + doorH / 2 - rail / 2, zPos);
  parent.add(topRail);

  const botRail = makeBox(doorW, rail, thick, frameMat, bank.edgeLine, addEdges, false);
  botRail.position.set(cx, cy - doorH / 2 + rail / 2, zPos);
  parent.add(botRail);

  const innerH = Math.max(0.05, doorH - rail * 2);
  const innerW = Math.max(0.05, doorW - rail * 2);

  const leftStile = makeBox(rail, innerH, thick, frameMat, bank.edgeLine, addEdges, false);
  leftStile.position.set(cx - doorW / 2 + rail / 2, cy, zPos);
  parent.add(leftStile);

  const rightStile = makeBox(rail, innerH, thick, frameMat, bank.edgeLine, addEdges, false);
  rightStile.position.set(cx + doorW / 2 - rail / 2, cy, zPos);
  parent.add(rightStile);

  if (doorStyle === 'shaker') {
    // Slightly recessed center panel for crisp bespoke shaker relief
    const inset = makeBox(innerW + 0.01, innerH + 0.01, thick * 0.52, frameMat, bank.edgeLine, false, false);
    inset.position.set(cx, cy, zFront + faceDir * (thick * 0.28));
    parent.add(inset);
    return;
  }

  // Glass / Reeded-Glass / Mullion-Glass inserts!
  const glassMat =
    doorStyle === 'reeded_glass' ? bank.reededDoorGlass : bank.clearDoorGlass;
  const pane = new THREE.Mesh(new THREE.BoxGeometry(innerW, innerH, 0.024), glassMat);
  pane.position.set(cx, cy, zFront + faceDir * (thick * 0.45));
  parent.add(pane);

  if (doorStyle === 'mullion_glass') {
    const vBar = makeBox(0.045, innerH, thick * 0.72, frameMat, bank.edgeLine, false, false);
    vBar.position.set(cx, cy, zPos);
    parent.add(vBar);
    for (const frac of [-0.18, 0.18]) {
      const hBar = makeBox(innerW, 0.045, thick * 0.72, frameMat, bank.edgeLine, false, false);
      hBar.position.set(cx, cy + innerH * frac, zPos);
      parent.add(hBar);
    }
  }
}

function buildHollowDisplayCarcass(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  bottomY: number,
  outerMat: THREE.Material,
  shelfMat: THREE.Material,
  bank: MaterialBank,
  addEdges: boolean,
  interiorLight: boolean
) {
  const t = 0.065; // 3/4" box walls
  const back = makeBox(w, h, t, bank.cabinetInterior, bank.edgeLine, false, false);
  back.position.set(0, bottomY + h / 2, -d / 2 + t / 2);
  parent.add(back);

  const left = makeBox(t, h, d, outerMat, bank.edgeLine, addEdges);
  left.position.set(-w / 2 + t / 2, bottomY + h / 2, 0);
  parent.add(left);

  const right = makeBox(t, h, d, outerMat, bank.edgeLine, addEdges);
  right.position.set(w / 2 - t / 2, bottomY + h / 2, 0);
  parent.add(right);

  const top = makeBox(w - t * 2, t, d, outerMat, bank.edgeLine, addEdges);
  top.position.set(0, bottomY + h - t / 2, 0);
  parent.add(top);

  const bottom = makeBox(w - t * 2, t, d, outerMat, bank.edgeLine, addEdges);
  bottom.position.set(0, bottomY + t / 2, 0);
  parent.add(bottom);

  // Interior display shelves visible through clear / reeded glass!
  const shelfCount = h >= 4 ? 4 : h >= 2.6 ? 3 : 2;
  for (let s = 1; s <= shelfCount; s++) {
    const sy = bottomY + (h * s) / (shelfCount + 1);
    const shelf = makeBox(w - t * 2, 0.06, d - t * 2, shelfMat, bank.edgeLine, false, false);
    shelf.position.set(0, sy, 0);
    parent.add(shelf);
  }

  // Optional warm display cabinet top LED strip
  if (interiorLight) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.2, w - 0.3), 0.03, 0.08),
      bank.lightGlow
    );
    strip.position.set(0, bottomY + h - t - 0.02, d * 0.15);
    parent.add(strip);
  }
}

function buildOpenDrawerBox(
  parent: THREE.Group,
  w: number,
  h: number,
  boxD: number,
  centerY: number,
  frontFaceZ: number,
  faceDir: 1 | -1,
  bank: MaterialBank
) {
  const wallT = 0.045;
  const sideH = Math.max(0.12, h * 0.72);
  const sideY = centerY - (h - sideH) * 0.35;
  const boxCenterZ = frontFaceZ - faceDir * (boxD / 2);
  const innerW = Math.max(0.12, w - 0.14);

  const leftSide = makeBox(wallT, sideH, boxD, bank.cabinetInterior, bank.edgeLine, false, false);
  leftSide.position.set(-innerW / 2 + wallT / 2, sideY, boxCenterZ);
  parent.add(leftSide);

  const rightSide = makeBox(wallT, sideH, boxD, bank.cabinetInterior, bank.edgeLine, false, false);
  rightSide.position.set(innerW / 2 - wallT / 2, sideY, boxCenterZ);
  parent.add(rightSide);

  const bottom = makeBox(innerW, 0.04, boxD, bank.cabinetInterior, bank.edgeLine, false, false);
  bottom.position.set(0, sideY - sideH / 2 + 0.02, boxCenterZ);
  parent.add(bottom);
}

function buildPocketDoorCabinet3D(
  parent: THREE.Group,
  el: KitchenElement,
  w: number,
  boxH: number,
  d: number,
  toeH: number,
  cabMat: THREE.Material,
  bank: MaterialBank,
  addEdges: boolean,
  isOpen: boolean
) {
  const outerT = 0.065; // 3/4" outer carcass panels
  const innerT = 0.055; // 5/8" warm wood inner pocket partition
  const doorStyle: DoorStyle = el.doorStyle ?? 'shaker';
  const doorCount = Math.max(1, Math.min(2, el.doors || 2));
  const ic = el.interiorConfig;
  const isTall = el.category === 'tall_cabinet' || boxH >= 5.2;

  // Optional closed upper bridge cabinet section above the pocket doors (as in tall coffee-bar pantries)
  const rawBridgeH = (ic?.upperBridgeHeight ?? 0) * IN_TO_FT;
  const bridgeH = rawBridgeH >= 0.35 ? Math.min(boxH * 0.42, rawBridgeH) : 0;
  const bayBottomY = toeH;
  const bayTopY = toeH + boxH - bridgeH;
  const bayH = Math.max(1.0, bayTopY - bayBottomY);

  // Outer cabinet box (left, right, top, bottom, warm wood interior back)
  const back = makeBox(w - outerT * 2, boxH, outerT, bank.cabinetInterior, bank.edgeLine, false, false);
  back.position.set(0, toeH + boxH / 2, -d / 2 + outerT / 2);
  parent.add(back);

  const leftOuter = makeBox(outerT, boxH, d, cabMat, bank.edgeLine, addEdges);
  leftOuter.position.set(-w / 2 + outerT / 2, toeH + boxH / 2, 0);
  parent.add(leftOuter);

  const rightOuter = makeBox(outerT, boxH, d, cabMat, bank.edgeLine, addEdges);
  rightOuter.position.set(w / 2 - outerT / 2, toeH + boxH / 2, 0);
  parent.add(rightOuter);

  const topSlab = makeBox(w - outerT * 2, outerT, d, cabMat, bank.edgeLine, addEdges);
  topSlab.position.set(0, toeH + boxH - outerT / 2, 0);
  parent.add(topSlab);

  const botSlab = makeBox(w - outerT * 2, outerT, d, cabMat, bank.edgeLine, addEdges);
  botSlab.position.set(0, toeH + outerT / 2, 0);
  parent.add(botSlab);

  // Upper bridge horizontal divider & closed upper bridge doors
  if (bridgeH > 0) {
    const divider = makeBox(w - outerT * 2, outerT, d, cabMat, bank.edgeLine, addEdges);
    divider.position.set(0, bayTopY + outerT / 2, 0);
    parent.add(divider);

    const bridgeGap = 0.03;
    const bridgeDoors = w >= 1.6 ? 2 : 1;
    const bw = (w - bridgeGap * (bridgeDoors + 1)) / bridgeDoors;
    const bh = Math.max(0.25, bridgeH - bridgeGap * 2);
    const bridgeCy = bayTopY + bridgeH / 2;
    for (let i = 0; i < bridgeDoors; i++) {
      const bcx = -w / 2 + bridgeGap + bw / 2 + i * (bw + bridgeGap);
      buildSingleDoorFront(
        parent,
        bcx,
        bridgeCy,
        d / 2,
        1,
        bw,
        bh,
        doorStyle === 'open' ? 'shaker' : doorStyle,
        cabMat,
        bank,
        addEdges
      );
      const pullOff = bridgeDoors >= 2 ? (i === 0 ? bw * 0.36 : -bw * 0.36) : bw * 0.36;
      const pull = makeBox(0.035, Math.min(0.42, bh * 0.36), 0.045, bank.hardware, bank.edgeLine, false, false);
      pull.position.set(bcx + pullOff, bridgeCy - bh * 0.14, d / 2 + 0.115);
      parent.add(pull);
    }
  }

  // Pocket channel slots (left & right for double doors; hinge side for single door)
  const pocketSlotW = Math.min(0.15, w * 0.07);
  const hasLeftPocket = doorCount >= 2 || el.hingeSide !== 'right';
  const hasRightPocket = doorCount >= 2 || el.hingeSide === 'right';
  const leftSlot = hasLeftPocket ? pocketSlotW : 0;
  const rightSlot = hasRightPocket ? pocketSlotW : 0;

  const innerBayH = Math.max(0.5, bayH - outerT * 2);
  const innerBayCy = bayBottomY + outerT + innerBayH / 2;
  const innerD = Math.max(0.4, d - outerT - 0.06);
  const innerZ = -d / 2 + outerT + innerD / 2;

  // Inner warm-wood side partitions separating pocket channels from usable interior bay
  const innerLeftX = -w / 2 + outerT + leftSlot + (hasLeftPocket ? innerT : 0);
  const innerRightX = w / 2 - outerT - rightSlot - (hasRightPocket ? innerT : 0);
  const innerW = Math.max(0.4, innerRightX - innerLeftX);
  const innerCx = (innerLeftX + innerRightX) / 2;

  if (hasLeftPocket) {
    const leftPart = makeBox(innerT, innerBayH, innerD, bank.cabinetInterior, bank.edgeLine, false, false);
    leftPart.position.set(innerLeftX - innerT / 2, innerBayCy, innerZ);
    parent.add(leftPart);
    // Subtle dark recessed backing inside the pocket channel
    const slotBack = makeBox(leftSlot, innerBayH, 0.04, bank.toeKick, bank.edgeLine, false, false);
    slotBack.position.set(-w / 2 + outerT + leftSlot / 2, innerBayCy, -d / 2 + outerT + 0.02);
    parent.add(slotBack);
  }
  if (hasRightPocket) {
    const rightPart = makeBox(innerT, innerBayH, innerD, bank.cabinetInterior, bank.edgeLine, false, false);
    rightPart.position.set(innerRightX + innerT / 2, innerBayCy, innerZ);
    parent.add(rightPart);
    const slotBack = makeBox(rightSlot, innerBayH, 0.04, bank.toeKick, bank.edgeLine, false, false);
    slotBack.position.set(w / 2 - outerT - rightSlot / 2, innerBayCy, -d / 2 + outerT + 0.02);
    parent.add(slotBack);
  }

  // Warm wood interior ceiling & floor liner inside usable bay
  const innerFloor = makeBox(innerW, 0.04, innerD, bank.cabinetInterior, bank.edgeLine, false, false);
  innerFloor.position.set(innerCx, bayBottomY + outerT + 0.02, innerZ);
  parent.add(innerFloor);

  // Interior Counter / Appliance Shelf + Lower Wooden Roll-Out Drawers + Upper Shelves
  const defaultCounterIn = isTall && el.elevation === 0 ? 34 : 0;
  const counterIn = ic?.counterHeight !== undefined ? ic.counterHeight : defaultCounterIn;
  const shelfCount = ic?.shelves !== undefined ? ic.shelves : isTall ? 2 : 1;
  const rolloutCount = ic?.rolloutDrawers !== undefined ? ic.rolloutDrawers : isTall && counterIn > 0 ? 4 : 0;
  const rolloutCols = ic?.rolloutColumns ?? 1;

  let upperZoneBottomY = bayBottomY + outerT + 0.04;
  if (counterIn > 0 && bayH > 2.2) {
    // Counter deck relative to cabinet bottom (e.g. 34" AFF when elevation=0)
    const counterY = Math.max(
      bayBottomY + outerT + 0.5,
      Math.min(bayTopY - outerT - 1.1, counterIn * IN_TO_FT)
    );
    const deckT = 0.11;
    const deck = makeBox(innerW, deckT, innerD, bank.shelf, bank.edgeLine, false);
    deck.position.set(innerCx, counterY - deckT / 2, innerZ);
    parent.add(deck);

    // Lower wooden roll-out drawers with curved finger-scoop cutouts
    if (rolloutCount > 0) {
      const zoneBot = bayBottomY + outerT + 0.05;
      const zoneTop = counterY - deckT - 0.05;
      const zoneH = zoneTop - zoneBot;
      if (zoneH > 0.35) {
        const divT = rolloutCols === 2 ? 0.055 : 0;
        if (rolloutCols === 2) {
          const midDiv = makeBox(divT, zoneH, innerD - 0.06, bank.cabinetInterior, bank.edgeLine, false, false);
          midDiv.position.set(innerCx, (zoneBot + zoneTop) / 2, innerZ - 0.02);
          parent.add(midDiv);
        }
        const colW = (innerW - divT * (rolloutCols - 1)) / rolloutCols;
        const rowGap = 0.07;
        const rowH = Math.max(0.14, (zoneH - rowGap * rolloutCount) / rolloutCount);
        const trayFrontZ = d / 2 - 0.14;
        const trayD = Math.max(0.3, innerD - 0.14);

        for (let col = 0; col < rolloutCols; col++) {
          const colCx =
            rolloutCols === 1
              ? innerCx
              : innerLeftX + col * (colW + divT) + colW / 2;
          for (let r = 0; r < rolloutCount; r++) {
            const ry = zoneTop - rowGap - rowH / 2 - r * (rowH + rowGap);
            const trayW = Math.max(0.2, colW - 0.08);
            const front = makeBox(trayW, rowH, 0.055, bank.shelf, bank.edgeLine, false, false);
            front.position.set(colCx, ry, trayFrontZ);
            parent.add(front);

            // Subtle dark interior tray cavity behind the top gap
            const cavity = makeBox(trayW - 0.04, 0.045, trayD * 0.4, bank.toeKick, bank.edgeLine, false, false);
            cavity.position.set(colCx, ry + rowH / 2 + 0.015, trayFrontZ - trayD * 0.22);
            parent.add(cavity);

            // Signature dark scoop finger-cutout centered on top edge of each roll-out tray
            const scoopW = Math.min(0.34, trayW * 0.24);
            const scoopH = Math.min(0.11, rowH * 0.34);
            const scoop = makeBox(scoopW, scoopH, 0.062, bank.darkGlass, bank.edgeLine, false, false);
            scoop.position.set(colCx, ry + rowH / 2 - scoopH / 2 + 0.004, trayFrontZ + 0.002);
            parent.add(scoop);
          }
        }
      }
    }

    // Leave generous vertical alcove right above the counter shelf for espresso machine / microwave
    const availAbove = bayTopY - outerT - counterY;
    upperZoneBottomY = counterY + Math.min(1.65, availAbove * 0.44);
  } else {
    // Countertop appliance garage: leave ~16" open at bottom for countertop appliances
    upperZoneBottomY = bayBottomY + outerT + Math.min(1.4, innerBayH * 0.42);
  }

  // Upper adjustable warm-wood shelves inside the bay
  const upperAvailH = bayTopY - outerT - upperZoneBottomY;
  if (shelfCount > 0 && upperAvailH > 0.35) {
    const shelfD = Math.max(0.3, innerD - 0.08);
    const shelfZ = -d / 2 + outerT + shelfD / 2;
    for (let s = 0; s < shelfCount; s++) {
      const frac = shelfCount === 1 ? 0.35 : s / shelfCount;
      const sy = upperZoneBottomY + upperAvailH * frac;
      if (sy < bayTopY - outerT - 0.25) {
        const shelf = makeBox(innerW, 0.06, shelfD, bank.shelf, bank.edgeLine, false, false);
        shelf.position.set(innerCx, sy, shelfZ);
        parent.add(shelf);
      }
    }
  }

  // Optional warm interior LED lighting strip at the top ceiling of the pocket bay
  if (el.interiorLight) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.2, innerW - 0.2), 0.03, 0.08),
      bank.lightGlow
    );
    strip.position.set(innerCx, bayTopY - outerT - 0.025, d * 0.14);
    parent.add(strip);
  }

  // Retractable Pocket Doors (closed flush across bay OR pivoted 90° and slid into side pocket channels!)
  const gap = 0.03;
  const doorH = Math.max(0.3, bayH - gap * 2);
  const doorCy = bayBottomY + bayH / 2;
  const doorSpans = computeFrontSegments(Math.max(0.3, w - gap * 2), doorCount, el.doorWidths);

  let cursorX = -w / 2 + gap;
  doorSpans.forEach((dw, idx) => {
    const cx = cursorX + dw / 2;
    cursorX += dw;
    const leafW = Math.max(0.12, dw - gap);
    const isLeftLeaf = doorCount >= 2 ? idx === 0 : el.hingeSide !== 'right';

    // Build door leaf centered at local (0, 0, 0) with front face at local +Z
    const leafGroup = new THREE.Group();
    leafGroup.name = `pocket-door-${idx}`;
    buildSingleDoorFront(
      leafGroup,
      0,
      0,
      0,
      1,
      leafW,
      doorH,
      doorStyle === 'open' ? 'shaker' : doorStyle,
      cabMat,
      bank,
      addEdges
    );

    const pullOffset = isLeftLeaf ? leafW * 0.38 : -leafW * 0.38;
    const pullY = isTall ? -doorH * 0.05 : 0;
    const pull = makeBox(
      0.035,
      Math.min(0.55, doorH * 0.14),
      0.055,
      bank.hardware,
      bank.edgeLine,
      false,
      false
    );
    pull.position.set(pullOffset, pullY, 0.065 + 0.045);
    leafGroup.add(pull);

    if (!isOpen) {
      // Closed: flush across the cabinet front
      leafGroup.position.set(cx, doorCy, d / 2);
    } else {
      // Open: pivoted 90° and retracted back into the left/right pocket channel!
      // Front edge protrudes slightly (~2.5"+) so door edge & vertical pull remain visibly accessible
      const slotCenterX = isLeftLeaf
        ? -w / 2 + outerT + pocketSlotW * 0.55
        : w / 2 - outerT - pocketSlotW * 0.55;
      const protrude = Math.max(0.22, leafW - (d - outerT - 0.12));
      const leafCenterZ = d / 2 + protrude - leafW / 2;
      leafGroup.rotation.y = isLeftLeaf ? -Math.PI / 2 : Math.PI / 2;
      leafGroup.position.set(slotCenterX, doorCy, leafCenterZ);
    }

    parent.add(leafGroup);
  });
}

function addCabinetFaceDetails(
  parent: THREE.Group,
  faceZ: number,
  faceDir: 1 | -1,
  w: number,
  bodyBottomY: number,
  bodyH: number,
  faceCfg: ReturnType<typeof resolveElementFaceConfig>,
  panelMat: THREE.Material,
  bank: MaterialBank,
  addEdges: boolean,
  isOpen = false,
  cabinetDepth = 2.0
) {
  const panelThick = 0.065;
  const gap = 0.03;
  const zPos = faceZ + faceDir * (panelThick / 2);
  const pullZ = faceZ + faceDir * (panelThick + 0.05);
  const doorStyle: DoorStyle = faceCfg.doorStyle ?? 'shaker';
  const drawerPullOut = isOpen ? Math.min(0.62, cabinetDepth * 0.34) : 0;

  if (faceCfg.style === 'plain_panel') {
    const panel = makeBox(
      Math.max(0.05, w - 0.04),
      Math.max(0.05, bodyH - 0.04),
      0.03,
      panelMat,
      bank.edgeLine,
      addEdges,
      false
    );
    panel.position.set(0, bodyBottomY + bodyH / 2, faceZ + faceDir * 0.015);
    parent.add(panel);
    return;
  }

  if (faceCfg.style === 'wainscoting') {
    const count = Math.max(1, Math.min(faceCfg.panels ?? 3, 6));
    const pad = 0.14;
    const bayW = (w - pad * 2 - gap * 2 * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const px = -w / 2 + pad + i * (bayW + gap * 2) + bayW / 2;
      buildSingleDoorFront(
        parent,
        px,
        bodyBottomY + bodyH / 2,
        faceZ,
        faceDir,
        Math.max(0.15, bayW),
        Math.max(0.25, bodyH - 0.2),
        'shaker',
        panelMat,
        bank,
        addEdges
      );
    }
    return;
  }

  if (faceCfg.style === 'open_shelving') {
    const count = Math.max(1, Math.min(faceCfg.panels ?? 3, 6));
    const bayW = w / count;
    for (let i = 0; i <= count; i++) {
      const div = makeBox(0.06, bodyH, 0.09, bank.shelf, bank.edgeLine, addEdges, false);
      div.position.set(-w / 2 + i * bayW, bodyBottomY + bodyH / 2, faceZ + faceDir * 0.04);
      parent.add(div);
    }
    for (const frac of [0.34, 0.67]) {
      const shelf = makeBox(w - 0.06, 0.06, 0.09, bank.shelf, bank.edgeLine, addEdges, false);
      shelf.position.set(0, bodyBottomY + bodyH * frac, faceZ + faceDir * 0.04);
      parent.add(shelf);
    }
    return;
  }

  // style === 'cabinets': unequal drawers and/or unequal doors
  if (faceCfg.drawers > 0 && faceCfg.doors === 0) {
    const spans = computeFrontSegments(
      bodyH,
      Math.min(faceCfg.drawers, 6),
      faceCfg.drawerHeights
    );
    let cursorTopY = bodyBottomY + bodyH;
    spans.forEach((dh, dIdx) => {
      const centerY = cursorTopY - dh / 2;
      cursorTopY -= dh;
      // Stagger open drawers subtly so top drawers pull slightly further than bottom
      const shift = isOpen ? drawerPullOut * (1 - dIdx * 0.12) : 0;
      const frontZ = zPos + faceDir * shift;

      const front = makeBox(
        Math.max(0.08, w - gap * 2),
        Math.max(0.08, dh - gap * 2),
        panelThick,
        panelMat,
        bank.edgeLine,
        addEdges,
        false
      );
      front.position.set(0, centerY, frontZ);
      parent.add(front);

      if (shift > 0.05) {
        buildOpenDrawerBox(
          parent,
          w,
          Math.max(0.12, dh - gap * 2),
          shift + 0.12,
          centerY,
          frontZ - faceDir * (panelThick / 2),
          faceDir,
          bank
        );
      }

      const pull = makeBox(
        Math.min(0.55, w * 0.35),
        0.035,
        0.04,
        bank.hardware,
        bank.edgeLine,
        false,
        false
      );
      pull.position.set(0, centerY, pullZ + faceDir * shift);
      parent.add(pull);
    });
    return;
  }

  if (faceCfg.doors > 0) {
    const topDrawerCount = faceCfg.drawers > 0 ? Math.min(faceCfg.drawers, 2) : 0;
    const customTopHeights =
      topDrawerCount > 0 && faceCfg.drawerHeights?.length
        ? faceCfg.drawerHeights.slice(0, topDrawerCount).map((hIn) => hIn * IN_TO_FT)
        : null;
    const topDrawerHeights = customTopHeights
      ? customTopHeights.map((hFt) => Math.max(0.28, Math.min(hFt, bodyH * 0.45)))
      : topDrawerCount > 0
        ? Array.from({ length: topDrawerCount }, () =>
            Math.min(0.46, (bodyH * 0.35) / topDrawerCount)
          )
        : [];
    const totalTopDrawerH = topDrawerHeights.reduce((a, b) => a + b, 0);

    let cursorTopY = bodyBottomY + bodyH;
    for (const dh of topDrawerHeights) {
      const cy = cursorTopY - dh / 2;
      cursorTopY -= dh;
      const shift = isOpen ? drawerPullOut * 0.85 : 0;
      const frontZ = zPos + faceDir * shift;

      const front = makeBox(
        Math.max(0.08, w - gap * 2),
        Math.max(0.08, dh - gap * 2),
        panelThick,
        panelMat,
        bank.edgeLine,
        addEdges,
        false
      );
      front.position.set(0, cy, frontZ);
      parent.add(front);

      if (shift > 0.05) {
        buildOpenDrawerBox(
          parent,
          w,
          Math.max(0.12, dh - gap * 2),
          shift + 0.12,
          cy,
          frontZ - faceDir * (panelThick / 2),
          faceDir,
          bank
        );
      }

      const pull = makeBox(
        Math.min(0.5, w * 0.32),
        0.035,
        0.04,
        bank.hardware,
        bank.edgeLine,
        false,
        false
      );
      pull.position.set(0, cy, pullZ + faceDir * shift);
      parent.add(pull);
    }

    const doorAreaH = Math.max(0.2, bodyH - totalTopDrawerH);
    const doorCenterY = bodyBottomY + doorAreaH / 2;
    const doorSpans = computeFrontSegments(
      Math.max(0.2, w - gap * 2),
      Math.min(faceCfg.doors, 6),
      faceCfg.doorWidths
    );
    let cursorX = -w / 2 + gap;
    doorSpans.forEach((dw, idx) => {
      const cx = cursorX + dw / 2;
      cursorX += dw;
      const leafW = Math.max(0.08, dw - gap);
      const leafH = Math.max(0.15, doorAreaH - gap * 2);
      const hingedOnRight =
        doorSpans.length >= 2 ? idx % 2 === 1 : faceCfg.hingeSide === 'right';

      if (isOpen && doorStyle !== 'open') {
        // Swing door cleanly open (~95 deg) around its outer hinge edge
        const pivot = new THREE.Group();
        const hingeX = hingedOnRight ? cx + leafW / 2 : cx - leafW / 2;
        pivot.position.set(hingeX, doorCenterY, faceZ);
        const swingAngle = (hingedOnRight ? 1 : -1) * faceDir * (Math.PI * 0.53);
        pivot.rotation.y = swingAngle;

        const localCx = hingedOnRight ? -leafW / 2 : leafW / 2;
        buildSingleDoorFront(
          pivot,
          localCx,
          0,
          0,
          faceDir,
          leafW,
          leafH,
          doorStyle,
          panelMat,
          bank,
          addEdges
        );
        const pullOffset = hingedOnRight ? -leafW * 0.38 : leafW * 0.38;
        const pull = makeBox(
          0.035,
          Math.min(0.45, doorAreaH * 0.22),
          0.04,
          bank.hardware,
          bank.edgeLine,
          false,
          false
        );
        pull.position.set(localCx + pullOffset, doorAreaH * 0.2, faceDir * (panelThick + 0.05));
        pivot.add(pull);
        parent.add(pivot);
        return;
      }

      buildSingleDoorFront(
        parent,
        cx,
        doorCenterY,
        faceZ,
        faceDir,
        leafW,
        leafH,
        doorStyle,
        panelMat,
        bank,
        addEdges
      );

      if (doorStyle !== 'open') {
        const pullOffset = hingedOnRight ? -dw * 0.38 : dw * 0.38;
        const pull = makeBox(
          0.035,
          Math.min(0.45, doorAreaH * 0.22),
          0.04,
          bank.hardware,
          bank.edgeLine,
          false,
          false
        );
        pull.position.set(cx + pullOffset, doorCenterY + doorAreaH * 0.2, pullZ);
        parent.add(pull);
      }
    });
  }
}

function resolveCustomApplianceFinishMat(
  el: KitchenElement,
  bank: MaterialBank,
  resolveMat: (defaultMat: THREE.MeshStandardMaterial, fallbackSpec: FullMaterialSpec) => THREE.MeshStandardMaterial,
  style: RenderStyle3D
): THREE.MeshStandardMaterial {
  if (el.material) {
    return resolveMat(bank.stainless, {
      color: '#cfd5dc',
      secondaryColor: '#9aa3ad',
      pattern: 'solid',
      metalness: 0.72,
      roughness: 0.3,
      tileScale: 1,
    });
  }
  if (style === 'clay') return bank.stainless;
  const finish = el.customModel?.finish ?? 'stainless';
  if (finish === 'panel_ready') return bank.baseCabinet;
  if (finish === 'matte_black') {
    const m = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.52, metalness: 0.35 });
    bank.materials.push(m);
    return m;
  }
  if (finish === 'white') {
    const m = new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.25, metalness: 0.08 });
    bank.materials.push(m);
    return m;
  }
  if (finish === 'brass') {
    const m = new THREE.MeshStandardMaterial({ color: 0xc9a259, roughness: 0.3, metalness: 0.84 });
    bank.materials.push(m);
    return m;
  }
  return bank.stainless;
}

function buildCustomAppliance3D(
  group: THREE.Group,
  el: KitchenElement,
  w: number,
  h: number,
  d: number,
  bodyMat: THREE.MeshStandardMaterial,
  bank: MaterialBank,
  addEdges: boolean
): void {
  const preset = el.customModel?.preset ?? 'generic_box';

  if (preset === 'espresso_machine') {
    // Stepped espresso machine: rear boiler housing, drip tray with grate, chrome grouphead,
    // angled portafilter handle, steam wand & top cup-warming rail
    const trayH = Math.min(h * 0.16, 0.18);
    const backD = d * 0.64;
    const base = makeBox(w * 0.96, trayH, d * 0.96, bodyMat, bank.edgeLine, addEdges);
    base.position.set(0, trayH / 2, 0);
    group.add(base);

    // Dark slotted drip grate at front
    const grate = makeBox(w * 0.84, 0.025, d * 0.34, bank.darkGlass, bank.edgeLine, false, false);
    grate.position.set(0, trayH + 0.012, d * 0.28);
    group.add(grate);

    // Tall rear boiler tower
    const towerH = Math.max(0.2, h - trayH - 0.06);
    const tower = makeBox(w * 0.94, towerH, backD, bodyMat, bank.edgeLine, addEdges);
    tower.position.set(0, trayH + towerH / 2, -d / 2 + backD / 2 + 0.02);
    group.add(tower);

    // Upper brow overhang housing the brew group
    const browH = towerH * 0.34;
    const browD = d * 0.34;
    const brow = makeBox(w * 0.92, browH, browD, bodyMat, bank.edgeLine, addEdges);
    brow.position.set(0, trayH + towerH - browH / 2, -d / 2 + backD + browD / 2);
    group.add(brow);

    // Chrome grouphead cylinder
    const ghR = Math.min(w * 0.18, 0.14);
    const ghH = Math.min(h * 0.14, 0.14);
    const grouphead = new THREE.Mesh(
      new THREE.CylinderGeometry(ghR, ghR * 0.92, ghH, 16),
      bank.stainless
    );
    grouphead.position.set(0, trayH + towerH - browH - ghH / 2 + 0.02, d * 0.18);
    grouphead.castShadow = true;
    group.add(grouphead);

    // Portafilter handle extending forward
    const handleLen = Math.min(d * 0.42, 0.42);
    const pfHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.036, handleLen, 10),
      bank.stoolLeg
    );
    pfHandle.rotation.x = Math.PI / 2;
    pfHandle.position.set(0, trayH + towerH - browH - ghH + 0.02, d * 0.18 + handleLen / 2 + ghR * 0.6);
    group.add(pfHandle);

    // Steam wand cylinder on left side
    const wandLen = towerH * 0.48;
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, wandLen, 8), bank.stainless);
    wand.position.set(-w * 0.3, trayH + towerH - browH - wandLen / 2 + 0.03, d * 0.16);
    wand.rotation.z = 0.14;
    group.add(wand);

    // Pressure gauge on front brow
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14), bank.darkGlass);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(w * 0.22, trayH + towerH - browH * 0.48, -d / 2 + backD + browD + 0.01);
    group.add(gauge);

    // Top cup-warming rail
    const railY = h - 0.03;
    const railBack = makeBox(w * 0.86, 0.02, 0.02, bank.stainless, bank.edgeLine, false, false);
    railBack.position.set(0, railY, -d / 2 + 0.06);
    group.add(railBack);
    for (const sx of [-1, 1]) {
      const railSide = makeBox(0.02, 0.02, backD * 0.8, bank.stainless, bank.edgeLine, false, false);
      railSide.position.set(sx * w * 0.42, railY, -d / 2 + backD * 0.46);
      group.add(railSide);
    }
    return;
  }

  if (preset === 'stand_mixer') {
    // Classic tilt-head stand mixer: sculpted foot base, upright neck, overhanging motor head,
    // stainless mixing bowl & vertical whisk shaft
    const footH = Math.min(h * 0.12, 0.12);
    const foot = makeBox(w * 0.72, footH, d * 0.9, bodyMat, bank.edgeLine, addEdges);
    foot.position.set(0, footH / 2, 0);
    group.add(foot);

    // Upright neck pillar at rear
    const neckW = w * 0.34;
    const neckD = d * 0.3;
    const neckH = h * 0.62;
    const neck = makeBox(neckW, neckH, neckD, bodyMat, bank.edgeLine, addEdges);
    neck.position.set(0, footH + neckH / 2, -d * 0.28);
    group.add(neck);

    // Overhanging rounded motor head
    const headH = h * 0.28;
    const head = makeBox(w * 0.42, headH, d * 0.84, bodyMat, bank.edgeLine, addEdges);
    head.position.set(0, h - headH / 2, -d * 0.02);
    group.add(head);

    // Front attachment hub cap
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(headH * 0.34, headH * 0.34, 0.05, 14),
      bank.stainless
    );
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, h - headH * 0.48, d * 0.42);
    group.add(hub);

    // Stainless mixing bowl seated on front foot
    const bowlTopR = Math.min(w * 0.4, d * 0.3);
    const bowlBotR = bowlTopR * 0.68;
    const bowlH = h * 0.48;
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(bowlTopR, bowlBotR, bowlH, 22),
      bank.stainless
    );
    bowl.position.set(0, footH + bowlH / 2, d * 0.14);
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    group.add(bowl);

    // Vertical beater shaft descending into bowl
    const shaftH = Math.max(0.08, h - headH - (footH + bowlH * 0.55));
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, shaftH, 8), bank.stainless);
    shaft.position.set(0, h - headH - shaftH / 2, d * 0.14);
    group.add(shaft);
    return;
  }

  if (preset === 'toaster_oven') {
    // Compact horizontal toaster/air-fryer oven: rubber feet, housing, glass door, pull bar & dials
    const footH = 0.04;
    const bodyH = Math.max(0.15, h - footH);
    const body = makeBox(w, bodyH, d, bodyMat, bank.edgeLine, addEdges);
    body.position.set(0, footH + bodyH / 2, 0);
    group.add(body);

    // Four small corner feet
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, footH, 8), bank.stoolLeg);
      f.position.set(sx * (w * 0.42), footH / 2, sz * (d * 0.4));
      group.add(f);
    }

    // Left glass door window (~72% width)
    const winW = w * 0.68;
    const winH = bodyH * 0.74;
    const win = makeBox(winW, winH, 0.04, bank.darkGlass, bank.edgeLine, false, false);
    win.position.set(-w * 0.11, footH + bodyH * 0.48, d / 2 + 0.02);
    group.add(win);

    // Door pull handle above window
    const handle = makeBox(winW * 0.88, 0.035, 0.06, bank.stainless, bank.edgeLine, false, false);
    handle.position.set(-w * 0.11, footH + bodyH * 0.88, d / 2 + 0.055);
    group.add(handle);

    // Right control panel with 3 dials
    const ctrlX = w * 0.36;
    for (let i = 0; i < 3; i++) {
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 12), bank.hardware);
      dial.rotation.x = Math.PI / 2;
      dial.position.set(ctrlX, footH + bodyH * (0.72 - i * 0.24), d / 2 + 0.02);
      group.add(dial);
    }
    return;
  }

  if (preset === 'builtin_coffee') {
    // Flush built-in espresso/coffee system: trim bezel, dark glass face, recessed illuminated alcove & twin spouts
    const carcass = makeBox(w, h, d, bodyMat, bank.edgeLine, addEdges);
    carcass.position.set(0, h / 2, 0);
    group.add(carcass);

    const glassPanel = makeBox(w * 0.92, h * 0.88, 0.05, bank.darkGlass, bank.edgeLine, false, false);
    glassPanel.position.set(0, h * 0.5, d / 2 + 0.025);
    group.add(glassPanel);

    // Recessed spout alcove frame
    const alcove = makeBox(w * 0.46, h * 0.42, 0.06, bodyMat, bank.edgeLine, false, false);
    alcove.position.set(0, h * 0.34, d / 2 + 0.04);
    group.add(alcove);

    // Stainless drip tray lip at base of alcove
    const drip = makeBox(w * 0.44, 0.04, 0.1, bank.stainless, bank.edgeLine, false, false);
    drip.position.set(0, h * 0.14, d / 2 + 0.07);
    group.add(drip);

    // Twin chrome nozzles
    for (const sx of [-0.04, 0.04]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, 0.09, 8), bank.stainless);
      nozzle.position.set(sx, h * 0.48, d / 2 + 0.07);
      group.add(nozzle);
    }

    // Top control display bar
    const screen = makeBox(w * 0.42, h * 0.1, 0.02, bank.lightGlow, bank.edgeLine, false, false);
    screen.position.set(0, h * 0.76, d / 2 + 0.055);
    group.add(screen);
    return;
  }

  if (preset === 'steam_oven') {
    // Built-in steam / speed oven: sleek bezel, tinted glass window, top control bar & horizontal pull
    const carcass = makeBox(w, h, d, bodyMat, bank.edgeLine, addEdges);
    carcass.position.set(0, h / 2, 0);
    group.add(carcass);

    const glass = makeBox(w * 0.88, h * 0.64, 0.05, bank.darkGlass, bank.edgeLine, false, false);
    glass.position.set(0, h * 0.42, d / 2 + 0.025);
    group.add(glass);

    const ctrlBand = makeBox(w * 0.88, h * 0.16, 0.04, bank.darkGlass, bank.edgeLine, false, false);
    ctrlBand.position.set(0, h * 0.85, d / 2 + 0.02);
    group.add(ctrlBand);

    const handle = makeBox(w * 0.78, 0.045, 0.09, bank.stainless, bank.edgeLine, false, false);
    handle.position.set(0, h * 0.71, d / 2 + 0.075);
    group.add(handle);
    return;
  }

  if (preset === 'ice_maker') {
    // Under-counter nugget/clear ice maker: toe-kick (if floor), stainless door, vertical bar pull & base vent
    const toeH = el.elevation === 0 && h >= 1.2 ? 4 * IN_TO_FT : 0;
    const boxH = Math.max(0.2, h - toeH);
    if (toeH > 0) {
      const tk = makeBox(w - 0.04, toeH, Math.max(0.2, d - 3 * IN_TO_FT), bank.toeKick, bank.edgeLine, addEdges, false);
      tk.position.set(0, toeH / 2, -1.5 * IN_TO_FT);
      group.add(tk);
      // Base ventilation louver grille
      const vent = makeBox(w * 0.86, toeH * 0.65, 0.04, bank.darkGlass, bank.edgeLine, false, false);
      vent.position.set(0, toeH * 0.52, d / 2 - 0.04);
      group.add(vent);
    }
    const body = makeBox(w, boxH, d, bodyMat, bank.edgeLine, addEdges);
    body.position.set(0, toeH + boxH / 2, 0);
    group.add(body);

    const door = makeBox(w * 0.94, boxH * 0.92, 0.06, bodyMat, bank.edgeLine, addEdges, false);
    door.position.set(0, toeH + boxH / 2, d / 2 + 0.03);
    group.add(door);

    const pull = makeBox(0.04, boxH * 0.56, 0.08, bank.hardware, bank.edgeLine, false, false);
    pull.position.set(-w * 0.36, toeH + boxH * 0.54, d / 2 + 0.085);
    group.add(pull);
    return;
  }

  // Default: 'generic_box' — clean architectural custom appliance housing with front bezel & accent strip
  const body = makeBox(w, h, d, bodyMat, bank.edgeLine, addEdges);
  body.position.set(0, h / 2, 0);
  group.add(body);

  const frontBezel = makeBox(w * 0.9, h * 0.86, 0.04, bodyMat, bank.edgeLine, addEdges, false);
  frontBezel.position.set(0, h / 2, d / 2 + 0.02);
  group.add(frontBezel);

  const accent = makeBox(w * 0.72, Math.min(0.045, h * 0.08), 0.055, bank.hardware, bank.edgeLine, false, false);
  accent.position.set(0, h * 0.78, d / 2 + 0.045);
  group.add(accent);
}

// ==================== ELEMENT 3D BUILDER ====================

function buildElement3D(
  el: KitchenElement,
  option: DesignOption,
  bank: MaterialBank,
  addEdges: boolean,
  isSelected: boolean,
  style: RenderStyle3D,
  customModelSlots: CustomModelSlot[],
  doorOverride: DoorStateOverride3D = 'auto'
): THREE.Group {
  const group = new THREE.Group();
  const fp = getElementFootprint(el);
  group.position.set(fp.cx * IN_TO_FT, el.elevation * IN_TO_FT, fp.cy * IN_TO_FT);
  group.rotation.y = -(el.rotation * Math.PI) / 180;
  group.userData = { elementId: el.id, code: el.code };

  const w = el.width * IN_TO_FT;
  const d = el.depth * IN_TO_FT;
  const h = el.height * IN_TO_FT;

  // Helper to resolve custom per-element material override
  const resolveMat = (
    defaultMat: THREE.MeshStandardMaterial,
    fallbackSpec: FullMaterialSpec
  ): THREE.MeshStandardMaterial =>
    el.material ? bank.makeCustomMaterial(el.material, fallbackSpec) : defaultMat;

  const finalize = () => {
    // If an external .glb/.gltf/.obj model is attached, wrap synchronous procedural geometry
    // in a placeholder group so Kitchen3DView can swap in the async loaded mesh seamlessly!
    if (el.customModel && (el.customModel.url || el.customModel.dataUrl)) {
      const placeholder = new THREE.Group();
      placeholder.name = `placeholder-${el.id}`;
      while (group.children.length > 0) {
        placeholder.add(group.children[0]);
      }
      group.add(placeholder);
      customModelSlots.push({
        elementId: el.id,
        group,
        placeholder,
        spec: el.customModel,
        widthFt: w,
        heightFt: h,
        depthFt: d,
      });
    }

    group.traverse((obj) => {
      obj.userData.elementId = el.id;
    });
    if (isSelected) {
      const hlBox = new THREE.BoxGeometry(w + 0.08, h + 0.08, d + 0.08);
      const hlEdges = new THREE.EdgesGeometry(hlBox);
      const hlLines = new THREE.LineSegments(
        hlEdges,
        new THREE.LineBasicMaterial({ color: 0xf59e0b })
      );
      hlLines.position.set(0, h / 2, 0);
      group.add(hlLines);
    }
    return group;
  };

  // 0. Custom 3D Appliance (procedural archetypes or external .glb/.gltf/.obj mesh)
  if (el.type === 'custom_appliance') {
    const bodyMat = resolveCustomApplianceFinishMat(el, bank, resolveMat, style);
    buildCustomAppliance3D(group, el, w, h, d, bodyMat, bank, addEdges);
    return finalize();
  }

  // 0b. Closet & Dressing Room Elements
  if (el.category === 'closet' || el.type === 'closet_bench') {
    const closetOpen =
      doorOverride === 'open'
        ? true
        : doorOverride === 'closed'
          ? false
          : Boolean(el.doorsOpen);
    const closetMat = resolveMat(bank.tallCabinet, bank.specs.tallCabinets);
    if (
      buildClosetElement3D(
        group,
        el,
        w,
        h,
        d,
        closetMat,
        bank,
        addEdges,
        closetOpen,
        style === 'clay'
      )
    ) {
      return finalize();
    }
  }

  // 0c. Exterior Landscaping, Hardscape, Structures & Outdoor Living
  if (
    el.category === 'hardscape' ||
    el.category === 'structure' ||
    el.category === 'landscape' ||
    el.category === 'outdoor'
  ) {
    if (buildExteriorElement3D(group, el, w, h, d, bank, addEdges, style === 'clay')) {
      return finalize();
    }
  }

  // 1. Countertop-Only Slab (ZERO cabinet carcass, ZERO toe-kick — optional waterfall legs!)
  if (isCountertopOnlyElement(el)) {
    const isIslandTop = el.category === 'island' || el.type === 'island_base' || el.type === 'peninsula_base';
    const ctMat = resolveMat(
      isIslandTop ? bank.islandCountertop : bank.countertop,
      isIslandTop ? bank.specs.islandCountertop : bank.specs.countertops
    );
    const oh = el.overhang ?? { front: 0, back: 0, left: 0, right: 0 };
    const ctW = (el.width + oh.left + oh.right) * IN_TO_FT;
    const ctD = (el.depth + oh.front + oh.back) * IN_TO_FT;
    const ctShiftX = ((oh.right - oh.left) / 2) * IN_TO_FT;
    const ctShiftZ = ((oh.front - oh.back) / 2) * IN_TO_FT;

    const slab = makeBox(ctW, h, ctD, ctMat, bank.edgeLine, addEdges);
    slab.position.set(ctShiftX, h / 2, ctShiftZ);
    group.add(slab);

    // Optional waterfall stone legs down to floor (y = -el.elevation * IN_TO_FT)
    const dropH = el.elevation * IN_TO_FT;
    if (dropH > 0.1 && el.waterfallSides?.length) {
      const legT = Math.max(0.1, h);
      for (const side of el.waterfallSides) {
        if (side === 'left' || side === 'right') {
          const leg = makeBox(legT, dropH, ctD, ctMat, bank.edgeLine, addEdges);
          const lx = ctShiftX + (side === 'left' ? -ctW / 2 + legT / 2 : ctW / 2 - legT / 2);
          leg.position.set(lx, -dropH / 2, ctShiftZ);
          group.add(leg);
        } else {
          const leg = makeBox(ctW, dropH, legT, ctMat, bank.edgeLine, addEdges);
          const lz = ctShiftZ + (side === 'front' ? ctD / 2 - legT / 2 : -ctD / 2 + legT / 2);
          leg.position.set(ctShiftX, -dropH / 2, lz);
          group.add(leg);
        }
      }
    }
    return finalize();
  }

  // 2. Floating Open Shelf (uses shelves material, no doors/pulls/carcass)
  if (isFloatingShelfElement(el)) {
    const shelfMat = resolveMat(bank.shelf, bank.specs.shelves);
    const plank = makeBox(w, h, d, shelfMat, bank.edgeLine, addEdges);
    plank.position.set(0, h / 2, 0);
    group.add(plank);
    return finalize();
  }

  // 3. Blank Filler / Fascia / End Panels (no doors, drawers, pulls, or protruding toe-kick)
  if (isBlankPanelElement(el)) {
    const surfaceDefaultMat =
      el.category === 'island'
        ? bank.islandCabinet
        : el.category === 'upper_cabinet'
          ? bank.upperCabinet
          : el.category === 'tall_cabinet'
            ? bank.tallCabinet
            : bank.baseCabinet;
    const surfaceFallbackSpec =
      el.category === 'island'
        ? bank.specs.island
        : el.category === 'upper_cabinet'
          ? bank.specs.upperCabinets
          : el.category === 'tall_cabinet'
            ? bank.specs.tallCabinets
            : bank.specs.baseCabinets;
    const panelMat = resolveMat(surfaceDefaultMat, surfaceFallbackSpec);

    const panel = makeBox(w, h, d, panelMat, bank.edgeLine, addEdges);
    panel.position.set(0, h / 2, 0);
    group.add(panel);

    // For full-depth filler/fascia panels (e.g. cooktop apron, oven/microwave header at d=24"),
    // add a flush 3/4" front overlay so the blank face aligns seamlessly with adjacent door/drawer fronts!
    if (el.type === 'filler_panel' && el.depth > 2) {
      const frontThick = 0.065;
      const fascia = makeBox(
        Math.max(0.05, w - 0.02),
        Math.max(0.05, h - 0.02),
        frontThick,
        panelMat,
        bank.edgeLine,
        addEdges,
        false
      );
      fascia.position.set(0, h / 2, d / 2 + frontThick / 2);
      group.add(fascia);
    }
    return finalize();
  }

  // 4. Dining Tables (Rectangular 4-Leg & Round Pedestal)
  if (el.category === 'furniture') {
    const tableMat = resolveMat(bank.shelf, bank.specs.shelves);
    const topThick = Math.min(0.16, Math.max(0.1, 1.5 * IN_TO_FT));

    if (el.type === 'round_table') {
      const r = Math.min(w, d) / 2;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.99, topThick, 32), tableMat);
      top.position.set(0, h - topThick / 2, 0);
      top.castShadow = true;
      top.receiveShadow = true;
      group.add(top);

      // Underside mounting apron ring
      const apronH = 0.12;
      const apron = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.42, r * 0.36, apronH, 24),
        tableMat
      );
      apron.position.set(0, h - topThick - apronH / 2, 0);
      apron.castShadow = true;
      group.add(apron);

      // Sculpted central pedestal column
      const baseH = 0.14;
      const colH = Math.max(0.3, h - topThick - apronH - baseH);
      const colR = Math.min(0.32, r * 0.18);
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(colR * 0.85, colR * 1.15, colH, 20),
        tableMat
      );
      column.position.set(0, baseH + colH / 2, 0);
      column.castShadow = true;
      column.receiveShadow = true;
      group.add(column);

      // Circular base plinth
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.46, r * 0.5, baseH, 24),
        tableMat
      );
      plinth.position.set(0, baseH / 2, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      group.add(plinth);
      return finalize();
    }

    // Rectangular dining table: tabletop + recessed underside apron + 4 tapered legs
    const tabletop = makeBox(w, topThick, d, tableMat, bank.edgeLine, addEdges);
    tabletop.position.set(0, h - topThick / 2, 0);
    group.add(tabletop);

    const inset = Math.min(0.26, Math.min(w, d) * 0.1);
    const apronH = 0.2;
    const apronT = 0.08;
    const apronY = h - topThick - apronH / 2;
    const apronW = Math.max(0.2, w - inset * 2);
    const apronD = Math.max(0.2, d - inset * 2);

    for (const sz of [-1, 1]) {
      const rail = makeBox(apronW, apronH, apronT, tableMat, bank.edgeLine, addEdges, false);
      rail.position.set(0, apronY, sz * (apronD / 2 - apronT / 2));
      group.add(rail);
    }
    for (const sx of [-1, 1]) {
      const rail = makeBox(apronT, apronH, Math.max(0.1, apronD - apronT * 2), tableMat, bank.edgeLine, addEdges, false);
      rail.position.set(sx * (apronW / 2 - apronT / 2), apronY, 0);
      group.add(rail);
    }

    const legH = Math.max(0.3, h - topThick);
    const legTopR = 0.1;
    const legBotR = 0.068;
    const lxOff = Math.max(0.1, apronW / 2 - legTopR * 0.8);
    const lzOff = Math.max(0.1, apronD / 2 - legTopR * 0.8);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(legTopR, legBotR, legH, 10),
        tableMat
      );
      leg.position.set(sx * lxOff, legH / 2, sz * lzOff);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);
    }
    return finalize();
  }

  // 4b. Seating (Dining Chairs, Dining Benches, and Bar Stools)
  if (el.category === 'seating') {
    if (el.type === 'dining_chair') {
      const frameMat = resolveMat(bank.shelf, bank.specs.shelves);
      const seatMat = el.material ? frameMat : bank.stoolSeat;
      const seatTopY = Math.min(h * 0.62, 18 * IN_TO_FT);
      const seatThick = 0.11;
      const seatW = w * 0.92;
      const seatD = d * 0.86;

      // Seat cushion / contoured wood seat
      const seat = makeBox(seatW, seatThick, seatD, seatMat, bank.edgeLine, addEdges);
      seat.position.set(0, seatTopY - seatThick / 2, d * 0.04);
      group.add(seat);

      // 4 tapered hardwood legs
      const legH = Math.max(0.25, seatTopY - seatThick);
      const legX = seatW * 0.41;
      const legZFront = d * 0.04 + seatD * 0.39;
      const legZBack = d * 0.04 - seatD * 0.41;
      for (const [sx, lz, tiltZ] of [
        [-1, legZFront, -0.04],
        [1, legZFront, -0.04],
        [-1, legZBack, 0.05],
        [1, legZBack, 0.05],
      ] as const) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.036, legH, 8), frameMat);
        leg.position.set(sx * legX, legH / 2, lz);
        leg.rotation.x = tiltZ;
        leg.castShadow = true;
        leg.receiveShadow = true;
        group.add(leg);
      }

      // Backrest stiles rising from seat to total chair height along -Z (back edge)
      const backH = Math.max(0.4, h - seatTopY);
      const backZ = legZBack - 0.05;
      for (const sx of [-1, 1]) {
        const stile = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, backH, 8), frameMat);
        stile.position.set(sx * legX, seatTopY + backH / 2, backZ);
        stile.rotation.x = -0.08;
        stile.castShadow = true;
        group.add(stile);
      }

      // Curved/slatted upper backrest panel
      const backPanelH = backH * 0.46;
      const backPanel = makeBox(seatW * 0.94, backPanelH, 0.075, frameMat, bank.edgeLine, addEdges);
      backPanel.position.set(0, h - backPanelH / 2 - 0.04, backZ - 0.04);
      backPanel.rotation.x = -0.08;
      group.add(backPanel);

      // Mid back rail
      const midRail = makeBox(seatW * 0.88, 0.08, 0.06, frameMat, bank.edgeLine, false, false);
      midRail.position.set(0, seatTopY + backH * 0.28, backZ - 0.01);
      group.add(midRail);
      return finalize();
    }

    if (el.type === 'dining_bench') {
      const benchMat = resolveMat(bank.shelf, bank.specs.shelves);
      const plankT = 0.13;
      const plank = makeBox(w, plankT, d, benchMat, bank.edgeLine, addEdges);
      plank.position.set(0, h - plankT / 2, 0);
      group.add(plank);

      // Underside stretcher beam
      const beam = makeBox(Math.max(0.2, w - 0.4), 0.12, 0.09, benchMat, bank.edgeLine, addEdges, false);
      beam.position.set(0, h - plankT - 0.06, 0);
      group.add(beam);

      // 4 slightly splayed solid wood legs
      const legH = Math.max(0.3, h - plankT);
      const lx = Math.max(0.15, w / 2 - 0.32);
      const lz = Math.max(0.12, d / 2 - 0.2);
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, legH, 8), benchMat);
        leg.position.set(sx * lx, legH / 2, sz * lz);
        leg.rotation.z = sx * 0.06;
        leg.rotation.x = -sz * 0.05;
        leg.castShadow = true;
        leg.receiveShadow = true;
        group.add(leg);
      }
      return finalize();
    }

    const seatH = Math.max(1.5, h);
    const r = Math.min(w, d) * 0.44;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, 0.14, 20), bank.stoolSeat);
    seat.position.set(0, seatH - 0.07, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    group.add(seat);

    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.03, seatH - 0.1, 8),
        bank.stoolLeg
      );
      leg.position.set(sx * r * 0.62, (seatH - 0.1) / 2, sz * r * 0.62);
      leg.rotation.z = sx * 0.06;
      leg.rotation.x = -sz * 0.06;
      leg.castShadow = true;
      group.add(leg);
    }

    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.64, 0.028, 8, 24), bank.stoolLeg);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, seatH * 0.34, 0);
    group.add(ring);

    const back = makeBox(r * 1.45, 0.32, 0.08, bank.stoolSeat, bank.edgeLine, addEdges);
    back.position.set(0, seatH + 0.24, -r * 0.72);
    group.add(back);
    return finalize();
  }

  // 5. Undermount Sink + Gooseneck Faucet
  if (el.type === 'sink') {
    const basin = makeBox(w * 0.92, h * 0.7, d * 0.78, bank.stainless, bank.edgeLine, addEdges, false);
    basin.position.set(0, h - (h * 0.7) / 2 - 0.02, 0);
    group.add(basin);

    const rim = makeBox(w * 0.86, 0.04, d * 0.7, bank.darkGlass, bank.edgeLine, false, false);
    rim.position.set(0, h + 0.01, 0);
    group.add(rim);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.95, 12), bank.hardware);
    stem.position.set(0, h + 0.48, -d * 0.42);
    stem.castShadow = true;
    group.add(stem);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 10, 20, Math.PI), bank.hardware);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(0, h + 0.95, -d * 0.42 + 0.26);
    group.add(arch);

    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.24, 10), bank.hardware);
    spout.position.set(0, h + 0.83, -d * 0.42 + 0.52);
    group.add(spout);
    return finalize();
  }

  // 6. Chimney / Insert Range Hood
  if (el.type === 'range_hood') {
    const canopyH = h * 0.45;
    const flueH = h - canopyH;
    const canopy = makeBox(w, canopyH, d, bank.stainless, bank.edgeLine, addEdges);
    canopy.position.set(0, canopyH / 2, 0);
    group.add(canopy);

    if (flueH > 0.35) {
      const flue = makeBox(w * 0.42, flueH, d * 0.56, bank.stainless, bank.edgeLine, addEdges);
      flue.position.set(0, canopyH + flueH / 2, -d * 0.16);
      group.add(flue);
    }

    const hoodLight = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.65, 0.03, 0.18),
      bank.lightGlow
    );
    hoodLight.position.set(0, 0.02, 0);
    group.add(hoodLight);
    return finalize();
  }

  // 7. Standalone Drop-In Cooktop (elevation > 12", no wood cabinet carcass!)
  if (el.type === 'cooktop' && el.elevation > 12) {
    // Recess under-counter chassis slightly inward so a front blank fascia panel conceals it cleanly
    const chassis = makeBox(w * 0.9, Math.max(0.15, h - 0.05), d * 0.8, bank.darkGlass, bank.edgeLine, false, false);
    chassis.position.set(0, (h - 0.05) / 2, -d * 0.06);
    group.add(chassis);

    // Flush ceramic glass surface sitting at counter height (36" or top of element)
    const topY = Math.max(h, (36 - el.elevation) * IN_TO_FT);
    const glassTop = makeBox(w * 0.98, 0.035, d * 0.94, bank.darkGlass, bank.edgeLine, addEdges, false);
    glassTop.position.set(0, topY + 0.018, 0);
    group.add(glassTop);

    const cols = el.width >= 34 ? 3 : 2;
    for (let c = 0; c < cols; c++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.012, 6, 22),
        bank.stainless
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(
        -w * 0.3 + (c / Math.max(1, cols - 1)) * w * 0.6,
        topY + 0.038,
        c % 2 === 0 ? 0.12 : -0.14
      );
      group.add(ring);
    }
    return finalize();
  }

  // 8. Standalone Built-In Wall Oven (stainless/black glass front, no wood carcass!)
  if (el.type === 'wall_oven') {
    const body = makeBox(w, h, d, bank.stainless, bank.edgeLine, addEdges);
    body.position.set(0, h / 2, 0);
    group.add(body);

    // Top digital control bezel
    const ctrl = makeBox(w * 0.94, h * 0.15, 0.06, bank.darkGlass, bank.edgeLine, false, false);
    ctrl.position.set(0, h * 0.9, d / 2 + 0.03);
    group.add(ctrl);

    // Main oven glass door
    const win = makeBox(w * 0.9, h * 0.72, 0.06, bank.darkGlass, bank.edgeLine, addEdges, false);
    win.position.set(0, h * 0.42, d / 2 + 0.03);
    group.add(win);

    const handle = makeBox(w * 0.78, 0.045, 0.1, bank.stainless, bank.edgeLine, false, false);
    handle.position.set(0, h * 0.73, d / 2 + 0.085);
    group.add(handle);
    return finalize();
  }

  // 9. Standalone Built-In Microwave Drawer (when mounted above floor or short height < 24")
  if (el.type === 'microwave_drawer' && (el.elevation > 0 || el.height < 24)) {
    const panelReady = isAppliancePanelReady(el, option);
    const body = makeBox(w, h, d, panelReady ? bank.baseCabinet : bank.stainless, bank.edgeLine, addEdges);
    body.position.set(0, h / 2, 0);
    group.add(body);

    const glass = makeBox(w * 0.9, h * 0.72, 0.055, bank.darkGlass, bank.edgeLine, addEdges, false);
    glass.position.set(0, h * 0.44, d / 2 + 0.03);
    group.add(glass);

    const handle = makeBox(w * 0.76, 0.04, 0.09, panelReady ? bank.hardware : bank.stainless, bank.edgeLine, false, false);
    handle.position.set(0, h * 0.76, d / 2 + 0.08);
    group.add(handle);
    return finalize();
  }

  // 10. Refrigerator (Supports Panel-Ready cabinetry overlay OR Stainless Steel!)
  if (el.type === 'refrigerator') {
    const panelReady = isAppliancePanelReady(el, option);
    const frontMat = panelReady
      ? resolveMat(bank.tallCabinet, bank.specs.tallCabinets)
      : bank.stainless;
    const body = makeBox(w, h, d, panelReady ? frontMat : bank.stainless, bank.edgeLine, addEdges);
    body.position.set(0, h / 2, 0);
    group.add(body);

    const doorThick = 0.08;
    const zFront = d / 2 + doorThick / 2;
    const upperH = h * 0.64;
    const lowerH = h * 0.32;
    const pullMat = panelReady ? bank.hardware : bank.stainless;

    for (const side of [-1, 1]) {
      const door = makeBox(w / 2 - 0.035, upperH, doorThick, frontMat, bank.edgeLine, addEdges, false);
      door.position.set(side * (w / 4), h - upperH / 2 - 0.03, zFront);
      group.add(door);

      const handle = makeBox(0.045, upperH * 0.44, 0.08, pullMat, bank.edgeLine, false, false);
      handle.position.set(side * 0.14, h - upperH * 0.55, zFront + 0.065);
      group.add(handle);
    }

    const freezer = makeBox(w - 0.04, lowerH, doorThick, frontMat, bank.edgeLine, addEdges, false);
    freezer.position.set(0, lowerH / 2 + 0.03, zFront);
    group.add(freezer);

    const fHandle = makeBox(w * 0.62, 0.045, 0.08, pullMat, bank.edgeLine, false, false);
    fHandle.position.set(0, lowerH - 0.12, zFront + 0.065);
    group.add(fHandle);
    return finalize();
  }

  // 11. Slide-in / Pro Range
  if (el.type === 'range') {
    const body = makeBox(w, h - 0.06, d, bank.stainless, bank.edgeLine, addEdges);
    body.position.set(0, (h - 0.06) / 2, 0);
    group.add(body);

    const topPlate = makeBox(w - 0.06, 0.08, d - 0.08, bank.darkGlass, bank.edgeLine, addEdges, false);
    topPlate.position.set(0, h - 0.04, 0);
    group.add(topPlate);

    const cols = el.width >= 36 ? 3 : 2;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cols; c++) {
        const bx = -w / 2 + (w * (c + 0.5)) / cols;
        const bz = -d * 0.22 + r * d * 0.44;
        const burner = new THREE.Mesh(
          new THREE.TorusGeometry(0.18, 0.025, 8, 18),
          bank.stoolLeg
        );
        burner.rotation.x = Math.PI / 2;
        burner.position.set(bx, h + 0.015, bz);
        group.add(burner);
      }
    }

    const ovenWin = makeBox(w * 0.76, h * 0.45, 0.05, bank.darkGlass, bank.edgeLine, false, false);
    ovenWin.position.set(0, h * 0.44, d / 2 + 0.025);
    group.add(ovenWin);

    const handle = makeBox(w * 0.78, 0.05, 0.1, bank.stainless, bank.edgeLine, false, false);
    handle.position.set(0, h * 0.71, d / 2 + 0.08);
    group.add(handle);

    const knobCount = el.width >= 36 ? 6 : 4;
    for (let k = 0; k < knobCount; k++) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 12), bank.hardware);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(-w * 0.36 + (k / Math.max(1, knobCount - 1)) * w * 0.72, h * 0.88, d / 2 + 0.04);
      group.add(knob);
    }
    return finalize();
  }

  // 12. Dishwasher (Panel-Ready cabinetry overlay OR Stainless Steel!)
  if (el.type === 'dishwasher') {
    const panelReady = isAppliancePanelReady(el, option);
    const frontMat = panelReady
      ? resolveMat(bank.baseCabinet, bank.specs.baseCabinets)
      : bank.stainless;
    const toeH = 4 * IN_TO_FT;
    const ctH = el.countertop ? 1.5 * IN_TO_FT : 0;
    const boxH = Math.max(0.2, h - toeH - ctH);

    const tk = makeBox(w - 0.04, toeH, Math.max(0.2, d - 3 * IN_TO_FT), bank.toeKick, bank.edgeLine, addEdges, false);
    tk.position.set(0, toeH / 2, -1.5 * IN_TO_FT);
    group.add(tk);

    const body = makeBox(w, boxH, d, frontMat, bank.edgeLine, addEdges);
    body.position.set(0, toeH + boxH / 2, 0);
    group.add(body);

    buildSingleDoorFront(
      group,
      0,
      toeH + boxH / 2,
      d / 2,
      1,
      w - 0.06,
      boxH - 0.06,
      panelReady ? 'shaker' : 'solid',
      frontMat,
      bank,
      addEdges
    );

    const pull = makeBox(
      Math.min(0.9, w * 0.55),
      0.04,
      0.06,
      panelReady ? bank.hardware : bank.stainless,
      bank.edgeLine,
      false,
      false
    );
    pull.position.set(0, toeH + boxH - 0.24, d / 2 + 0.11);
    group.add(pull);

    if (el.countertop) {
      const oh = el.overhang ?? { front: 1.5, back: 0, left: 0, right: 0 };
      const ctW = (el.width + oh.left + oh.right) * IN_TO_FT;
      const ctD = (el.depth + oh.front + oh.back) * IN_TO_FT;
      const slab = makeBox(ctW, ctH, ctD, bank.countertop, bank.edgeLine, addEdges);
      slab.position.set(((oh.right - oh.left) / 2) * IN_TO_FT, h - ctH / 2, ((oh.front - oh.back) / 2) * IN_TO_FT);
      group.add(slab);
    }
    return finalize();
  }

  // 13. Standard Cabinets, Uppers (with Glass / Reeded-Glass Display support!), Islands, Tall Towers, Floor-Standing Cooktop Bases
  const isIsland = el.category === 'island';
  const isUpper = el.category === 'upper_cabinet';
  const isTall = el.category === 'tall_cabinet';
  const hasToeKick = !isUpper && el.elevation === 0 && el.height >= 12;
  const toeH = hasToeKick ? 4 * IN_TO_FT : 0;
  const hasCounter = el.countertop || (el.type === 'cooktop' && el.elevation === 0);
  const ctH = hasCounter ? 1.5 * IN_TO_FT : 0;
  const cooktopApronH = el.type === 'cooktop' ? 4 * IN_TO_FT : 0;

  const cabMat = isIsland
    ? resolveMat(bank.islandCabinet, bank.specs.island)
    : isUpper
      ? resolveMat(bank.upperCabinet, bank.specs.upperCabinets)
      : isTall
        ? resolveMat(bank.tallCabinet, bank.specs.tallCabinets)
        : el.type === 'wine_cooler'
          ? bank.stainless
          : resolveMat(bank.baseCabinet, bank.specs.baseCabinets);

  // Recessed Toe-Kick (using separate toeKicks material!)
  if (toeH > 0) {
    const tkD = Math.max(0.2, d - 3 * IN_TO_FT);
    const tk = makeBox(w - 0.04, toeH, tkD, bank.toeKick, bank.edgeLine, addEdges, false);
    tk.position.set(0, toeH / 2, -1.5 * IN_TO_FT);
    group.add(tk);
  }

  const boxH = Math.max(0.15, h - toeH - ctH);
  const doorStyle = el.doorStyle ?? 'shaker';
  const isOpen =
    doorOverride === 'open'
      ? true
      : doorOverride === 'closed'
        ? false
        : Boolean(el.doorsOpen);

  // Retractable Pocket-Door Cabinet (coffee bar / breakfast pantry / countertop appliance garage)
  if (el.doorMechanism === 'pocket' && el.doors > 0 && el.type !== 'oven_tall' && el.type !== 'wine_cooler') {
    buildPocketDoorCabinet3D(group, el, w, boxH, d, toeH, cabMat, bank, addEdges, isOpen);
    if (hasCounter) {
      const oh = el.overhang ?? { front: 1.5, back: 0, left: 0, right: 0 };
      const ctW = (el.width + oh.left + oh.right) * IN_TO_FT;
      const ctD = (el.depth + oh.front + oh.back) * IN_TO_FT;
      const ctShiftX = ((oh.right - oh.left) / 2) * IN_TO_FT;
      const ctShiftZ = ((oh.front - oh.back) / 2) * IN_TO_FT;
      const ctMat = isIsland ? bank.islandCountertop : bank.countertop;
      const slab = makeBox(ctW, ctH, ctD, ctMat, bank.edgeLine, addEdges);
      slab.position.set(ctShiftX, h - ctH / 2, ctShiftZ);
      group.add(slab);
    }
    return finalize();
  }

  const isDisplayCabinet =
    doorStyle === 'glass' ||
    doorStyle === 'reeded_glass' ||
    doorStyle === 'mullion_glass' ||
    doorStyle === 'open' ||
    (isOpen && el.doors > 0 && el.type !== 'oven_tall' && el.type !== 'wine_cooler');

  if (isDisplayCabinet) {
    buildHollowDisplayCarcass(
      group,
      w,
      boxH,
      d,
      toeH,
      cabMat,
      bank.shelf,
      bank,
      addEdges,
      Boolean(el.interiorLight)
    );
  } else {
    const carcass = makeBox(w, boxH, d, cabMat, bank.edgeLine, addEdges);
    carcass.position.set(0, toeH + boxH / 2, 0);
    group.add(carcass);
  }

  // Countertop slab with exact overhang (+ optional island waterfall sides!)
  if (hasCounter) {
    const oh = el.overhang ?? { front: 1.5, back: 0, left: 0, right: 0 };
    const ctW = (el.width + oh.left + oh.right) * IN_TO_FT;
    const ctD = (el.depth + oh.front + oh.back) * IN_TO_FT;
    const ctShiftX = ((oh.right - oh.left) / 2) * IN_TO_FT;
    const ctShiftZ = ((oh.front - oh.back) / 2) * IN_TO_FT;
    const ctMat = isIsland ? bank.islandCountertop : bank.countertop;
    const slab = makeBox(ctW, ctH, ctD, ctMat, bank.edgeLine, addEdges);
    slab.position.set(ctShiftX, h - ctH / 2, ctShiftZ);
    group.add(slab);

    if (el.waterfallSides?.length) {
      const legT = Math.max(0.1, ctH);
      const legH = Math.max(0.2, h - ctH);
      for (const side of el.waterfallSides) {
        if (side === 'left' || side === 'right') {
          const leg = makeBox(legT, legH, ctD, ctMat, bank.edgeLine, addEdges);
          const lx = ctShiftX + (side === 'left' ? -ctW / 2 + legT / 2 : ctW / 2 - legT / 2);
          leg.position.set(lx, legH / 2, ctShiftZ);
          group.add(leg);
        }
      }
    }
  }

  // Combined floor-standing Cooktop Base (glass top + 4" ventilation apron)
  if (el.type === 'cooktop') {
    const glassTop = makeBox(w * 0.88, 0.025, d * 0.82, bank.darkGlass, bank.edgeLine, addEdges, false);
    glassTop.position.set(0, h + 0.012, 0);
    group.add(glassTop);

    for (let c = 0; c < 3; c++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.18, 0.012, 6, 20),
        bank.stainless
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(-w * 0.28 + c * w * 0.28, h + 0.028, c === 1 ? -0.15 : 0.14);
      group.add(ring);
    }

    const apron = makeBox(w - 0.04, cooktopApronH, 0.05, bank.stainless, bank.edgeLine, addEdges, false);
    apron.position.set(0, h - ctH - cooktopApronH / 2, d / 2 + 0.025);
    group.add(apron);
  }

  // Built-in Double Wall Oven Tower doors
  if (el.type === 'oven_tall') {
    for (const yFrac of [0.38, 0.64]) {
      const oven = makeBox(w * 0.86, h * 0.21, 0.07, bank.darkGlass, bank.edgeLine, addEdges, false);
      oven.position.set(0, h * yFrac, d / 2 + 0.04);
      group.add(oven);
      const handle = makeBox(w * 0.72, 0.04, 0.08, bank.stainless, bank.edgeLine, false, false);
      handle.position.set(0, h * yFrac + h * 0.075, d / 2 + 0.09);
      group.add(handle);
    }
    return finalize();
  }

  // Wine Cooler glass front
  if (el.type === 'wine_cooler') {
    const glass = makeBox(w * 0.84, boxH * 0.86, 0.06, bank.darkGlass, bank.edgeLine, addEdges, false);
    glass.position.set(0, toeH + boxH / 2, d / 2 + 0.03);
    group.add(glass);
    return finalize();
  }

  // Front face doors/drawers (unequal heights/widths + shaker/glass/reeded-glass + open/closed state!)
  const frontFaceCfg = resolveElementFaceConfig(el, 'front');
  const frontBodyH = Math.max(0.15, boxH - cooktopApronH);
  addCabinetFaceDetails(
    group,
    d / 2,
    1,
    w,
    toeH,
    frontBodyH,
    frontFaceCfg,
    cabMat,
    bank,
    addEdges,
    isOpen,
    d
  );

  // Independent Island / Peninsula Back Face
  if (isIsland) {
    const backFaceCfg = resolveElementFaceConfig(el, 'back');
    addCabinetFaceDetails(
      group,
      -d / 2,
      -1,
      w,
      toeH,
      boxH,
      backFaceCfg,
      cabMat,
      bank,
      addEdges,
      isOpen,
      d
    );
  }

  return finalize();
}

// ==================== MAIN SCENE BUILDER ====================

export function buildKitchenScene(
  project: Project,
  option: DesignOption,
  style: RenderStyle3D,
  mood: LightingMood3D,
  selectedElementId?: string,
  doorOverride: DoorStateOverride3D = 'auto'
): BuiltKitchenScene {
  const root = new THREE.Group();
  const spaceType = project.meta.spaceType ?? 'kitchen';
  const isExterior = spaceType === 'exterior';
  const isCloset = spaceType === 'closet';
  const bank = createMaterialBank(option, style);
  const addEdges = style === 'clay';

  const roomW = project.room.width * IN_TO_FT;
  const roomD = project.room.depth * IN_TO_FT;
  const roomH = project.room.ceilingHeight * IN_TO_FT;
  const roomCenter = new THREE.Vector3(roomW / 2, roomH / 2, roomD / 2);

  // 1. Floor / Ground Plane (defaults to lush grass lawn on exterior yards!)
  let floorMat: THREE.Material = bank.floor;
  if (isExterior && style !== 'clay' && !option.finishPalette.materials?.floor) {
    const lawnTex = makeLawnTexture('#5b8a47', '#4b7839', Math.max(1, Math.max(roomW, roomD) / 20));
    if (lawnTex) bank.textures.push(lawnTex);
    const lawnMat = new THREE.MeshStandardMaterial({
      color: lawnTex ? 0xffffff : 0x5b8a47,
      map: lawnTex,
      roughness: 0.92,
    });
    bank.materials.push(lawnMat);
    floorMat = lawnMat;
  }
  const floor = makeBox(roomW + 0.8, 0.25, roomD + 0.8, floorMat, bank.edgeLine, addEdges, false);
  floor.position.set(roomW / 2, -0.125, roomD / 2);
  root.add(floor);

  // 2. Ceiling Group (omitted on Exterior / Yard projects so open sky pours in!)
  const ceilingGroup = new THREE.Group();
  if (!isExterior) {
    const ceilingSlab = makeBox(roomW + 0.8, 0.25, roomD + 0.8, bank.ceiling, bank.edgeLine, addEdges, false);
    ceilingSlab.position.set(roomW / 2, roomH + 0.125, roomD / 2);
    ceilingGroup.add(ceilingSlab);
  }
  root.add(ceilingGroup);

  // 3. Walls / Exterior House Facade & Fences with Cutout Openings
  const { walls } = getEffectiveWalls(project.room, option);
  const openings = getEffectiveOpenings(project.room, option);
  const cutawayWalls: CutawayWallRef[] = [];

  for (const w of walls) {
    const ref = buildWallWithOpenings(w, openings, bank, addEdges, roomCenter, isExterior, style);
    cutawayWalls.push(ref);
    root.add(ref.group);
  }

  // 4. Backsplash strips (Kitchen only)
  for (const el of isExterior || isCloset ? [] : option.elements) {
    if (!el.countertop || el.category === 'island' || el.category === 'upper_cabinet') continue;
    if (isCountertopOnlyElement(el) && !el.wallId) continue;
    const fp = getElementFootprint(el);
    const wallObj = walls.find((w) => w.id === el.wallId);
    let alongCenter = 0;
    if (wallObj) {
      const wLen = getWallLength(wallObj) || 1;
      const ux = (wallObj.x2 - wallObj.x1) / wLen;
      const uy = (wallObj.y2 - wallObj.y1) / wLen;
      alongCenter = (fp.cx - wallObj.x1) * ux + (fp.cy - wallObj.y1) * uy;
    }

    type TileRect = { left: number; right: number; bottom: number; top: number };
    let pieces: TileRect[] = [{
      left: alongCenter - el.width / 2,
      right: alongCenter + el.width / 2,
      bottom: 36,
      top: Math.min(54, project.room.ceilingHeight),
    }];
    for (const op of openings) {
      if (!wallObj || op.wallId !== wallObj.id) continue;
      const cut = {
        left: op.offset, right: op.offset + op.width,
        bottom: op.sillHeight, top: op.sillHeight + op.height,
      };
      pieces = pieces.flatMap((rect): TileRect[] => {
        const left = Math.max(rect.left, cut.left);
        const right = Math.min(rect.right, cut.right);
        const bottom = Math.max(rect.bottom, cut.bottom);
        const top = Math.min(rect.top, cut.top);
        if (right <= left || top <= bottom) return [rect];
        return [
          { ...rect, right: left },
          { ...rect, left: right },
          { left, right, bottom: rect.bottom, top: bottom },
          { left, right, bottom: top, top: rect.top },
        ].filter((part) => part.right > part.left && part.top > part.bottom);
      });
    }

    const holder = new THREE.Group();
    holder.name = `backsplash-${el.id}`;
    holder.position.set(fp.cx * IN_TO_FT, 0, fp.cy * IN_TO_FT);
    holder.rotation.y = -(el.rotation * Math.PI) / 180;
    for (const rect of pieces) {
      if (rect.top <= rect.bottom) continue;
      const bs = makeBox(
        (rect.right - rect.left) * IN_TO_FT,
        (rect.top - rect.bottom) * IN_TO_FT,
        0.03, bank.backsplash, bank.edgeLine, false, false
      );
      bs.position.set(
        ((rect.left + rect.right) / 2 - alongCenter) * IN_TO_FT,
        (rect.bottom + rect.top) / 2 * IN_TO_FT,
        -(el.depth * IN_TO_FT) / 2 + 0.02
      );
      holder.add(bs);
    }
    const wallRef = cutawayWalls.find((cw) => cw.wallId === el.wallId);
    if (wallRef) wallRef.attachedGroups.push(holder);
    root.add(holder);
  }

  // 5. Cabinets, Islands, Countertops, Shelves, Appliances & Stools
  const obstacles: ObstacleBox2D[] = [];
  const selectableMeshes: THREE.Object3D[] = [];
  const customModelSlots: CustomModelSlot[] = [];

  for (const el of option.elements) {
    const elGroup = buildElement3D(
      el,
      option,
      bank,
      addEdges,
      Boolean(selectedElementId && selectedElementId === el.id),
      style,
      customModelSlots,
      doorOverride
    );
    root.add(elGroup);
    selectableMeshes.push(elGroup);

    if (
      el.elevation < 30 &&
      el.category !== 'fixture' &&
      el.category !== 'seating' &&
      el.category !== 'upper_cabinet' &&
      el.type !== 'full_mirror' &&
      !isCountertopOnlyElement(el) &&
      !isFloatingShelfElement(el) &&
      !isGroundSurfaceElement(el) &&
      !isOverheadExteriorElement(el)
    ) {
      const fp = getElementFootprint(el);
      obstacles.push({
        minX: fp.x * IN_TO_FT,
        maxX: (fp.x + fp.w) * IN_TO_FT,
        minZ: fp.y * IN_TO_FT,
        maxZ: (fp.y + fp.h) * IN_TO_FT,
      });
    }
  }

  // 6. Glowing MEP Lighting Layer
  const mepLightingGroup = new THREE.Group();
  const mepLights: THREE.PointLight[] = [];
  const isEvening = mood === 'evening';

  for (const m of option.mep) {
    const mx = m.x * IN_TO_FT;
    const mz = m.y * IN_TO_FT;
    const my = m.elevation * IN_TO_FT;

    if (m.type === 'recessed_light') {
      const fixture = new THREE.Group();
      const trim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.05, 18),
        bank.wallTrim
      );
      trim.position.set(mx, roomH - 0.035, mz);
      fixture.add(trim);

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.055, 18),
        bank.lightGlow
      );
      lens.position.set(mx, roomH - 0.05, mz);
      fixture.add(lens);
      ceilingGroup.add(fixture);

      if (mepLights.length < 4) {
        const pl = new THREE.PointLight(0xffe7c2, isEvening ? 10 : 3.5, 14, 1.8);
        pl.position.set(mx, roomH - 0.4, mz);
        mepLightingGroup.add(pl);
        mepLights.push(pl);
      }
    } else if (m.type === 'pendant_light') {
      const dropLen = Math.max(0.4, roomH - my);
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 14), bank.hardware);
      canopy.position.set(mx, roomH - 0.025, mz);
      mepLightingGroup.add(canopy);

      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, dropLen, 8),
        bank.hardware
      );
      stem.position.set(mx, my + dropLen / 2, mz);
      mepLightingGroup.add(stem);

      const shade = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        bank.hardware
      );
      shade.position.set(mx, my + 0.12, mz);
      shade.castShadow = true;
      mepLightingGroup.add(shade);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), bank.lightGlow);
      bulb.position.set(mx, my + 0.06, mz);
      mepLightingGroup.add(bulb);

      const pl = new THREE.PointLight(0xffdba6, isEvening ? 14 : 4.5, 11, 1.8);
      pl.position.set(mx, my - 0.15, mz);
      mepLightingGroup.add(pl);
      mepLights.push(pl);
    } else if (m.type === 'under_cabinet_light') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.08), bank.lightGlow);
      bar.position.set(mx, my - 0.03, mz);
      mepLightingGroup.add(bar);
    }
  }
  // Warm firelight glow for outdoor fire pits (especially cozy in Evening mood!)
  for (const el of option.elements) {
    if (el.type === 'fire_pit') {
      const fp = getElementFootprint(el);
      const fireLight = new THREE.PointLight(0xff7d29, isEvening ? 18 : 4, 16, 1.7);
      fireLight.position.set(fp.cx * IN_TO_FT, (el.elevation + el.height + 8) * IN_TO_FT, fp.cy * IN_TO_FT);
      mepLightingGroup.add(fireLight);
      mepLights.push(fireLight);
    }
  }
  root.add(mepLightingGroup);

  // 7. Studio, Outdoor Physical Sky & Daylight Lighting Rig
  const isUltra = style === 'ultra';

  if (isExterior && style !== 'clay') {
    const sky = new Sky();
    sky.name = 'exterior-sky-dome';
    sky.scale.setScalar(260);
    const skyUniforms = sky.material.uniforms;
    skyUniforms['turbidity'].value = isEvening ? 8.5 : 3.2;
    skyUniforms['rayleigh'].value = isEvening ? 2.6 : 1.4;
    skyUniforms['mieCoefficient'].value = isEvening ? 0.008 : 0.004;
    skyUniforms['mieDirectionalG'].value = 0.82;
    const phi = THREE.MathUtils.degToRad(90 - (isEvening ? 6 : 38));
    const theta = THREE.MathUtils.degToRad(142);
    const sunVec = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    skyUniforms['sunPosition'].value.copy(sunVec);
    root.add(sky);
  }

  // In Ultra PBR mode, add subtle soft daylight fill spilling through indoor window openings
  if (isUltra && !isExterior && !isEvening) {
    let winLightCount = 0;
    for (const op of openings) {
      if (winLightCount >= 2) break;
      if (op.type !== 'window' && op.type !== 'cased_opening') continue;
      const wallObj = walls.find((w) => w.id === op.wallId);
      if (!wallObj) continue;
      const wLen = getWallLength(wallObj) || 1;
      const ux = (wallObj.x2 - wallObj.x1) / wLen;
      const uy = (wallObj.y2 - wallObj.y1) / wLen;
      const nx = -uy;
      const ny = ux;
      const midOff = op.offset + op.width / 2;
      const wx = (wallObj.x1 + ux * midOff + nx * 18) * IN_TO_FT;
      const wz = (wallObj.y1 + uy * midOff + ny * 18) * IN_TO_FT;
      const wy = (op.sillHeight + op.height * 0.55) * IN_TO_FT;
      const winFill = new THREE.PointLight(0xeef6ff, 0.85, 11, 2.0);
      winFill.position.set(wx, wy, wz);
      root.add(winFill);
      winLightCount++;
    }
  }

  const ambientLight = new THREE.AmbientLight(
    isEvening ? 0x3b4252 : 0xffffff,
    isEvening ? 0.34 : style === 'clay' ? 0.72 : isExterior ? 0.46 : isUltra ? 0.28 : 0.48
  );
  root.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(
    isEvening ? 0x475569 : isExterior ? 0xdbeeff : 0xf0f6ff,
    isEvening ? 0x26201a : isExterior ? 0x739464 : 0xd6c7b2,
    isEvening ? 0.28 : isExterior ? 0.54 : isUltra ? 0.44 : 0.55
  );
  hemiLight.position.set(roomW / 2, roomH + 4, roomD / 2);
  root.add(hemiLight);

  const shadowExtent = Math.max(16, Math.max(roomW, roomD) * 0.85);
  const sunLight = new THREE.DirectionalLight(
    isEvening ? 0xffb870 : 0xfffaf0,
    isEvening ? (isExterior ? 0.8 : 0.42) : style === 'clay' ? 1.1 : isExterior ? 1.45 : isUltra ? 1.25 : 1.28
  );
  sunLight.position.set(roomW * 0.85, Math.max(roomH * 1.9, 18), -roomD * 0.45);
  sunLight.target.position.set(roomW / 2, 2, roomD / 2);
  sunLight.castShadow = true;
  const shadowRes = isUltra ? 2048 : 1024;
  sunLight.shadow.mapSize.width = shadowRes;
  sunLight.shadow.mapSize.height = shadowRes;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = Math.max(45, shadowExtent * 3);
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  root.add(sunLight);
  root.add(sunLight.target);

  const dispose = () => {
    const bankMatSet = new Set<THREE.Material>(bank.materials);
    const bankTexSet = new Set<THREE.Texture>(bank.textures);
    const extraMats = new Set<THREE.Material>();
    const extraTex = new Set<THREE.Texture>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (!bankMatSet.has(m)) extraMats.add(m);
        }
      }
    });
    extraMats.forEach((m) => {
      for (const val of Object.values(m)) {
        if (val instanceof THREE.Texture && !bankTexSet.has(val)) extraTex.add(val);
      }
      m.dispose();
    });
    extraTex.forEach((t) => t.dispose());
    bank.textures.forEach((t) => t.dispose());
    bank.materials.forEach((m) => m.dispose());
  };

  return {
    root,
    cutawayWalls,
    ceilingGroup,
    mepLightingGroup,
    selectableMeshes,
    customModelSlots,
    ambientLight,
    hemiLight,
    sunLight,
    mepLights,
    obstacles,
    roomCenter,
    roomSizeFt: { width: roomW, depth: roomD, height: roomH },
    dispose,
  };
}
