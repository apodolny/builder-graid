import * as THREE from 'three';
import {
  computeFrontSegments,
  getEffectiveOpenings,
  getEffectiveWalls,
  getElementFootprint,
  getWallLength,
  resolveElementFaceConfig,
} from '@shared/geometry';
import type { DesignOption, KitchenElement, Opening, Project, Wall } from '@shared/schema';

export const IN_TO_FT = 1 / 12;

export type RenderStyle3D = 'realistic' | 'clay';
export type LightingMood3D = 'daylight' | 'evening';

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

export interface BuiltKitchenScene {
  root: THREE.Group;
  cutawayWalls: CutawayWallRef[];
  ceilingGroup: THREE.Group;
  mepLightingGroup: THREE.Group;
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

function makeWoodTexture(baseHex: string, grainHex: string, horizontal = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = grainHex;
  ctx.globalAlpha = 0.18;
  for (let i = 0; i < 64; i++) {
    ctx.lineWidth = 0.8 + (i % 3) * 0.6;
    ctx.beginPath();
    if (horizontal) {
      const y = (i / 64) * 256;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + Math.sin(i) * 3, 170, y - Math.cos(i) * 3, 256, y);
    } else {
      const x = (i / 64) * 256;
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + Math.sin(i) * 3, 85, x - Math.cos(i) * 3, 170, x, 256);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorPlankTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const tones = ['#c8a87e', '#bfa075', '#cca980', '#b8986e', '#c5a47a'];
  const plankH = 64;

  // Base fill so no edge seam is ever left transparent/black
  ctx.fillStyle = tones[0];
  ctx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 8; row++) {
    const offset = (row % 3) * 140;
    for (let col = -2; col < 4; col++) {
      const x = col * 256 + offset;
      const y = row * plankH;
      const idx = (((row * 3 + col) % tones.length) + tones.length) % tones.length;
      ctx.fillStyle = tones[idx];
      ctx.fillRect(x, y, 256, plankH);

      // Subtle wood grain lines
      ctx.strokeStyle = '#7c5d3a';
      ctx.globalAlpha = 0.13;
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        ctx.moveTo(x, y + g * 10 + 4);
        ctx.lineTo(x + 256, y + g * 10 + 6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Plank seams
      ctx.strokeStyle = '#8b6d48';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x, y, 256, plankH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneTexture(baseHex: string, veinHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = veinHex;
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 14; i++) {
    ctx.lineWidth = 0.6 + (i % 4) * 0.6;
    ctx.beginPath();
    const startY = (i * 23) % 256;
    ctx.moveTo(0, startY);
    ctx.bezierCurveTo(
      70,
      startY + Math.sin(i * 1.7) * 28,
      170,
      startY - Math.cos(i * 1.3) * 24,
      256,
      (startY + 40) % 256
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTileTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw / 2);
    for (let c = -1; c <= cols; c++) {
      // Subtle zellige tile tonal shift
      ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(180,170,155,0.08)';
      ctx.fillRect(c * cw + off, r * rh, cw, rh);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(c * cw + off, r * rh, cw, rh);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function resolvePaletteColors(option: DesignOption) {
  const cabText = (option.finishPalette.cabinetColor || '').toLowerCase();
  const ctText = (option.finishPalette.countertopMaterial || '').toLowerCase();
  const hwText = (option.finishPalette.hardwareFinish || '').toLowerCase();

  let cabColor = '#d8c3a5'; // Default warm rift white oak
  let cabGrain = '#8d6e47';
  let isWood = true;
  let upperColor = '#f4f1ea';

  if (cabText.includes('walnut') || cabText.includes('espresso')) {
    cabColor = '#6f523b';
    cabGrain = '#3d2817';
    upperColor = cabText.includes('charcoal') ? '#3a3f47' : '#7b5c43';
  } else if (cabText.includes('sage') || cabText.includes('green')) {
    cabColor = '#7f9382';
    cabGrain = '#5b6e5e';
    isWood = false;
    upperColor = '#8fa392';
  } else if (cabText.includes('navy') || cabText.includes('blue')) {
    cabColor = '#34495e';
    cabGrain = '#1f2e3d';
    isWood = false;
    upperColor = '#f4f1ea';
  } else if (cabText.includes('charcoal') || cabText.includes('black')) {
    cabColor = '#333840';
    cabGrain = '#1e2228';
    isWood = false;
    upperColor = '#404650';
  } else if (cabText.includes('white') && !cabText.includes('oak')) {
    cabColor = '#f2efe9';
    cabGrain = '#d6d1c7';
    isWood = false;
    upperColor = '#f5f3ee';
  } else if (cabText.includes('alabaster') || cabText.includes('oak')) {
    cabColor = '#d2b48c';
    cabGrain = '#8c6b43';
    isWood = true;
    upperColor = '#f3efe6';
  }

  let ctBase = '#f2eee6';
  let ctVein = '#b7aa96';
  if (ctText.includes('soapstone') || ctText.includes('black') || ctText.includes('dark')) {
    ctBase = '#3b3e42';
    ctVein = '#646970';
  } else if (ctText.includes('butcher') || ctText.includes('wood')) {
    ctBase = '#b88958';
    ctVein = '#7c532a';
  }

  let hwColor = '#c5a048'; // Brushed brass
  if (hwText.includes('black') || hwText.includes('bronze')) hwColor = '#22262c';
  else if (hwText.includes('nickel') || hwText.includes('chrome') || hwText.includes('steel')) {
    hwColor = '#c7cdd4';
  }

  return { cabColor, cabGrain, isWood, upperColor, ctBase, ctVein, hwColor };
}

// ==================== GEOMETRY HELPERS ====================

interface MaterialBank {
  wall: THREE.MeshStandardMaterial;
  wallTrim: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  backsplash: THREE.MeshStandardMaterial;
  baseCabinet: THREE.MeshStandardMaterial;
  upperCabinet: THREE.MeshStandardMaterial;
  islandCabinet: THREE.MeshStandardMaterial;
  toeKick: THREE.MeshStandardMaterial;
  countertop: THREE.MeshStandardMaterial;
  stainless: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshPhysicalMaterial;
  hardware: THREE.MeshStandardMaterial;
  stoolSeat: THREE.MeshStandardMaterial;
  stoolLeg: THREE.MeshStandardMaterial;
  lightGlow: THREE.MeshStandardMaterial;
  edgeLine: THREE.LineBasicMaterial;
  textures: THREE.Texture[];
  materials: THREE.Material[];
}

function createMaterialBank(option: DesignOption, style: RenderStyle3D): MaterialBank {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const edgeLine = track(
    new THREE.LineBasicMaterial({
      color: style === 'clay' ? 0x334155 : 0x475569,
      transparent: true,
      opacity: style === 'clay' ? 0.65 : 0.16,
    })
  );

  if (style === 'clay') {
    return {
      wall: track(new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.92, metalness: 0 })),
      wallTrim: track(new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.9 })),
      floor: track(new THREE.MeshStandardMaterial({ color: 0xe9e6de, roughness: 0.95 })),
      ceiling: track(new THREE.MeshStandardMaterial({ color: 0xfaf9f5, roughness: 0.95 })),
      backsplash: track(new THREE.MeshStandardMaterial({ color: 0xeeebe3, roughness: 0.9 })),
      baseCabinet: track(new THREE.MeshStandardMaterial({ color: 0xe4e0d5, roughness: 0.88 })),
      upperCabinet: track(new THREE.MeshStandardMaterial({ color: 0xedeae1, roughness: 0.88 })),
      islandCabinet: track(new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.88 })),
      toeKick: track(new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.92 })),
      countertop: track(new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.72 })),
      stainless: track(new THREE.MeshStandardMaterial({ color: 0xd2d6dc, roughness: 0.65 })),
      darkGlass: track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5 })),
      windowGlass: track(
        new THREE.MeshPhysicalMaterial({
          color: 0xdbeafe,
          transparent: true,
          opacity: 0.28,
          roughness: 0.15,
        })
      ),
      hardware: track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5 })),
      stoolSeat: track(new THREE.MeshStandardMaterial({ color: 0xe5e0d5, roughness: 0.85 })),
      stoolLeg: track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 })),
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
    };
  }

  const pal = resolvePaletteColors(option);
  const floorTex = makeFloorPlankTexture();
  const stoneTex = makeStoneTexture(pal.ctBase, pal.ctVein);
  const tileTex = makeTileTexture('#f6f3ec');
  textures.push(floorTex, stoneTex, tileTex);

  let cabTex: THREE.CanvasTexture | undefined;
  if (pal.isWood) {
    cabTex = makeWoodTexture(pal.cabColor, pal.cabGrain);
    textures.push(cabTex);
  }

  return {
    wall: track(new THREE.MeshStandardMaterial({ color: 0xf5f2eb, roughness: 0.9, metalness: 0 })),
    wallTrim: track(new THREE.MeshStandardMaterial({ color: 0xfaf8f5, roughness: 0.65 })),
    floor: track(
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.58, metalness: 0.04 })
    ),
    ceiling: track(new THREE.MeshStandardMaterial({ color: 0xfaf9f6, roughness: 0.95 })),
    backsplash: track(
      new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.35, metalness: 0.05 })
    ),
    baseCabinet: track(
      new THREE.MeshStandardMaterial({
        color: cabTex ? 0xffffff : pal.cabColor,
        map: cabTex,
        roughness: pal.isWood ? 0.55 : 0.45,
        metalness: 0.04,
      })
    ),
    upperCabinet: track(
      new THREE.MeshStandardMaterial({
        color: pal.upperColor,
        roughness: 0.42,
        metalness: 0.04,
      })
    ),
    islandCabinet: track(
      new THREE.MeshStandardMaterial({
        color: cabTex ? 0xffffff : pal.cabColor,
        map: cabTex,
        roughness: pal.isWood ? 0.52 : 0.44,
        metalness: 0.05,
      })
    ),
    toeKick: track(new THREE.MeshStandardMaterial({ color: 0x3b3834, roughness: 0.85 })),
    countertop: track(
      new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.25, metalness: 0.06 })
    ),
    stainless: track(
      new THREE.MeshStandardMaterial({ color: 0xd0d6dd, roughness: 0.28, metalness: 0.78 })
    ),
    darkGlass: track(
      new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.12, metalness: 0.4 })
    ),
    windowGlass: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xcbe8ff,
        transparent: true,
        opacity: 0.32,
        roughness: 0.08,
        metalness: 0.05,
      })
    ),
    hardware: track(
      new THREE.MeshStandardMaterial({ color: pal.hwColor, roughness: 0.28, metalness: 0.85 })
    ),
    stoolSeat: track(new THREE.MeshStandardMaterial({ color: 0x9c7651, roughness: 0.6 })),
    stoolLeg: track(new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.45, metalness: 0.5 })),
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

