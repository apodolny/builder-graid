import * as THREE from 'three';
import type { KitchenElement } from '@shared/schema';

export interface SpaceMaterialHelpers {
  cabinetInterior: THREE.MeshStandardMaterial;
  shelf: THREE.MeshStandardMaterial;
  toeKick: THREE.MeshStandardMaterial;
  countertop: THREE.MeshStandardMaterial;
  stainless: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshStandardMaterial;
  clearDoorGlass: THREE.MeshPhysicalMaterial;
  hardware: THREE.MeshStandardMaterial;
  stoolSeat: THREE.MeshStandardMaterial;
  stoolLeg: THREE.MeshStandardMaterial;
  lightGlow: THREE.MeshStandardMaterial;
  edgeLine: THREE.LineBasicMaterial;
  textures: THREE.Texture[];
  materials: THREE.Material[];
}

function createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

export function makeLawnTexture(
  baseHex = '#5b8a47',
  stripeHex = '#4d7a3b',
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle manicured lawn mowing bands
  ctx.fillStyle = stripeHex;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(0, 0, 128, 256);

  // Organic turf grain flecks
  let seed = 101;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#79a85d' : i % 3 === 1 ? '#3e662d' : '#65964e';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 3);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4 * scale, 4 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makePaverTexture(
  baseHex = '#cfc9be',
  groutHex = '#8d877c',
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  const base = new THREE.Color(baseHex);
  ctx.fillStyle = groutHex;
  ctx.fillRect(0, 0, 256, 256);

  const rows = 4;
  const cols = 4;
  const cw = 256 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? cw * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const shade = (((r * 5 + col * 3) % 5) - 2) * 0.02;
      ctx.fillStyle = `#${base.clone().offsetHSL(0, 0, shade).getHexString()}`;
      ctx.fillRect(col * cw + offset + 2, r * ch + 2, cw - 4, ch - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3 * scale, 3 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeGravelTexture(
  baseHex = '#d8ccb9',
  speckHex = '#9c8f7c',
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  let seed = 77;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const tones = [speckHex, '#c3b59f', '#ece4d7', '#8a7e6c', '#b5a690'];
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 2.5, 2 + rand() * 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4 * scale, 4 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeDeckTexture(
  baseHex = '#b37a4e',
  seamHex = '#59361d',
  scale = 1
): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  const base = new THREE.Color(baseHex);
  const plankH = 24;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += plankH) {
    const shade = (((y / plankH) % 4) - 1.5) * 0.025;
    ctx.fillStyle = `#${base.clone().offsetHSL(0, 0, shade).getHexString()}`;
    ctx.fillRect(0, y, 256, plankH - 2);
    ctx.fillStyle = seamHex;
    ctx.fillRect(0, y + plankH - 2, 256, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3 * scale, 3 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeCedarFenceTexture(
  baseHex = '#b47a4c',
  seamHex = '#4a2b14',
  scale = 1
): THREE.CanvasTexture | undefined {
  return makeDeckTexture(baseHex, seamHex, scale);
}

export function makeWaterTexture(baseHex = '#2ea9c8', scale = 1): THREE.CanvasTexture | undefined {
  const c = createCanvas(256, 256);
  if (!c) return undefined;
  const { canvas, ctx } = c;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#9be7f7';
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const y = (i / 24) * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(64, y + Math.sin(i) * 12, 192, y - Math.cos(i) * 12, 256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5 * scale, 2.5 * scale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
    mesh.add(new THREE.LineSegments(edges, edgeMat));
  }
  return mesh;
}

function trackMat(
  bank: SpaceMaterialHelpers,
  mat: THREE.Material
): THREE.Material {
  bank.materials.push(mat);
  return mat;
}

// ==================== CLOSET & DRESSING ROOM 3D BUILDER ====================

export function buildClosetElement3D(
  group: THREE.Group,
  el: KitchenElement,
  w: number,
  h: number,
  d: number,
  cabMat: THREE.Material,
  bank: SpaceMaterialHelpers,
  addEdges: boolean,
  isOpen: boolean,
  isClay: boolean
): boolean {
  const t = 0.065; // 3/4" millwork panels
  const toeH = el.elevation === 0 && h >= 1.5 ? 0.28 : 0;

  // 1. Full-Length Wall / Leaning Mirror
  if (el.type === 'full_mirror') {
    const frameT = 0.08;
    const frameMat = isClay ? cabMat : bank.hardware;
    const frame = makeBox(w, h, d, frameMat, bank.edgeLine, addEdges);
    frame.position.set(0, h / 2, 0);
    group.add(frame);

    const mirrorMat = isClay
      ? bank.clearDoorGlass
      : trackMat(
          bank,
          new THREE.MeshPhysicalMaterial({
            color: 0xdce7f2,
            metalness: 0.92,
            roughness: 0.06,
          })
        );
    const pane = makeBox(w - frameT * 2, h - frameT * 2, 0.03, mirrorMat, bank.edgeLine, false, false);
    pane.position.set(0, h / 2, d / 2 + 0.01);
    group.add(pane);
    return true;
  }

  // 2. Upholstered Dressing Bench / Ottoman
  if (el.type === 'closet_bench') {
    const cushionH = Math.min(0.45, h * 0.36);
    const legH = Math.max(0.4, h - cushionH);
    const cushionMat = isClay
      ? cabMat
      : trackMat(bank, new THREE.MeshStandardMaterial({ color: 0xe8e0d4, roughness: 0.85 }));
    const cushion = makeBox(w, cushionH, d, cushionMat, bank.edgeLine, addEdges);
    cushion.position.set(0, legH + cushionH / 2, 0);
    group.add(cushion);

    // Subtle tufted seam lines
    for (const sx of [-0.25, 0.25]) {
      const seam = makeBox(0.02, 0.02, d * 0.86, bank.toeKick, bank.edgeLine, false, false);
      seam.position.set(w * sx, h + 0.005, 0);
      group.add(seam);
    }

    const legMat = isClay ? bank.stoolLeg : bank.hardware;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, legH, 10), legMat);
      leg.position.set(sx * (w / 2 - 0.16), legH / 2, sz * (d / 2 - 0.16));
      leg.castShadow = true;
      group.add(leg);
    }
    return true;
  }

  // 3. Boutique Glass-Top Jewelry / Valet Closet Island
  if (el.type === 'closet_island') {
    const glassH = 0.06;
    const trayH = 0.24;
    const bodyH = Math.max(0.8, h - toeH - glassH);

    if (toeH > 0) {
      const tk = makeBox(w - 0.14, toeH, d - 0.18, bank.toeKick, bank.edgeLine, addEdges, false);
      tk.position.set(0, toeH / 2, 0);
      group.add(tk);
    }

    const lowerH = Math.max(0.4, bodyH - trayH);
    const body = makeBox(w, lowerH, d, cabMat, bank.edgeLine, addEdges);
    body.position.set(0, toeH + lowerH / 2, 0);
    group.add(body);

    // Velvet-lined jewelry organizer tray visible beneath clear glass top
    const velvetMat = isClay
      ? bank.cabinetInterior
      : trackMat(bank, new THREE.MeshStandardMaterial({ color: 0xcabca9, roughness: 0.92 }));
    const rimT = 0.08;
    const trayY = toeH + lowerH + trayH / 2;
    const trayBase = makeBox(w - rimT * 2, 0.05, d - rimT * 2, velvetMat, bank.edgeLine, false, false);
    trayBase.position.set(0, toeH + lowerH + 0.025, 0);
    group.add(trayBase);

    // Outer perimeter bezel around tray
    for (const sz of [-1, 1]) {
      const rail = makeBox(w, trayH, rimT, cabMat, bank.edgeLine, addEdges, false);
      rail.position.set(0, trayY, sz * (d / 2 - rimT / 2));
      group.add(rail);
    }
    for (const sx of [-1, 1]) {
      const rail = makeBox(rimT, trayH, d - rimT * 2, cabMat, bank.edgeLine, addEdges, false);
      rail.position.set(sx * (w / 2 - rimT / 2), trayY, 0);
      group.add(rail);
    }
    // Interior velvet jewelry compartments
    for (const frac of [-0.25, 0, 0.25]) {
      const div = makeBox(0.03, trayH * 0.65, d - rimT * 2.2, velvetMat, bank.edgeLine, false, false);
      div.position.set(w * frac, toeH + lowerH + trayH * 0.35, 0);
      group.add(div);
    }

    // Clear glass display top
    const glassTop = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.08, glassH, d + 0.08),
      bank.clearDoorGlass
    );
    glassTop.position.set(0, h - glassH / 2, 0);
    group.add(glassTop);

    // Front & back drawer fronts with pulls (pull out slightly when isOpen!)
    const rows = Math.max(2, Math.min(4, el.drawers || 3));
    const rowH = (lowerH - 0.08) / rows;
    const pullOut = isOpen ? 0.48 : 0;
    for (const faceDir of [1, -1] as const) {
      for (let r = 0; r < rows; r++) {
        const ry = toeH + 0.04 + rowH * (r + 0.5);
        const shift = r === rows - 1 ? pullOut : pullOut * 0.35;
        const drw = makeBox(w - 0.1, rowH - 0.04, 0.06, cabMat, bank.edgeLine, addEdges, false);
        drw.position.set(0, ry, faceDir * (d / 2 + 0.03 + shift));
        group.add(drw);
        const pull = makeBox(Math.min(0.65, w * 0.26), 0.035, 0.045, bank.hardware, bank.edgeLine, false, false);
        pull.position.set(0, ry, faceDir * (d / 2 + 0.085 + shift));
        group.add(pull);
      }
    }
    return true;
  }

  // 4. Dressing Vanity Desk & Tabletop Mirror
  if (el.type === 'vanity_desk') {
    const topH = 0.1;
    const apronH = 0.42;
    const legH = Math.max(1.2, h - topH);
    const slab = makeBox(w, topH, d, bank.countertop, bank.edgeLine, addEdges);
    slab.position.set(0, h - topH / 2, 0);
    group.add(slab);

    const apron = makeBox(w - 0.16, apronH, d - 0.16, cabMat, bank.edgeLine, addEdges);
    apron.position.set(0, h - topH - apronH / 2, 0);
    group.add(apron);

    // 2 slim drawers
    const pullOut = isOpen ? 0.4 : 0;
    for (const sx of [-0.25, 0.25]) {
      const df = makeBox(w * 0.44, apronH - 0.08, 0.05, cabMat, bank.edgeLine, false, false);
      df.position.set(w * sx, h - topH - apronH / 2, d / 2 - 0.05 + pullOut);
      group.add(df);
      const knob = makeBox(0.18, 0.035, 0.045, bank.hardware, bank.edgeLine, false, false);
      knob.position.set(w * sx, h - topH - apronH / 2, d / 2 + 0.01 + pullOut);
      group.add(knob);
    }

    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = makeBox(0.1, legH, 0.1, cabMat, bank.edgeLine, addEdges);
      leg.position.set(sx * (w / 2 - 0.14), legH / 2, sz * (d / 2 - 0.14));
      group.add(leg);
    }

    // Framed vanity mirror resting at back of tabletop
    const mirW = Math.min(2.2, w * 0.6);
    const mirH = 2.0;
    const mFrame = makeBox(mirW, mirH, 0.08, bank.hardware, bank.edgeLine, false, false);
    mFrame.position.set(0, h + mirH / 2 + 0.12, -d / 2 + 0.12);
    group.add(mFrame);
    const mGlass = makeBox(mirW - 0.1, mirH - 0.1, 0.03, bank.clearDoorGlass, bank.edgeLine, false, false);
    mGlass.position.set(0, h + mirH / 2 + 0.12, -d / 2 + 0.16);
    group.add(mGlass);
    return true;
  }

  // 5. Built-in Wardrobe Towers (Double-Hang, Single-Hang, Drawer Tower, Shoe Tower, Shelves, Hamper)
  if (
    el.type === 'closet_double_hang' ||
    el.type === 'closet_single_hang' ||
    el.type === 'closet_drawer_tower' ||
    el.type === 'closet_shoe_tower' ||
    el.type === 'closet_shelves' ||
    el.type === 'closet_hamper'
  ) {
    const boxH = Math.max(1.5, h - toeH);
    if (toeH > 0) {
      const tk = makeBox(w - 0.04, toeH, Math.max(0.2, d - 0.2), bank.toeKick, bank.edgeLine, addEdges, false);
      tk.position.set(0, toeH / 2, -0.1);
      group.add(tk);
    }

    // Open-front built-in millwork carcass (sides, back, top, bottom)
    const back = makeBox(w - t * 2, boxH, t, bank.cabinetInterior, bank.edgeLine, false, false);
    back.position.set(0, toeH + boxH / 2, -d / 2 + t / 2);
    group.add(back);

    const left = makeBox(t, boxH, d, cabMat, bank.edgeLine, addEdges);
    left.position.set(-w / 2 + t / 2, toeH + boxH / 2, 0);
    group.add(left);

    const right = makeBox(t, boxH, d, cabMat, bank.edgeLine, addEdges);
    right.position.set(w / 2 - t / 2, toeH + boxH / 2, 0);
    group.add(right);

    const top = makeBox(w - t * 2, t, d, cabMat, bank.edgeLine, addEdges);
    top.position.set(0, toeH + boxH - t / 2, 0);
    group.add(top);

    const bot = makeBox(w - t * 2, t, d, cabMat, bank.edgeLine, addEdges);
    bot.position.set(0, toeH + t / 2, 0);
    group.add(bot);

    const innerW = Math.max(0.4, w - t * 2);
    const innerD = Math.max(0.4, d - t);
    const innerZ = t / 2;

    if (el.interiorLight) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.2, innerW - 0.16), 0.025, 0.06),
        bank.lightGlow
      );
      strip.position.set(0, toeH + boxH - t - 0.02, d * 0.25);
      group.add(strip);
    }

    const addHangingRodWithGarments = (rodY: number, garmentLen: number) => {
      // Top shelf right above the rod
      const shelf = makeBox(innerW, 0.065, innerD, bank.shelf, bank.edgeLine, false, false);
      shelf.position.set(0, rodY + 0.16, innerZ);
      group.add(shelf);

      // Metallic wardrobe hanging rod
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, innerW, 12),
        bank.hardware
      );
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, rodY, d * 0.05);
      group.add(rod);

      // Stylized neutral tailored garment blocks along ~70% of rod so hanging bays read immediately
      if (!isClay) {
        const tones = [0xe8e2d8, 0x525b68, 0xb8a389, 0x3a404a, 0xd8cfc2, 0x7d8a82];
        const count = Math.max(3, Math.min(9, Math.floor(innerW * 3.2)));
        const spanW = innerW * 0.72;
        const step = spanW / count;
        for (let i = 0; i < count; i++) {
          const gMat = trackMat(
            bank,
            new THREE.MeshStandardMaterial({ color: tones[i % tones.length], roughness: 0.88 })
          );
          const gH = Math.max(0.6, garmentLen * (0.86 + ((i * 7) % 3) * 0.06));
          const garment = makeBox(
            Math.max(0.07, step * 0.74),
            gH,
            Math.min(innerD * 0.72, 1.25),
            gMat,
            bank.edgeLine,
            false,
            false
          );
          garment.position.set(-spanW / 2 + step * (i + 0.5), rodY - 0.12 - gH / 2, d * 0.05);
          group.add(garment);
        }
      }
    };

    if (el.type === 'closet_double_hang') {
      addHangingRodWithGarments(toeH + boxH * 0.86, boxH * 0.34);
      addHangingRodWithGarments(toeH + boxH * 0.44, boxH * 0.34);
      return true;
    }

    if (el.type === 'closet_single_hang') {
      addHangingRodWithGarments(toeH + boxH * 0.84, boxH * 0.62);
      return true;
    }

    if (el.type === 'closet_shoe_tower') {
      // Angled shoe display shelves with heel-stop lip rails (default 7)
      const count = Math.max(2, Math.min(8, el.interiorConfig?.shelves ?? 7));
      for (let i = 0; i < count; i++) {
        const sy = toeH + 0.55 + ((boxH - 1.1) * i) / (count - 1);
        const shelfGrp = new THREE.Group();
        shelfGrp.position.set(0, sy, innerZ);
        shelfGrp.rotation.x = 0.24; // tilted forward for shoe display
        const board = makeBox(innerW, 0.055, innerD * 0.88, bank.shelf, bank.edgeLine, false, false);
        shelfGrp.add(board);
        const lip = makeBox(innerW, 0.045, 0.03, bank.hardware, bank.edgeLine, false, false);
        lip.position.set(0, 0.045, innerD * 0.42);
        shelfGrp.add(lip);
        group.add(shelfGrp);
      }
      return true;
    }

    if (el.type === 'closet_shelves') {
      const count = Math.max(1, Math.min(8, el.interiorConfig?.shelves ?? 6));
      for (let i = 1; i <= count; i++) {
        const sy = toeH + (boxH * i) / (count + 1);
        const shelf = makeBox(innerW, 0.06, innerD * 0.94, bank.shelf, bank.edgeLine, false, false);
        shelf.position.set(0, sy, innerZ);
        group.add(shelf);
      }
      return true;
    }

    if (el.type === 'closet_drawer_tower') {
      const drawerZoneH = Math.min(boxH * 0.46, 3.0);
      const drawerCount = Math.max(2, Math.min(6, el.drawers || 4));
      const rowH = drawerZoneH / drawerCount;
      const pullOut = isOpen ? 0.5 : 0;

      for (let r = 0; r < drawerCount; r++) {
        const ry = toeH + t + rowH * (r + 0.5);
        const shift = isOpen ? pullOut * (1 - r * 0.14) : 0;
        const df = makeBox(innerW - 0.04, rowH - 0.04, 0.06, cabMat, bank.edgeLine, addEdges, false);
        df.position.set(0, ry, d / 2 - 0.02 + shift);
        group.add(df);
        const pull = makeBox(Math.min(0.55, innerW * 0.34), 0.035, 0.045, bank.hardware, bank.edgeLine, false, false);
        pull.position.set(0, ry, d / 2 + 0.04 + shift);
        group.add(pull);
      }
      // Top counter shelf above drawer stack
      const deckY = toeH + t + drawerZoneH + 0.04;
      const deck = makeBox(innerW, 0.08, innerD, bank.shelf, bank.edgeLine, false, false);
      deck.position.set(0, deckY, innerZ);
      group.add(deck);

      // Open sweater shelves above (default 3, configurable via interiorConfig.shelves)
      const shelfCount = Math.max(0, Math.min(8, el.interiorConfig?.shelves ?? 3));
      const upperH = toeH + boxH - t - deckY;
      for (let s = 1; s <= shelfCount; s++) {
        const shelf = makeBox(innerW, 0.06, innerD * 0.92, bank.shelf, bank.edgeLine, false, false);
        shelf.position.set(0, deckY + (upperH * s) / (shelfCount + 1), innerZ);
        group.add(shelf);
      }
      return true;
    }

    if (el.type === 'closet_hamper') {
      const hamperH = Math.min(boxH * 0.38, 2.3);
      const hamperGrp = new THREE.Group();
      hamperGrp.position.set(0, toeH + t, d / 2 - 0.02);
      if (isOpen) hamperGrp.rotation.x = 0.34; // tilt-out hamper open!
      const front = makeBox(innerW - 0.04, hamperH - 0.06, 0.065, cabMat, bank.edgeLine, addEdges, false);
      front.position.set(0, hamperH / 2, 0);
      hamperGrp.add(front);
      const pull = makeBox(Math.min(0.55, innerW * 0.35), 0.035, 0.045, bank.hardware, bank.edgeLine, false, false);
      pull.position.set(0, hamperH - 0.18, 0.06);
      hamperGrp.add(pull);
      group.add(hamperGrp);

      const deckY = toeH + t + hamperH + 0.04;
      const upperH = toeH + boxH - t - deckY;
      for (let s = 0; s < 4; s++) {
        const shelf = makeBox(innerW, 0.06, innerD * 0.92, bank.shelf, bank.edgeLine, false, false);
        shelf.position.set(0, deckY + (upperH * s) / 4, innerZ);
        group.add(shelf);
      }
      return true;
    }
  }

  return false;
}