// ==================== WALLS WITH REAL OPENINGS ====================

function buildWallWithOpenings(
  wall: Wall,
  openings: Opening[],
  bank: MaterialBank,
  addEdges: boolean,
  roomCenter: THREE.Vector3
): CutawayWallRef {
  const group = new THREE.Group();
  const lenIn = getWallLength(wall);
  const len = lenIn * IN_TO_FT;
  const h = (wall.height || 96) * IN_TO_FT;
  const t = (wall.thickness || 4.5) * IN_TO_FT;

  // Wall local frame: X along wall from 0..len, Y from 0..h, Z centered on wall plane
  const angle = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
  // Offset wall slightly outward so interior face sits cleanly on room boundary (0..width, 0..depth)
  const ux = (wall.x2 - wall.x1) / (lenIn || 1);
  const uy = (wall.y2 - wall.y1) / (lenIn || 1);
  // Clockwise perimeter inward normal is (-uy, ux); outward normal is (uy, -ux)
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

    // Solid pier before opening
    if (oStart - cursor > 0.02) {
      const segW = oStart - cursor;
      const seg = makeBox(segW, h, t, bank.wall, bank.edgeLine, addEdges);
      seg.position.set(cursor + segW / 2, h / 2, 0);
      group.add(seg);
    }

    // Sill wall under window
    if (sill > 0.02) {
      const sillMesh = makeBox(oW, sill, t, bank.wall, bank.edgeLine, addEdges);
      sillMesh.position.set(oStart + oW / 2, sill / 2, 0);
      group.add(sillMesh);
    }

    // Header wall above opening
    if (h - head > 0.02) {
      const headH = h - head;
      const headMesh = makeBox(oW, headH, t, bank.wall, bank.edgeLine, addEdges);
      headMesh.position.set(oStart + oW / 2, head + headH / 2, 0);
      group.add(headMesh);
    }

    // Opening architectural details (Window glazing & mullions, or Door casing & leaf)
    const frameT = 0.14;
    if (op.type === 'window') {
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.05, oW - frameT), Math.max(0.05, head - sill - frameT), 0.04),
        bank.windowGlass
      );
      glass.position.set(oStart + oW / 2, sill + (head - sill) / 2, 0);
      group.add(glass);

      // Frame perimeter + center mullion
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
      // Door / Cased opening jambs + head trim
      const leftJamb = makeBox(0.1, head, t + 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      leftJamb.position.set(oStart + 0.05, head / 2, 0);
      group.add(leftJamb);

      const rightJamb = makeBox(0.1, head, t + 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      rightJamb.position.set(oEnd - 0.05, head / 2, 0);
      group.add(rightJamb);

      const topTrim = makeBox(oW + 0.16, 0.12, t + 0.1, bank.wallTrim, bank.edgeLine, addEdges, false);
      topTrim.position.set(oStart + oW / 2, head - 0.04, 0);
      group.add(topTrim);

      // Slightly ajar door leaf for swing doors
      if (op.type === 'door') {
        const doorPivot = new THREE.Group();
        doorPivot.position.set(oStart + 0.1, 0, t / 2);
        doorPivot.rotation.y = -0.45;
        const leafW = Math.max(0.5, oW - 0.2);
        const leaf = makeBox(leafW, head - 0.1, 0.12, bank.wallTrim, bank.edgeLine, addEdges);
        leaf.position.set(leafW / 2, (head - 0.1) / 2, 0);
        doorPivot.add(leaf);
        group.add(doorPivot);
      }
    }

    cursor = oEnd;
  }

  // Remaining solid wall section after last opening
  if (len - cursor > 0.02) {
    const segW = len - cursor;
    const seg = makeBox(segW, h, t, bank.wall, bank.edgeLine, addEdges);
    seg.position.set(cursor + segW / 2, h / 2, 0);
    group.add(seg);
  }

  // Compute true outward normal relative to room center for Smart Wall Cutaway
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

// ==================== CABINET & APPLIANCE 3D BUILDERS ====================

function addCabinetFaceDetails(
  parent: THREE.Group,
  faceZ: number,
  faceDir: 1 | -1,
  w: number,
  bodyBottomY: number,
  bodyH: number,
  faceCfg: ReturnType<typeof resolveElementFaceConfig>,
  panelMat: THREE.Material,
  hardwareMat: THREE.Material,
  edgeMat: THREE.LineBasicMaterial,
  addEdges: boolean
) {
  const panelThick = 0.065; // ~3/4" door/drawer front
  const gap = 0.03;
  const zPos = faceZ + faceDir * (panelThick / 2);
  const pullZ = faceZ + faceDir * (panelThick + 0.05);

  if (faceCfg.style === 'plain_panel') {
    const panel = makeBox(
      Math.max(0.05, w - 0.04),
      Math.max(0.05, bodyH - 0.04),
      0.03,
      panelMat,
      edgeMat,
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
      const frame = makeBox(
        Math.max(0.1, bayW),
        Math.max(0.2, bodyH - 0.24),
        0.045,
        panelMat,
        edgeMat,
        addEdges,
        false
      );
      frame.position.set(px, bodyBottomY + bodyH / 2, faceZ + faceDir * 0.02);
      parent.add(frame);
    }
    return;
  }

  if (faceCfg.style === 'open_shelving') {
    const count = Math.max(1, Math.min(faceCfg.panels ?? 3, 6));
    const shelfMat = panelMat;
    const bayW = w / count;
    // Vertical dividers
    for (let i = 0; i <= count; i++) {
      const div = makeBox(0.06, bodyH, 0.09, shelfMat, edgeMat, addEdges, false);
      div.position.set(-w / 2 + i * bayW, bodyBottomY + bodyH / 2, faceZ + faceDir * 0.04);
      parent.add(div);
    }
    // Two interior shelves
    for (const frac of [0.34, 0.67]) {
      const shelf = makeBox(w - 0.06, 0.06, 0.09, shelfMat, edgeMat, addEdges, false);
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
    // Drawers are ordered top -> bottom!
    let cursorTopY = bodyBottomY + bodyH;
    for (const dh of spans) {
      const centerY = cursorTopY - dh / 2;
      cursorTopY -= dh;

      const front = makeBox(
        Math.max(0.08, w - gap * 2),
        Math.max(0.08, dh - gap * 2),
        panelThick,
        panelMat,
        edgeMat,
        addEdges,
        false
      );
      front.position.set(0, centerY, zPos);
      parent.add(front);

      // Horizontal bar pull centered on drawer front
      const pull = makeBox(
        Math.min(0.55, w * 0.35),
        0.035,
        0.04,
        hardwareMat,
        edgeMat,
        false,
        false
      );
      pull.position.set(0, centerY, pullZ);
      parent.add(pull);
    }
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

    // Top drawer(s)
    let cursorTopY = bodyBottomY + bodyH;
    for (const dh of topDrawerHeights) {
      const cy = cursorTopY - dh / 2;
      cursorTopY -= dh;
      const front = makeBox(
        Math.max(0.08, w - gap * 2),
        Math.max(0.08, dh - gap * 2),
        panelThick,
        panelMat,
        edgeMat,
        addEdges,
        false
      );
      front.position.set(0, cy, zPos);
      parent.add(front);

      const pull = makeBox(
        Math.min(0.5, w * 0.32),
        0.035,
        0.04,
        hardwareMat,
        edgeMat,
        false,
        false
      );
      pull.position.set(0, cy, pullZ);
      parent.add(pull);
    }

    // Doors below (equal or custom unequal doorWidths)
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
      const door = makeBox(
        Math.max(0.08, dw - gap),
        Math.max(0.15, doorAreaH - gap * 2),
        panelThick,
        panelMat,
        edgeMat,
        addEdges,
        false
      );
      door.position.set(cx, doorCenterY, zPos);
      parent.add(door);

      // Vertical bar pull near opening edge of door
      const pullOffset =
        doorSpans.length >= 2
          ? idx % 2 === 0
            ? dw * 0.34
            : -dw * 0.34
          : faceCfg.hingeSide === 'right'
            ? -dw * 0.34
            : dw * 0.34;
      const pull = makeBox(0.035, Math.min(0.45, doorAreaH * 0.25), 0.04, hardwareMat, edgeMat, false, false);
      pull.position.set(cx + pullOffset, doorCenterY + doorAreaH * 0.22, pullZ);
      parent.add(pull);
    });
  }
}