// ==================== EXTERIOR LANDSCAPING & YARD 3D BUILDER ====================

export function buildExteriorElement3D(
  group: THREE.Group,
  el: KitchenElement,
  w: number,
  h: number,
  d: number,
  bank: SpaceMaterialHelpers,
  addEdges: boolean,
  isClay: boolean
): boolean {
  const customHex = el.material?.color;

  // 1. Stone Paver Patio
  if (el.type === 'patio_paver') {
    const tex = isClay ? undefined : makePaverTexture(customHex ?? '#cfc9be', '#8d877c', Math.max(1, Math.min(w, d) / 8));
    if (tex) bank.textures.push(tex);
    const mat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : (customHex ?? (isClay ? 0xe5e0d5 : 0xcfc9be)),
        ...(tex ? { map: tex, bumpMap: tex, bumpScale: 0.025 } : {}),
        roughness: 0.82,
        envMapIntensity: 0.55,
      })
    );
    const slab = makeBox(w, Math.max(0.08, h), d, mat, bank.edgeLine, addEdges, false);
    slab.position.set(0, Math.max(0.08, h) / 2, 0);
    group.add(slab);
    return true;
  }

  // 2. Cedar / Composite Wood Deck
  if (el.type === 'wood_deck') {
    const tex = isClay ? undefined : makeDeckTexture(customHex ?? '#b37a4e', '#59361d', Math.max(1, Math.min(w, d) / 8));
    if (tex) bank.textures.push(tex);
    const mat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : (customHex ?? (isClay ? 0xdfd8cc : 0xb37a4e)),
        ...(tex ? { map: tex, bumpMap: tex, bumpScale: 0.02 } : {}),
        roughness: 0.68,
        envMapIntensity: 0.5,
      })
    );
    const slab = makeBox(w, Math.max(0.18, h), d, mat, bank.edgeLine, addEdges);
    slab.position.set(0, Math.max(0.18, h) / 2, 0);
    group.add(slab);
    return true;
  }

  // 3. Stepping Stone Walkway Path
  if (el.type === 'walkway_path') {
    const stoneMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: customHex ?? (isClay ? 0xe5e0d5 : 0xc9c2b6),
        roughness: 0.88,
      })
    );
    const horiz = w >= d;
    const span = horiz ? w : d;
    const cross = horiz ? d : w;
    const stoneLen = 2.0;
    const gap = 0.45;
    const count = Math.max(2, Math.floor(span / (stoneLen + gap)));
    const actualStep = span / count;
    const slabH = Math.max(0.08, h);
    for (let i = 0; i < count; i++) {
      const pos = -span / 2 + actualStep * (i + 0.5);
      const sw = horiz ? actualStep - gap : cross * 0.92;
      const sd = horiz ? cross * 0.92 : actualStep - gap;
      const st = makeBox(Math.max(0.3, sw), slabH, Math.max(0.3, sd), stoneMat, bank.edgeLine, addEdges, false);
      st.position.set(horiz ? pos : 0, slabH / 2, horiz ? 0 : pos);
      group.add(st);
    }
    return true;
  }

  // 4. Decomposed Granite / Pea Gravel Court
  if (el.type === 'gravel_court') {
    const tex = isClay ? undefined : makeGravelTexture(customHex ?? '#d8ccb9', '#9c8f7c', Math.max(1, Math.min(w, d) / 8));
    if (tex) bank.textures.push(tex);
    const mat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : (customHex ?? (isClay ? 0xebe6dc : 0xd8ccb9)),
        ...(tex ? { map: tex, bumpMap: tex, bumpScale: 0.022 } : {}),
        roughness: 0.94,
        envMapIntensity: 0.35,
      })
    );
    const slabH = Math.max(0.06, h);
    const slab = makeBox(w - 0.12, slabH, d - 0.12, mat, bank.edgeLine, false, false);
    slab.position.set(0, slabH / 2, 0);
    group.add(slab);

    // Slim steel edging border
    const edgeH = slabH + 0.04;
    for (const sz of [-1, 1]) {
      const b = makeBox(w, edgeH, 0.06, bank.stoolLeg, bank.edgeLine, false, false);
      b.position.set(0, edgeH / 2, sz * (d / 2 - 0.03));
      group.add(b);
    }
    for (const sx of [-1, 1]) {
      const b = makeBox(0.06, edgeH, d, bank.stoolLeg, bank.edgeLine, false, false);
      b.position.set(sx * (w / 2 - 0.03), edgeH / 2, 0);
      group.add(b);
    }
    return true;
  }

  // 5. Swimming / Plunge Pool
  if (el.type === 'swimming_pool') {
    const copingW = 0.85;
    const copingH = Math.max(0.22, h);
    const copingMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xedeae2 : 0xe3dcd0), roughness: 0.72 })
    );
    // 4 coping border slabs around recessed water basin
    for (const sz of [-1, 1]) {
      const side = makeBox(w, copingH, copingW, copingMat, bank.edgeLine, addEdges);
      side.position.set(0, copingH / 2, sz * (d / 2 - copingW / 2));
      group.add(side);
    }
    for (const sx of [-1, 1]) {
      const side = makeBox(copingW, copingH, Math.max(0.2, d - copingW * 2), copingMat, bank.edgeLine, addEdges);
      side.position.set(sx * (w / 2 - copingW / 2), copingH / 2, 0);
      group.add(side);
    }

    const wTex = isClay ? undefined : makeWaterTexture('#27a8c9', 1.4);
    if (wTex) bank.textures.push(wTex);
    const waterMat = trackMat(
      bank,
      new THREE.MeshPhysicalMaterial({
        color: wTex ? 0xffffff : (isClay ? 0xb7d9e8 : 0x27a8c9),
        map: wTex,
        roughness: 0.12,
        metalness: 0.05,
        clearcoat: 0.8,
      })
    );
    const water = makeBox(
      Math.max(0.5, w - copingW * 2 + 0.04),
      copingH * 0.65,
      Math.max(0.5, d - copingW * 2 + 0.04),
      waterMat,
      bank.edgeLine,
      false,
      false
    );
    water.position.set(0, copingH * 0.34, 0);
    group.add(water);
    return true;
  }

  // 6. Cedar / Acrylic Hot Tub Spa
  if (el.type === 'hot_tub') {
    const wallT = 0.55;
    const cedarTex = isClay ? undefined : makeCedarFenceTexture(customHex ?? '#9c663b', '#4d2c15', 1.2);
    if (cedarTex) bank.textures.push(cedarTex);
    const woodMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: cedarTex ? 0xffffff : (customHex ?? (isClay ? 0xded8cc : 0x9c663b)),
        map: cedarTex,
        roughness: 0.72,
      })
    );
    const lipMat = trackMat(bank, new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 }));

    for (const sz of [-1, 1]) {
      const side = makeBox(w, h, wallT, woodMat, bank.edgeLine, addEdges);
      side.position.set(0, h / 2, sz * (d / 2 - wallT / 2));
      group.add(side);
    }
    for (const sx of [-1, 1]) {
      const side = makeBox(wallT, h, d - wallT * 2, woodMat, bank.edgeLine, addEdges);
      side.position.set(sx * (w / 2 - wallT / 2), h / 2, 0);
      group.add(side);
    }
    const rim = makeBox(w + 0.06, 0.1, d + 0.06, lipMat, bank.edgeLine, false, false);
    rim.position.set(0, h - 0.04, 0);
    // Replace full rim with 4 perimeter acrylic rim bars so water is visible
    group.remove(rim);
    for (const sz of [-1, 1]) {
      const r = makeBox(w + 0.06, 0.09, wallT + 0.06, lipMat, bank.edgeLine, false, false);
      r.position.set(0, h + 0.02, sz * (d / 2 - wallT / 2));
      group.add(r);
    }
    for (const sx of [-1, 1]) {
      const r = makeBox(wallT + 0.06, 0.09, d - wallT * 2, lipMat, bank.edgeLine, false, false);
      r.position.set(sx * (w / 2 - wallT / 2), h + 0.02, 0);
      group.add(r);
    }
    const wTex = isClay ? undefined : makeWaterTexture('#3bc2de', 1);
    if (wTex) bank.textures.push(wTex);
    const waterMat = trackMat(
      bank,
      new THREE.MeshPhysicalMaterial({ color: wTex ? 0xffffff : 0x3bc2de, map: wTex, roughness: 0.1 })
    );
    const water = makeBox(w - wallT * 2, 0.2, d - wallT * 2, waterMat, bank.edgeLine, false, false);
    water.position.set(0, h - 0.25, 0);
    group.add(water);
    return true;
  }

  // 7. Architectural Cedar / Aluminum Louvered Pergola (walk-through!)
  if (el.type === 'pergola') {
    const postW = 0.44;
    const beamH = 0.65;
    const postH = Math.max(2, h - beamH);
    const woodMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: customHex ?? (isClay ? 0xdad3c7 : 0x8f5d38),
        roughness: 0.68,
      })
    );

    // 4 corner posts
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const post = makeBox(postW, postH, postW, woodMat, bank.edgeLine, addEdges);
      post.position.set(sx * (w / 2 - postW / 2 - 0.15), postH / 2, sz * (d / 2 - postW / 2 - 0.15));
      group.add(post);
    }
    // Perimeter carry beams
    for (const sz of [-1, 1]) {
      const beam = makeBox(w + 0.5, beamH, 0.32, woodMat, bank.edgeLine, addEdges);
      beam.position.set(0, postH + beamH / 2, sz * (d / 2 - postW / 2 - 0.15));
      group.add(beam);
    }
    for (const sx of [-1, 1]) {
      const beam = makeBox(0.32, beamH * 0.85, d + 0.4, woodMat, bank.edgeLine, addEdges);
      beam.position.set(sx * (w / 2 - postW / 2 - 0.15), postH + beamH * 0.55, 0);
      group.add(beam);
    }
    // Overhead shade rafters / louvers casting architectural sun stripes
    const slatCount = Math.max(4, Math.min(18, Math.round(w * 1.15)));
    for (let i = 0; i < slatCount; i++) {
      const frac = slatCount === 1 ? 0.5 : i / (slatCount - 1);
      const sx = -w / 2 + 0.35 + frac * (w - 0.7);
      const slat = makeBox(0.14, 0.36, d + 0.35, woodMat, bank.edgeLine, false);
      slat.position.set(sx, h - 0.12, 0);
      group.add(slat);
    }
    return true;
  }

  // 8. Freestanding Cedar Privacy Fence / Screen
  if (el.type === 'privacy_fence') {
    const tex = isClay ? undefined : makeCedarFenceTexture(customHex ?? '#b47a4c', '#4a2b14', 1.4);
    if (tex) bank.textures.push(tex);
    const fenceMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : (customHex ?? (isClay ? 0xdfd8cc : 0xb47a4c)),
        map: tex,
        roughness: 0.74,
      })
    );
    const panel = makeBox(w, h - 0.1, Math.max(0.15, d), fenceMat, bank.edgeLine, addEdges);
    panel.position.set(0, (h - 0.1) / 2, 0);
    group.add(panel);
    const cap = makeBox(w + 0.12, 0.12, Math.max(0.28, d + 0.12), bank.stoolLeg, bank.edgeLine, false);
    cap.position.set(0, h - 0.06, 0);
    group.add(cap);
    for (const sx of [-1, 1]) {
      const post = makeBox(0.32, h + 0.04, Math.max(0.32, d + 0.12), bank.stoolLeg, bank.edgeLine, false);
      post.position.set(sx * (w / 2 - 0.16), h / 2, 0);
      group.add(post);
    }
    return true;
  }

  // 9. Concrete Retaining / Seat Wall
  if (el.type === 'retaining_wall') {
    const wallMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xe0dbd2 : 0xb8b2a8), roughness: 0.85 })
    );
    const capMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: isClay ? 0xebe7df : 0xd6d0c6, roughness: 0.7 })
    );
    const capH = 0.18;
    const base = makeBox(w, Math.max(0.2, h - capH), d - 0.12, wallMat, bank.edgeLine, addEdges);
    base.position.set(0, (h - capH) / 2, 0);
    group.add(base);
    const cap = makeBox(w + 0.12, capH, d + 0.08, capMat, bank.edgeLine, addEdges);
    cap.position.set(0, h - capH / 2, 0);
    group.add(cap);
    return true;
  }

  // 10. Built-In Outdoor BBQ Grill Island
  if (el.type === 'outdoor_kitchen') {
    const ctH = 0.16;
    const bodyH = Math.max(1.2, h - ctH);
    const stuccoMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xe5e0d8 : 0xdad3c7), roughness: 0.86 })
    );
    const body = makeBox(w, bodyH, d, stuccoMat, bank.edgeLine, addEdges);
    body.position.set(0, bodyH / 2, 0);
    group.add(body);
    const top = makeBox(w + 0.16, ctH, d + 0.16, bank.countertop, bank.edgeLine, addEdges);
    top.position.set(0, h - ctH / 2, 0);
    group.add(top);

    // Stainless BBQ grill hood & front control panel
    const grillW = Math.min(3.0, w * 0.48);
    const grillX = -w * 0.16;
    const grillHood = makeBox(grillW, 0.95, d * 0.68, bank.stainless, bank.edgeLine, addEdges);
    grillHood.position.set(grillX, h + 0.47, -d * 0.06);
    group.add(grillHood);
    const gHandle = makeBox(grillW * 0.84, 0.06, 0.1, bank.hardware, bank.edgeLine, false, false);
    gHandle.position.set(grillX, h + 0.24, d * 0.34);
    group.add(gHandle);

    // Stainless access doors below grill
    const accessDoors = makeBox(grillW * 0.94, bodyH * 0.56, 0.05, bank.stainless, bank.edgeLine, addEdges, false);
    accessDoors.position.set(grillX, bodyH * 0.44, d / 2 + 0.025);
    group.add(accessDoors);
    const sideDrawers = makeBox(w * 0.26, bodyH * 0.62, 0.05, bank.stainless, bank.edgeLine, addEdges, false);
    sideDrawers.position.set(w * 0.28, bodyH * 0.46, d / 2 + 0.025);
    group.add(sideDrawers);
    return true;
  }

  // 11. Round Architectural Fire Pit with Glowing Ember Bed
  if (el.type === 'fire_pit') {
    const r = Math.min(w, d) / 2;
    const concreteMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xd9d4cb : 0x6f6c67), roughness: 0.88 })
    );
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.84, h, 28), concreteMat);
    bowl.position.set(0, h / 2, 0);
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    group.add(bowl);

    // Recessed dark lava-rock basin
    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.72, r * 0.68, 0.08, 24),
      bank.darkGlass
    );
    basin.position.set(0, h + 0.01, 0);
    group.add(basin);

    // Glowing ember & flame cluster
    if (!isClay) {
      const emberMat = trackMat(
        bank,
        new THREE.MeshStandardMaterial({
          color: 0xff7b29,
          emissive: 0xff5a12,
          emissiveIntensity: 2.6,
          roughness: 0.4,
        })
      );
      const embers = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.54, 0.14, 16), emberMat);
      embers.position.set(0, h + 0.08, 0);
      group.add(embers);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(r * 0.24, 0.52, 8), emberMat);
      flame.position.set(0, h + 0.34, 0);
      group.add(flame);
    }
    return true;
  }

  // 12. Outdoor Teak Lounge Sofa
  if (el.type === 'outdoor_sofa') {
    const teakMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xd9d2c5 : 0xa57449), roughness: 0.68 })
    );
    const fabricMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: isClay ? 0xede9e1 : 0xebe6dc, roughness: 0.9 })
    );
    const baseH = 0.75;
    const base = makeBox(w, 0.22, d, teakMat, bank.edgeLine, addEdges);
    base.position.set(0, baseH, 0);
    group.add(base);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = makeBox(0.14, baseH, 0.14, teakMat, bank.edgeLine, false);
      leg.position.set(sx * (w / 2 - 0.18), baseH / 2, sz * (d / 2 - 0.18));
      group.add(leg);
    }
    // Backrest & armrests frame
    const backFrame = makeBox(w, h - baseH, 0.22, teakMat, bank.edgeLine, addEdges);
    backFrame.position.set(0, baseH + (h - baseH) / 2, -d / 2 + 0.11);
    group.add(backFrame);
    for (const sx of [-1, 1]) {
      const arm = makeBox(0.22, (h - baseH) * 0.68, d, teakMat, bank.edgeLine, addEdges);
      arm.position.set(sx * (w / 2 - 0.11), baseH + (h - baseH) * 0.34, 0);
      group.add(arm);
    }
    // Seat & back cushions
    const seatCush = makeBox(w - 0.5, 0.48, d - 0.4, fabricMat, bank.edgeLine, addEdges);
    seatCush.position.set(0, baseH + 0.34, 0.1);
    group.add(seatCush);
    const backCush = makeBox(w - 0.52, (h - baseH) * 0.62, 0.45, fabricMat, bank.edgeLine, addEdges);
    backCush.position.set(0, baseH + 0.58 + (h - baseH) * 0.31, -d / 2 + 0.46);
    group.add(backCush);
    return true;
  }

  // 13. Poolside Chaise Lounger
  if (el.type === 'lounge_chair') {
    const teakMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xd9d2c5 : 0xa57449), roughness: 0.68 })
    );
    const fabricMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: isClay ? 0xede9e1 : 0xf2eee6, roughness: 0.9 })
    );
    const frameY = 0.85;
    const frame = makeBox(w, 0.16, d, teakMat, bank.edgeLine, addEdges);
    frame.position.set(0, frameY, 0);
    group.add(frame);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = makeBox(0.12, frameY, 0.12, teakMat, bank.edgeLine, false);
      leg.position.set(sx * (w / 2 - 0.14), frameY / 2, sz * (d / 2 - 0.25));
      group.add(leg);
    }
    const flatPad = makeBox(w - 0.16, 0.24, d * 0.62, fabricMat, bank.edgeLine, addEdges);
    flatPad.position.set(0, frameY + 0.2, d * 0.18);
    group.add(flatPad);

    const reclinedBack = makeBox(w - 0.16, 0.24, d * 0.38, fabricMat, bank.edgeLine, addEdges);
    reclinedBack.rotation.x = 0.55;
    reclinedBack.position.set(0, frameY + 0.62, -d * 0.28);
    group.add(reclinedBack);
    return true;
  }

  // 14. Cedar Raised Garden Bed / Architectural Planter Box
  if (el.type === 'raised_bed' || el.type === 'planter_box') {
    const isBed = el.type === 'raised_bed';
    const boxMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({
        color: customHex ?? (isClay ? 0xdfd8cc : isBed ? 0xa96f43 : 0x7b7872),
        roughness: 0.78,
      })
    );
    const soilMat = trackMat(bank, new THREE.MeshStandardMaterial({ color: isClay ? 0xc2bcb2 : 0x4b3828, roughness: 0.96 }));
    const foliageMat = trackMat(bank, new THREE.MeshStandardMaterial({ color: isClay ? 0xc8d1c4 : 0x4c7c3d, roughness: 0.85 }));

    const wallT = 0.18;
    const body = makeBox(w, h, d, boxMat, bank.edgeLine, addEdges);
    body.position.set(0, h / 2, 0);
    group.add(body);

    const soil = makeBox(Math.max(0.2, w - wallT * 2), 0.1, Math.max(0.2, d - wallT * 2), soilMat, bank.edgeLine, false, false);
    soil.position.set(0, h - 0.02, 0);
    group.add(soil);

    // Stylized herb / ornamental greenery mounds growing out of the soil
    const cols = Math.max(2, Math.min(5, Math.round(w / 1.2)));
    const rows = isBed ? Math.max(1, Math.min(3, Math.round(d / 1.2))) : 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -w * 0.34 + (cols > 1 ? (c / (cols - 1)) * w * 0.68 : 0);
        const pz = rows > 1 ? -d * 0.24 + (r / (rows - 1)) * d * 0.48 : 0;
        const rad = Math.min(0.45, Math.min(w / cols, d / rows) * 0.38);
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), foliageMat);
        bush.scale.set(1.1, 0.85, 1.1);
        bush.position.set(px, h + rad * 0.55, pz);
        bush.castShadow = true;
        group.add(bush);
      }
    }
    return true;
  }

  // 15. Architectural Shade Tree (Multi-Stem Trunk + Layered Organic Canopy)
  if (el.type === 'tree_canopy') {
    const trunkMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: isClay ? 0xcbc4b8 : 0x6b513c, roughness: 0.9 })
    );
    const leafMat1 = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xcfd6cb : 0x587d48), roughness: 0.85 })
    );
    const leafMat2 = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: isClay ? 0xc2cbc0 : 0x6f9458, roughness: 0.85 })
    );

    const trunkH = h * 0.52;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, trunkH, 10), trunkMat);
    trunk.position.set(0, trunkH / 2, 0);
    trunk.castShadow = true;
    group.add(trunk);

    // Secondary sculpted branches
    for (const [ang, tilt] of [[0.5, 0.28], [2.6, 0.32], [4.7, 0.26]]) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, trunkH * 0.52, 8), trunkMat);
      br.position.set(Math.cos(ang) * 0.32, trunkH * 0.92, Math.sin(ang) * 0.32);
      br.rotation.z = -Math.cos(ang) * tilt;
      br.rotation.x = Math.sin(ang) * tilt;
      br.castShadow = true;
      group.add(br);
    }

    // Layered organic canopy clusters
    const canopyR = Math.min(w, d) * 0.36;
    const puffs: Array<[number, number, number, number, THREE.Material]> = [
      [0, h * 0.76, 0, canopyR * 1.05, leafMat1],
      [canopyR * 0.55, h * 0.68, canopyR * 0.32, canopyR * 0.72, leafMat2],
      [-canopyR * 0.52, h * 0.7, -canopyR * 0.28, canopyR * 0.76, leafMat1],
      [-canopyR * 0.18, h * 0.66, canopyR * 0.52, canopyR * 0.68, leafMat2],
    ];
    for (const [px, py, pz, pr, mat] of puffs) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(pr, 1), mat);
      puff.scale.set(1.12, 0.78, 1.12);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      puff.receiveShadow = true;
      group.add(puff);
    }
    return true;
  }

  // 16. Trimmed Privacy Hedge Row
  if (el.type === 'privacy_hedge') {
    const hedgeMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xcad3c6 : 0x3f6b34), roughness: 0.9 })
    );
    const block = makeBox(w, h * 0.92, d, hedgeMat, bank.edgeLine, addEdges);
    block.position.set(0, (h * 0.92) / 2, 0);
    group.add(block);
    // Subtle rounded foliage bumps along crown
    const bumps = Math.max(2, Math.min(8, Math.round(w / 1.2)));
    for (let i = 0; i < bumps; i++) {
      const bx = -w * 0.4 + (bumps > 1 ? (i / (bumps - 1)) * w * 0.8 : 0);
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(Math.min(d * 0.48, 0.65), 1), hedgeMat);
      puff.position.set(bx, h * 0.88, 0);
      puff.castShadow = true;
      group.add(puff);
    }
    return true;
  }

  // 17. Ornamental Shrub / Lavender Cluster
  if (el.type === 'ornamental_shrub') {
    const foliageMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: customHex ?? (isClay ? 0xcdd4ca : 0x5c8051), roughness: 0.88 })
    );
    const accentMat = trackMat(
      bank,
      new THREE.MeshStandardMaterial({ color: isClay ? 0xd2d0da : 0x8b6fa8, roughness: 0.85 })
    );
    const r = Math.min(w, d) * 0.44;
    const baseMound = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), foliageMat);
    baseMound.scale.set(1.05, Math.max(0.65, h / (r * 2.2)), 1.05);
    baseMound.position.set(0, h * 0.42, 0);
    baseMound.castShadow = true;
    group.add(baseMound);

    for (const [ax, az] of [[-0.22, 0.18], [0.24, -0.15], [0.04, 0.25], [-0.15, -0.22]]) {
      const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.24, 0), accentMat);
      bloom.position.set(ax * w, h * 0.72, az * d);
      group.add(bloom);
    }
    return true;
  }

  return false;
}