function buildElement3D(
  el: KitchenElement,
  bank: MaterialBank,
  addEdges: boolean
): THREE.Group {
  const group = new THREE.Group();
  const fp = getElementFootprint(el);
  group.position.set(fp.cx * IN_TO_FT, el.elevation * IN_TO_FT, fp.cy * IN_TO_FT);
  group.rotation.y = -(el.rotation * Math.PI) / 180;
  group.userData = { elementId: el.id, code: el.code };

  const w = el.width * IN_TO_FT;
  const d = el.depth * IN_TO_FT;
  const h = el.height * IN_TO_FT;

  // Bar Stool
  if (el.category === 'seating') {
    const seatH = Math.max(1.5, h);
    const r = Math.min(w, d) * 0.44;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, 0.14, 20), bank.stoolSeat);
    seat.position.set(0, seatH - 0.07, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    group.add(seat);

    // 4 angled legs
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

    // Footrest ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.64, 0.028, 8, 24), bank.stoolLeg);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, seatH * 0.34, 0);
    group.add(ring);

    // Low backrest on -Z side
    const back = makeBox(r * 1.45, 0.32, 0.08, bank.stoolSeat, bank.edgeLine, addEdges);
    back.position.set(0, seatH + 0.24, -r * 0.72);
    group.add(back);
    return group;
  }

  // Undermount Sink + Gooseneck Faucet
  if (el.type === 'sink') {
    const basin = makeBox(w * 0.92, h * 0.7, d * 0.78, bank.stainless, bank.edgeLine, addEdges, false);
    basin.position.set(0, h - (h * 0.7) / 2 - 0.02, 0);
    group.add(basin);

    // Recessed dark interior illusion on top of counter
    const rim = makeBox(w * 0.86, 0.04, d * 0.7, bank.darkGlass, bank.edgeLine, false, false);
    rim.position.set(0, h + 0.01, 0);
    group.add(rim);

    // Gooseneck pull-down faucet at rear (-Z)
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
    return group;
  }

  // Chimney Range Hood
  if (el.type === 'range_hood') {
    const canopyH = h * 0.36;
    const flueH = h - canopyH;
    const canopy = makeBox(w, canopyH, d, bank.stainless, bank.edgeLine, addEdges);
    canopy.position.set(0, canopyH / 2, 0);
    group.add(canopy);

    const flue = makeBox(w * 0.42, flueH, d * 0.56, bank.stainless, bank.edgeLine, addEdges);
    flue.position.set(0, canopyH + flueH / 2, -d * 0.16);
    group.add(flue);

    // Warm under-hood LED strip
    const hoodLight = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.65, 0.03, 0.18),
      bank.lightGlow
    );
    hoodLight.position.set(0, 0.02, 0);
    group.add(hoodLight);
    return group;
  }

  // Refrigerator
  if (el.type === 'refrigerator') {
    const body = makeBox(w, h, d, bank.stainless, bank.edgeLine, addEdges);
    body.position.set(0, h / 2, 0);
    group.add(body);

    const doorThick = 0.08;
    const zFront = d / 2 + doorThick / 2;
    const upperH = h * 0.64;
    const lowerH = h * 0.33;

    // French doors + vertical handles
    for (const side of [-1, 1]) {
      const door = makeBox(w / 2 - 0.03, upperH, doorThick, bank.stainless, bank.edgeLine, addEdges, false);
      door.position.set(side * (w / 4), h - upperH / 2 - 0.03, zFront);
      group.add(door);

      const handle = makeBox(0.04, upperH * 0.45, 0.07, bank.hardware, bank.edgeLine, false, false);
      handle.position.set(side * 0.14, h - upperH * 0.55, zFront + 0.06);
      group.add(handle);
    }

    // Bottom freezer drawer
    const freezer = makeBox(w - 0.04, lowerH, doorThick, bank.stainless, bank.edgeLine, addEdges, false);
    freezer.position.set(0, lowerH / 2 + 0.03, zFront);
    group.add(freezer);

    const fHandle = makeBox(w * 0.65, 0.04, 0.07, bank.hardware, bank.edgeLine, false, false);
    fHandle.position.set(0, lowerH - 0.12, zFront + 0.06);
    group.add(fHandle);
    return group;
  }

  // Slide-in / Pro Range
  if (el.type === 'range') {
    const body = makeBox(w, h - 0.06, d, bank.stainless, bank.edgeLine, addEdges);
    body.position.set(0, (h - 0.06) / 2, 0);
    group.add(body);

    // Top dark cook surface + burner grates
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

    // Oven glass door + handle + control panel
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
    return group;
  }

  // Standard Cabinets, Islands, Tall Towers, Cooktop Bases, Dishwashers, Wine Coolers, Microwave Drawers
  const isIsland = el.category === 'island';
  const isUpper = el.category === 'upper_cabinet';
  const isTall = el.category === 'tall_cabinet';
  const hasToeKick = !isUpper && el.elevation === 0;
  const toeH = hasToeKick ? 4 * IN_TO_FT : 0;
  const hasCounter = el.countertop || el.type === 'cooktop';
  const ctH = hasCounter ? 1.5 * IN_TO_FT : 0;
  const cooktopApronH = el.type === 'cooktop' ? 4 * IN_TO_FT : 0;

  const cabMat = isIsland
    ? bank.islandCabinet
    : isUpper
      ? bank.upperCabinet
      : el.type === 'dishwasher' || el.type === 'wine_cooler'
        ? bank.stainless
        : bank.baseCabinet;

  // Toe-kick (recessed 3" from front face)
  if (toeH > 0) {
    const tkD = Math.max(0.2, d - 3 * IN_TO_FT);
    const tk = makeBox(w - 0.04, toeH, tkD, bank.toeKick, bank.edgeLine, addEdges, false);
    tk.position.set(0, toeH / 2, -1.5 * IN_TO_FT);
    group.add(tk);
  }

  // Main carcass
  const boxH = Math.max(0.2, h - toeH - ctH);
  const carcass = makeBox(w, boxH, d, cabMat, bank.edgeLine, addEdges);
  carcass.position.set(0, toeH + boxH / 2, 0);
  group.add(carcass);

  // Countertop slab with exact overhang (flush with adjacent counters)
  if (hasCounter) {
    const oh = el.overhang ?? { front: 1.5, back: 0, left: 0, right: 0 };
    const ctW = (el.width + oh.left + oh.right) * IN_TO_FT;
    const ctD = (el.depth + oh.front + oh.back) * IN_TO_FT;
    const ctShiftX = ((oh.right - oh.left) / 2) * IN_TO_FT;
    const ctShiftZ = ((oh.front - oh.back) / 2) * IN_TO_FT;
    const slab = makeBox(ctW, ctH, ctD, bank.countertop, bank.edgeLine, addEdges);
    slab.position.set(ctShiftX, h - ctH / 2, ctShiftZ);
    group.add(slab);
  }

  // Cooktop glass top (flush inset on top of counter) + 4" ventilation apron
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
    return group;
  }

  // Wine Cooler glass front
  if (el.type === 'wine_cooler') {
    const glass = makeBox(w * 0.84, boxH * 0.86, 0.06, bank.darkGlass, bank.edgeLine, addEdges, false);
    glass.position.set(0, toeH + boxH / 2, d / 2 + 0.03);
    group.add(glass);
    return group;
  }

  // Front face doors/drawers (unequal heights/widths!)
  const frontFaceCfg = resolveElementFaceConfig(el, 'front');
  const frontBodyH = Math.max(0.2, boxH - cooktopApronH);
  addCabinetFaceDetails(
    group,
    d / 2,
    1,
    w,
    toeH,
    frontBodyH,
    frontFaceCfg,
    cabMat,
    bank.hardware,
    bank.edgeLine,
    addEdges
  );

  // Independent Island / Peninsula Back Face (plain_panel, wainscoting, open_shelving, or cabinets!)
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
      bank.hardware,
      bank.edgeLine,
      addEdges
    );
  }

  // Suppress unused variable warning
  void isTall;
  return group;
}

// ==================== MAIN SCENE BUILDER ====================

export function buildKitchenScene(
  project: Project,
  option: DesignOption,
  style: RenderStyle3D,
  mood: LightingMood3D
): BuiltKitchenScene {
  const root = new THREE.Group();
  const bank = createMaterialBank(option, style);
  const addEdges = style === 'clay';

  const roomW = project.room.width * IN_TO_FT;
  const roomD = project.room.depth * IN_TO_FT;
  const roomH = project.room.ceilingHeight * IN_TO_FT;
  const roomCenter = new THREE.Vector3(roomW / 2, roomH / 2, roomD / 2);

  // 1. Floor
  const floor = makeBox(roomW + 0.8, 0.25, roomD + 0.8, bank.floor, bank.edgeLine, addEdges, false);
  floor.position.set(roomW / 2, -0.125, roomD / 2);
  root.add(floor);

  // 2. Ceiling Group (auto-hidden in Orbit Smart Cutaway mode, visible in Walkthrough)
  const ceilingGroup = new THREE.Group();
  const ceilingSlab = makeBox(roomW + 0.8, 0.25, roomD + 0.8, bank.ceiling, bank.edgeLine, addEdges, false);
  ceilingSlab.position.set(roomW / 2, roomH + 0.125, roomD / 2);
  ceilingGroup.add(ceilingSlab);
  root.add(ceilingGroup);

  // 3. Walls with Cutout Openings
  const { walls } = getEffectiveWalls(project.room, option);
  const openings = getEffectiveOpenings(project.room, option);
  const cutawayWalls: CutawayWallRef[] = [];

  for (const w of walls) {
    const ref = buildWallWithOpenings(w, openings, bank, addEdges, roomCenter);
    cutawayWalls.push(ref);
    root.add(ref.group);
  }

  // 4. Backsplash Tile Strips behind perimeter countertop elements
  for (const el of option.elements) {
    if (!el.countertop || el.category === 'island' || el.category === 'upper_cabinet') continue;
    const fp = getElementFootprint(el);
    const tileH = 18 * IN_TO_FT;
    const tileY = 36 * IN_TO_FT + tileH / 2;
    const bs = makeBox(el.width * IN_TO_FT, tileH, 0.03, bank.backsplash, bank.edgeLine, false, false);
    const holder = new THREE.Group();
    holder.position.set(fp.cx * IN_TO_FT, 0, fp.cy * IN_TO_FT);
    holder.rotation.y = -(el.rotation * Math.PI) / 180;
    bs.position.set(0, tileY, -(el.depth * IN_TO_FT) / 2 + 0.02);
    holder.add(bs);
    // Attach backsplash to its wall's cutaway ref so it hides cleanly when that wall cuts away
    const wallRef = cutawayWalls.find((cw) => cw.wallId === el.wallId);
    if (wallRef) {
      wallRef.attachedGroups.push(holder);
    }
    root.add(holder);
  }

  // 5. Cabinets, Islands, Appliances, Fixtures & Stools + 2D Collision Boxes
  const obstacles: ObstacleBox2D[] = [];
  for (const el of option.elements) {
    const elGroup = buildElement3D(el, bank, addEdges);
    root.add(elGroup);

    if (
      el.elevation < 30 &&
      el.category !== 'fixture' &&
      el.category !== 'seating' &&
      el.category !== 'upper_cabinet'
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

  // 6. Glowing MEP Lighting Layer (Recessed Cans, Island Pendants, Under-Cabinet LEDs)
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

      // Add warm ceiling pool light (capped to keep WebGL fast)
      if (mepLights.length < 4) {
        const pl = new THREE.PointLight(0xffe7c2, isEvening ? 10 : 3.5, 14, 1.8);
        pl.position.set(mx, roomH - 0.4, mz);
        mepLightingGroup.add(pl);
        mepLights.push(pl);
      }
    } else if (m.type === 'pendant_light') {
      const dropLen = Math.max(0.4, roomH - my);
      // Canopy
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 14), bank.hardware);
      canopy.position.set(mx, roomH - 0.025, mz);
      mepLightingGroup.add(canopy);

      // Stem / cord
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, dropLen, 8),
        bank.hardware
      );
      stem.position.set(mx, my + dropLen / 2, mz);
      mepLightingGroup.add(stem);

      // Sculpted dome shade
      const shade = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        bank.hardware
      );
      shade.position.set(mx, my + 0.12, mz);
      shade.castShadow = true;
      mepLightingGroup.add(shade);

      // Glowing filament globe inside shade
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
  root.add(mepLightingGroup);

  // 7. Base Studio & Daylight Rig
  const ambientLight = new THREE.AmbientLight(
    isEvening ? 0x3b4252 : 0xffffff,
    isEvening ? 0.45 : style === 'clay' ? 0.72 : 0.62
  );
  root.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(
    isEvening ? 0x475569 : 0xf0f6ff,
    isEvening ? 0x26201a : 0xd6c7b2,
    isEvening ? 0.35 : 0.65
  );
  hemiLight.position.set(roomW / 2, roomH + 4, roomD / 2);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(
    isEvening ? 0xffc88a : 0xfffaf0,
    isEvening ? 0.45 : style === 'clay' ? 1.1 : 1.35
  );
  sunLight.position.set(roomW * 0.85, roomH * 1.9, -roomD * 0.45);
  sunLight.target.position.set(roomW / 2, 2, roomD / 2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 45;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 16;
  sunLight.shadow.camera.bottom = -16;
  sunLight.shadow.bias = -0.0008;
  root.add(sunLight);
  root.add(sunLight.target);

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
      }
    });
    bank.textures.forEach((t) => t.dispose());
    bank.materials.forEach((m) => m.dispose());
  };

  return {
    root,
    cutawayWalls,
    ceilingGroup,
    mepLightingGroup,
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
