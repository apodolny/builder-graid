import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildKitchenScene, IN_TO_FT } from '../src/client/three/buildKitchenScene';
import {
  detectModelFormat,
  fixInvertedClosedMeshes,
  normalizeAndFitModel,
} from '../src/client/three/customModelLoader';
import {
  clampEyeHeightIn,
  collidesWithObstacles,
  computeElementLabelAnchor3D,
  computeJoystickVector,
  computeSeatCameraPose,
  DEFAULT_STANDING_EYE_IN,
  deriveSeatedEyeHeights,
} from '../src/client/three/walkthroughCamera';
import { buildPhotorealPrompt } from '../src/shared/photorealPrompt';
import { KitchenElementSchema } from '../src/shared/schema';
import {
  buildDiningSetElements,
  createDefaultRoomShell,
  createStarterProject,
  generateSpaceOption,
} from '../src/shared/templates';

describe('3D countertop-only spans', () => {
  it('renders the island stone at its saved height without a protruding cabinet body', () => {
    const project = createStarterProject();
    const option = project.options[0];
    option.elements = [KitchenElementSchema.parse({
      id: 'island-top', code: 'TOP', name: 'Island countertop',
      category: 'island', type: 'island_base',
      x: 72, y: 71, width: 98, depth: 26, height: 1.5,
      elevation: 34.5, rotation: 180, countertop: true,
      overhang: { front: 0, back: 15, left: 0, right: 0 },
    })];
    const scene = buildKitchenScene(project, option, 'clay', 'daylight');
    try {
      const top = scene.root.children.find(child => child.userData.elementId === 'island-top')!;
      const meshes = top.children.filter(child => child instanceof THREE.Mesh);
      expect(meshes).toHaveLength(1);
      const bounds = new THREE.Box3().setFromObject(top);
      expect(bounds.min.y / IN_TO_FT).toBeCloseTo(34.5);
      expect(bounds.max.y / IN_TO_FT).toBeCloseTo(36);
      const size = bounds.getSize(new THREE.Vector3()).divideScalar(IN_TO_FT);
      expect(size.x).toBeCloseTo(98);
      expect(size.z).toBeCloseTo(41);
    } finally {
      scene.dispose();
    }
  });

  it('renders blank filler/fascia panels at exact elevation with flush front overlay and no toe-kick', () => {
    const project = createStarterProject();
    const option = project.options[0];
    option.elements = [
      KitchenElementSchema.parse({
        id: 'cooktop-apron',
        code: 'FP-CKT',
        name: 'Cooktop Blank Fascia Panel',
        category: 'base_cabinet',
        type: 'filler_panel',
        x: 48,
        y: 0,
        width: 42,
        depth: 24,
        height: 7.75,
        elevation: 26.75,
        rotation: 0,
        doors: 0,
        drawers: 0,
        countertop: false,
      }),
    ];
    const scene = buildKitchenScene(project, option, 'clay', 'daylight');
    try {
      const panel = scene.root.children.find((child) => child.userData.elementId === 'cooktop-apron')!;
      const meshes = panel.children.filter((child) => child instanceof THREE.Mesh);
      // Carcass + flush 3/4" front face overlay aligned with adjacent cabinet drawers
      expect(meshes).toHaveLength(2);
      const bounds = new THREE.Box3().setFromObject(panel);
      expect(bounds.min.y / IN_TO_FT).toBeCloseTo(26.75, 2);
      expect(bounds.max.y / IN_TO_FT).toBeCloseTo(34.5, 2);
    } finally {
      scene.dispose();
    }
  });

  it('renders rectangular dining table, round pedestal table, dining chair, and bench in 3D with table obstacles', () => {
    const project = createStarterProject();
    const option = project.options[0];
    option.elements = [
      KitchenElementSchema.parse({
        id: 'rect-table',
        code: 'DT60',
        name: '60" Dining Table',
        category: 'furniture',
        type: 'dining_table',
        x: 36,
        y: 60,
        width: 60,
        depth: 36,
        height: 30,
        elevation: 0,
        rotation: 0,
        doors: 0,
        drawers: 0,
        countertop: false,
      }),
      KitchenElementSchema.parse({
        id: 'round-table',
        code: 'RT48',
        name: '48" Round Table',
        category: 'furniture',
        type: 'round_table',
        x: 112,
        y: 60,
        width: 48,
        depth: 48,
        height: 30,
        elevation: 0,
        rotation: 0,
        doors: 0,
        drawers: 0,
        countertop: false,
      }),
      KitchenElementSchema.parse({
        id: 'chair-1',
        code: 'CHR1',
        name: 'Dining Chair',
        category: 'seating',
        type: 'dining_chair',
        x: 42,
        y: 46,
        width: 19,
        depth: 20,
        height: 32,
        elevation: 0,
        rotation: 0,
        doors: 0,
        drawers: 0,
        countertop: false,
      }),
      KitchenElementSchema.parse({
        id: 'bench-1',
        code: 'BCH60',
        name: '60" Dining Bench',
        category: 'seating',
        type: 'dining_bench',
        x: 36,
        y: 92,
        width: 60,
        depth: 16,
        height: 18,
        elevation: 0,
        rotation: 180,
        doors: 0,
        drawers: 0,
        countertop: false,
      }),
    ];

    const scene = buildKitchenScene(project, option, 'realistic', 'daylight');
    try {
      const rectObj = scene.root.children.find((c) => c.userData.elementId === 'rect-table')!;
      const roundObj = scene.root.children.find((c) => c.userData.elementId === 'round-table')!;
      const chairObj = scene.root.children.find((c) => c.userData.elementId === 'chair-1')!;
      const benchObj = scene.root.children.find((c) => c.userData.elementId === 'bench-1')!;

      expect(rectObj.children.filter((c) => c instanceof THREE.Mesh).length).toBeGreaterThanOrEqual(5);
      expect(roundObj.children.filter((c) => c instanceof THREE.Mesh).length).toBeGreaterThanOrEqual(4);
      expect(chairObj.children.filter((c) => c instanceof THREE.Mesh).length).toBeGreaterThanOrEqual(7);
      expect(benchObj.children.filter((c) => c instanceof THREE.Mesh).length).toBeGreaterThanOrEqual(6);

      const rectBounds = new THREE.Box3().setFromObject(rectObj);
      expect(rectBounds.min.y / IN_TO_FT).toBeCloseTo(0, 1);
      expect(rectBounds.max.y / IN_TO_FT).toBeCloseTo(30, 1);

      const chairBounds = new THREE.Box3().setFromObject(chairObj);
      expect(chairBounds.max.y / IN_TO_FT).toBeCloseTo(32, 0);

      // Tables should block first-person walking, while chairs & benches do not
      expect(scene.obstacles).toHaveLength(2);
    } finally {
      scene.dispose();
    }
  });
});

describe('3D walkthrough eye height & sitting posture helpers', () => {
  it('clamps walking eye height to room ceiling and derives realistic dining & stool seated heights', () => {
    expect(clampEyeHeightIn(66, 96)).toBe(66);
    expect(clampEyeHeightIn(18, 96)).toBe(30);
    expect(clampEyeHeightIn(92, 96)).toBe(84);
    expect(clampEyeHeightIn(80, 82)).toBe(76);

    const std = deriveSeatedEyeHeights(DEFAULT_STANDING_EYE_IN, 96);
    expect(std.sit).toBe(44); // 3'-8" dining chair eye level
    expect(std.stool).toBe(51); // 4'-3" counter stool eye level

    const tall = deriveSeatedEyeHeights(74, 96);
    expect(tall.sit).toBe(52);
    expect(tall.stool).toBe(59);
  });

  it('computes collision-free seated poses facing the dining table or island', () => {
    const project = createStarterProject();
    const option = project.options[0];
    const diningSet = buildDiningSetElements({
      shape: 'rectangular',
      x: 48,
      y: 60,
      width: 60,
      depth: 36,
      chairCount: 4,
    });
    option.elements = diningSet.elements;

    const scene = buildKitchenScene(project, option, 'clay', 'daylight');
    try {
      const chair = diningSet.seating[0];
      const pose = computeSeatCameraPose(
        chair,
        option.elements,
        scene.obstacles,
        scene.roomSizeFt.width,
        scene.roomSizeFt.depth,
        44
      );
      expect(pose.posture).toBe('sit');
      expect(
        collidesWithObstacles(
          pose.x,
          pose.z,
          scene.obstacles,
          scene.roomSizeFt.width,
          scene.roomSizeFt.depth
        )
      ).toBe(false);
    } finally {
      scene.dispose();
    }
  });

  it('computes distinct non-overlapping 3D floating label anchors for stacked base and upper cabinets', () => {
    const base = KitchenElementSchema.parse({
      id: 'b30',
      code: 'B30',
      name: '30" Base',
      purpose: 'Pots & Pans',
      category: 'base_cabinet',
      type: 'base',
      x: 24,
      y: 0,
      width: 30,
      depth: 24,
      height: 36,
      elevation: 0,
      rotation: 0,
      countertop: true,
    });
    const upper = KitchenElementSchema.parse({
      id: 'u30',
      code: 'W3036',
      name: '30" Upper',
      purpose: 'Everyday Dishes',
      category: 'upper_cabinet',
      type: 'upper',
      x: 24,
      y: 0,
      width: 30,
      depth: 12,
      height: 36,
      elevation: 54,
      rotation: 0,
    });
    const island = KitchenElementSchema.parse({
      id: 'isl',
      code: 'ISL',
      name: 'Center Island',
      purpose: 'Baking & Prep',
      category: 'island',
      type: 'island_base',
      x: 48,
      y: 66,
      width: 72,
      depth: 36,
      height: 36,
      elevation: 0,
      rotation: 180,
      countertop: true,
    });

    const baseA = computeElementLabelAnchor3D(base);
    const upperA = computeElementLabelAnchor3D(upper);
    const islandA = computeElementLabelAnchor3D(island);

    // Base floats over upper front face (~28" AFF), Upper floats near center-upper (~74" AFF), Island floats above counter (~39" AFF)
    expect(upperA.y - baseA.y).toBeGreaterThan(3.0); // > 36" vertical separation
    expect(islandA.y / IN_TO_FT).toBeCloseTo(39, 1);
    expect(baseA.z / IN_TO_FT).toBeGreaterThan(18); // biased toward front face (+Y)
  });
});

describe('backsplash opening cutouts', () => {
  it.each([
    ['north', 0, 42, 44, 3],
    ['west', 270, 42, 44, 3],
    ['north', 0, 42, 8, 4],
    ['west', 270, 42, 8, 4],
    ['north', 0, 0, 80, 2],
    ['west', 270, 0, 80, 2],
  ] as const)('keeps full-height tile beside a %s opening (%s rotation, sill %s, height %s)',
    (side, rotation, sillHeight, height, pieceCount) => {
      const project = createStarterProject();
      const option = project.options[0];
      const wall = project.room.walls.find(w => w.side === side)!;
      project.room.openings = [{
        id: 'test-opening', wallId: wall.id, type: sillHeight ? 'window' : 'cased_opening',
        label: 'Test opening', offset: 10, width: 20, height, sillHeight,
        swingDirection: 'none',
      }];
      option.openingOverrides = [];
      option.elements = [KitchenElementSchema.parse({
        id: 'test-counter', code: 'B48', name: 'Test counter',
        category: 'base_cabinet', type: 'base', wallId: wall.id,
        x: 0, y: side === 'west' ? project.room.depth - 48 : 0,
        width: 48, depth: 24, height: 36, rotation, countertop: true,
      })];
      const scene = buildKitchenScene(project, option, 'clay', 'daylight');
      try {
        const holder = scene.root.getObjectByName('backsplash-test-counter')!;
        expect(holder.children).toHaveLength(pieceCount);
        let area = 0;
        for (const child of holder.children) {
          const mesh = child as THREE.Mesh<THREE.BoxGeometry>;
          const width = mesh.geometry.parameters.width / IN_TO_FT;
          const tileHeight = mesh.geometry.parameters.height / IN_TO_FT;
          const left = mesh.position.x / IN_TO_FT + 24 - width / 2;
          const right = left + width;
          const bottom = mesh.position.y / IN_TO_FT - tileHeight / 2;
          const top = bottom + tileHeight;
          expect(bottom).toBeGreaterThanOrEqual(36 - 1e-6);
          expect(top).toBeLessThanOrEqual(54 + 1e-6);
          const intersectionWidth = Math.max(0, Math.min(right, 30) - Math.max(left, 10));
          const intersectionHeight = Math.max(0, Math.min(top, sillHeight + height) - Math.max(bottom, sillHeight));
          expect(intersectionWidth * intersectionHeight).toBeCloseTo(0);
          area += width * tileHeight;
        }
        const cutHeight = Math.min(54, sillHeight + height) - Math.max(36, sillHeight);
        expect(area).toBeCloseTo(48 * 18 - 20 * cutHeight);
        const wallRef = scene.cutawayWalls.find(w => w.wallId === wall.id)!;
        expect(wallRef.attachedGroups).toContain(holder);
      } finally {
        scene.dispose();
      }
    });
});

describe('Custom 3D appliances & external mesh fitting', () => {
  it('renders procedural custom 3D appliance presets at countertop elevation without adding floor obstacles', () => {
    const project = createStarterProject();
    const option = project.options[0];
    const presets = [
      'espresso_machine',
      'stand_mixer',
      'toaster_oven',
      'builtin_coffee',
      'steam_oven',
      'ice_maker',
      'generic_box',
    ] as const;

    option.elements = presets.map((preset, idx) =>
      KitchenElementSchema.parse({
        id: `custom-${preset}`,
        code: `C${idx}`,
        name: `Custom ${preset}`,
        category: 'appliance',
        type: 'custom_appliance',
        x: 10 + idx * 20,
        y: 6,
        width: 14,
        depth: 16,
        height: 15,
        elevation: 36,
        rotation: 0,
        customModel: {
          preset,
          finish: idx % 2 === 0 ? 'stainless' : 'matte_black',
        },
      })
    );

    const scene = buildKitchenScene(project, option, 'realistic', 'daylight');
    try {
      // Countertop custom appliances (elevation 36") must not block walkthrough floor collisions
      expect(scene.obstacles).toHaveLength(0);
      expect(scene.customModelSlots).toHaveLength(0);

      for (const preset of presets) {
        const grp = scene.root.children.find((c) => c.userData.elementId === `custom-${preset}`)!;
        expect(grp).toBeTruthy();
        grp.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(grp);
        // Bottom sits cleanly on counter at 36" AFF
        expect(box.min.y / IN_TO_FT).toBeCloseTo(36, 1);
        // Height stays near 15"
        expect(box.max.y / IN_TO_FT).toBeGreaterThanOrEqual(49);
        expect(box.max.y / IN_TO_FT).toBeLessThanOrEqual(52);
      }
    } finally {
      scene.dispose();
    }
  });

  it('registers customModelSlots for elements with external .glb/.obj URLs while keeping a fallback placeholder', () => {
    const project = createStarterProject();
    const option = project.options[0];
    option.elements = [
      KitchenElementSchema.parse({
        id: 'glb-espresso',
        code: 'ESPR',
        name: 'La Marzocco Linea Micra',
        category: 'appliance',
        type: 'custom_appliance',
        x: 24,
        y: 6,
        width: 12,
        depth: 15,
        height: 14,
        elevation: 36,
        customModel: {
          url: '/api/assets/linea-micra.glb',
          filename: 'linea-micra.glb',
          format: 'glb',
          preset: 'espresso_machine',
          rotationY: 90,
          fit: 'contain',
        },
      }),
    ];

    const scene = buildKitchenScene(project, option, 'realistic', 'daylight');
    try {
      expect(scene.customModelSlots).toHaveLength(1);
      const slot = scene.customModelSlots[0];
      expect(slot.elementId).toBe('glb-espresso');
      expect(slot.spec.url).toBe('/api/assets/linea-micra.glb');
      expect(slot.placeholder.children.length).toBeGreaterThan(0);
    } finally {
      scene.dispose();
    }
  });

  it('normalizes, grounds (min.y = 0), rotates, and scales arbitrary 3D meshes in contain and stretch modes', () => {
    // Raw mesh with arbitrary offset and non-cubic proportions (4 x 2 x 1)
    const makeRaw = () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 1), new THREE.MeshBasicMaterial());
      m.position.set(10, -5, 7);
      return m;
    };

    // Contain mode into 2 x 2 x 2 target: uniform scale = 0.5 -> size 2 x 1 x 0.5
    const contained = normalizeAndFitModel(makeRaw(), 2, 2, 2, 0, 'contain');
    const cBox = new THREE.Box3().setFromObject(contained);
    const cSize = cBox.getSize(new THREE.Vector3());
    const cCenter = cBox.getCenter(new THREE.Vector3());
    expect(cBox.min.y).toBeCloseTo(0, 4);
    expect(cCenter.x).toBeCloseTo(0, 4);
    expect(cCenter.z).toBeCloseTo(0, 4);
    expect(cSize.x).toBeCloseTo(2, 4);
    expect(cSize.y).toBeCloseTo(1, 4);
    expect(cSize.z).toBeCloseTo(0.5, 4);

    // Stretch mode + 90 deg rotation swaps X and Z before fitting to exact 1.5 x 1.2 x 2.4
    const stretched = normalizeAndFitModel(makeRaw(), 1.5, 1.2, 2.4, 90, 'stretch');
    const sBox = new THREE.Box3().setFromObject(stretched);
    const sSize = sBox.getSize(new THREE.Vector3());
    expect(sBox.min.y).toBeCloseTo(0, 4);
    expect(sSize.x).toBeCloseTo(1.5, 4);
    expect(sSize.y).toBeCloseTo(1.2, 4);
    expect(sSize.z).toBeCloseTo(2.4, 4);

    expect(detectModelFormat({ url: '/api/assets/mixer.obj', rotationY: 0, fit: 'contain' })).toBe('obj');
    expect(detectModelFormat({ url: '/api/assets/oven.gltf', rotationY: 0, fit: 'contain' })).toBe('gltf');
    expect(detectModelFormat({ url: '/api/assets/coffee.glb', rotationY: 0, fit: 'contain' })).toBe('glb');
  });

  it('computes deadzoned, clamped analog movement vectors for the mobile walkthrough joystick', () => {
    // Inside deadzone -> zero velocity, visual knob still tracks subtle touch
    const idle = computeJoystickVector(2, -2, 34, 0.12);
    expect(idle.strafe).toBe(0);
    expect(idle.forward).toBe(0);

    // Dragging straight up beyond radius -> clamped to maxRadius, full forward (+1), zero strafe
    const up = computeJoystickVector(0, -80, 34, 0.12);
    expect(up.knobX).toBeCloseTo(0, 5);
    expect(up.knobY).toBeCloseTo(-34, 5);
    expect(up.forward).toBeCloseTo(1, 5);
    expect(up.strafe).toBeCloseTo(0, 5);

    // Dragging straight right halfway -> proportional analog speed between 0 and 1
    const halfRight = computeJoystickVector(17, 0, 34, 0.12);
    expect(halfRight.strafe).toBeGreaterThan(0.4);
    expect(halfRight.strafe).toBeLessThan(0.5);
    expect(halfRight.forward).toBeCloseTo(0, 5);

    // Diagonal drag beyond radius -> clamped unit magnitude
    const diag = computeJoystickVector(60, 60, 34, 0.12);
    expect(Math.hypot(diag.knobX, diag.knobY)).toBeCloseTo(34, 4);
    expect(Math.hypot(diag.strafe, diag.forward)).toBeCloseTo(1, 4);
    expect(diag.strafe).toBeGreaterThan(0);
    expect(diag.forward).toBeLessThan(0);
  });

  it('repairs inside-out closed 3D meshes (inverted winding + normals) without touching open planes or valid solids', () => {
    // 1. Build a valid BoxGeometry, then intentionally invert all triangle indices & normals
    const invertedGeo = new THREE.BoxGeometry(2, 1, 1);
    const idx = invertedGeo.getIndex()!;
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    const norm = invertedGeo.getAttribute('normal');
    for (let i = 0; i < norm.count; i++) {
      norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i));
    }
    const invertedMesh = new THREE.Mesh(invertedGeo, new THREE.MeshStandardMaterial());

    // 2. Valid outward box + open plane should remain untouched
    const validMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    const openPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial());

    const group = new THREE.Group();
    group.add(invertedMesh, validMesh, openPlane);

    const fixed = fixInvertedClosedMeshes(group);
    expect(fixed).toBe(1);

    // Verify the repaired mesh now has positive signed volume and outward-aligned normals
    const pos = invertedGeo.getAttribute('position');
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const cross = new THREE.Vector3();
    let vol6 = 0;
    for (let i = 0; i < idx.count; i += 3) {
      v0.fromBufferAttribute(pos, idx.getX(i));
      v1.fromBufferAttribute(pos, idx.getX(i + 1));
      v2.fromBufferAttribute(pos, idx.getX(i + 2));
      cross.crossVectors(v1, v2);
      vol6 += v0.dot(cross);
    }
    expect(vol6 / 6).toBeCloseTo(2, 4);
    // Running again should be a no-op
    expect(fixInvertedClosedMeshes(group)).toBe(0);
  });

  it('renders pocket-door coffee bar cabinets in both closed and retracted-open states, plus global doorOverride', () => {
    const project = createStarterProject();
    const option = project.options[0];
    option.elements = [
      KitchenElementSchema.parse({
        id: 'pocket-bar',
        code: 'PKT36',
        name: '36" Pocket-Door Coffee Bar',
        category: 'tall_cabinet',
        type: 'pantry',
        x: 24,
        y: 0,
        width: 36,
        depth: 24,
        height: 90,
        elevation: 0,
        rotation: 0,
        doors: 2,
        drawers: 0,
        hingeSide: 'both',
        doorStyle: 'shaker',
        doorMechanism: 'pocket',
        doorsOpen: false,
        interiorLight: true,
        interiorConfig: {
          counterHeight: 34,
          shelves: 2,
          rolloutDrawers: 4,
          rolloutColumns: 1,
          upperBridgeHeight: 16,
        },
      }),
      KitchenElementSchema.parse({
        id: 'hinged-upper',
        code: 'W3036',
        name: '30" Wall Cabinet',
        category: 'upper_cabinet',
        type: 'upper',
        x: 60,
        y: 0,
        width: 30,
        depth: 12,
        height: 36,
        elevation: 54,
        rotation: 0,
        doors: 2,
        drawers: 0,
        hingeSide: 'both',
        doorStyle: 'shaker',
        doorsOpen: false,
      }),
    ];

    // Closed state ('auto' with doorsOpen=false): pocket doors stay flush (rotation.y === 0)
    const closedScene = buildKitchenScene(project, option, 'realistic', 'daylight', undefined, 'auto');
    try {
      const pocketGrp = closedScene.root.children.find((c) => c.userData.elementId === 'pocket-bar')!;
      const leftDoor = pocketGrp.getObjectByName('pocket-door-0')!;
      const rightDoor = pocketGrp.getObjectByName('pocket-door-1')!;
      expect(leftDoor).toBeTruthy();
      expect(rightDoor).toBeTruthy();
      expect(leftDoor.rotation.y).toBeCloseTo(0, 4);
      expect(rightDoor.rotation.y).toBeCloseTo(0, 4);

      const upperClosedBox = new THREE.Box3().setFromObject(
        closedScene.root.children.find((c) => c.userData.elementId === 'hinged-upper')!
      );
      expect(upperClosedBox.max.z / IN_TO_FT).toBeLessThan(14);
    } finally {
      closedScene.dispose();
    }

    // Open state via global doorOverride='open': pocket doors pivot +/-90deg into side slots & hinged doors swing open
    const openScene = buildKitchenScene(project, option, 'realistic', 'daylight', undefined, 'open');
    try {
      const pocketGrp = openScene.root.children.find((c) => c.userData.elementId === 'pocket-bar')!;
      const leftDoor = pocketGrp.getObjectByName('pocket-door-0')!;
      const rightDoor = pocketGrp.getObjectByName('pocket-door-1')!;
      expect(leftDoor.rotation.y).toBeCloseTo(-Math.PI / 2, 4);
      expect(rightDoor.rotation.y).toBeCloseTo(Math.PI / 2, 4);

      // Hinged upper doors swing outward into +Z (~14" leaf extends well past 12" cabinet depth)
      const upperOpenBox = new THREE.Box3().setFromObject(
        openScene.root.children.find((c) => c.userData.elementId === 'hinged-upper')!
      );
      expect(upperOpenBox.max.z / IN_TO_FT).toBeGreaterThan(22);
    } finally {
      openScene.dispose();
    }
  });

  it('renders Walk-In Closet 3D scenes with wardrobe towers, rods, shoe racks, and glass-top island', () => {
    const room = createDefaultRoomShell('closet', 120, 108, 96);
    const opt = generateSpaceOption(room, 'walk_in_island_closet');
    const project = {
      ...createStarterProject(),
      id: 'test-closet',
      meta: { ...createStarterProject().meta, name: 'Test Walk-In Closet', spaceType: 'closet' as const },
      room,
      activeOptionId: opt.id,
      options: [opt],
    };

    const scene = buildKitchenScene(project, opt, 'realistic', 'daylight');
    try {
      // Indoor closet has a ceiling slab and built-in wardrobe towers
      expect(scene.ceilingGroup.children.length).toBeGreaterThan(0);
      expect(scene.selectableMeshes.length).toBe(opt.elements.length);
      expect(opt.elements.some((e) => e.type === 'closet_double_hang')).toBe(true);
      expect(opt.elements.some((e) => e.type === 'closet_island')).toBe(true);
    } finally {
      scene.dispose();
    }
  });

  it('renders Exterior Yard 3D scenes with open sky (no ceiling), cedar fences, and walkable patios/pergolas', () => {
    const room = createDefaultRoomShell('exterior', 360, 288, 108);
    const opt = generateSpaceOption(room, 'backyard_patio_lounge');
    const project = {
      ...createStarterProject(),
      id: 'test-yard',
      meta: { ...createStarterProject().meta, name: 'Test Backyard', spaceType: 'exterior' as const },
      room,
      activeOptionId: opt.id,
      options: [opt],
    };

    const scene = buildKitchenScene(project, opt, 'realistic', 'evening');
    try {
      // Exterior yards must have open sky (no solid ceiling slab)
      expect(scene.ceilingGroup.children).toHaveLength(0);
      expect(scene.selectableMeshes.length).toBe(opt.elements.length);
      // Fire pit emits warm point light glow
      expect(scene.mepLights.length).toBeGreaterThanOrEqual(1);
      // Walkable patios, gravel courts, pergolas & shade trees must NOT generate walkthrough floor obstacles
      const patio = opt.elements.find((e) => e.type === 'patio_paver')!;
      const hasPatioObstacle = scene.obstacles.some(
        (ob) =>
          Math.abs(ob.minX - patio.x * IN_TO_FT) < 0.05 &&
          Math.abs(ob.maxX - (patio.x + patio.width) * IN_TO_FT) < 0.05
      );
      expect(hasPatioObstacle).toBe(false);
    } finally {
      scene.dispose();
    }
  });

  it('builds Ultra PBR scenes with 2048px shadows, outdoor Sky dome, and tailored photoreal prompts for all space types', () => {
    const yardRoom = createDefaultRoomShell('exterior', 360, 288, 108);
    const yardOpt = generateSpaceOption(yardRoom, 'backyard_patio_lounge');
    const yardProject = {
      ...createStarterProject(),
      id: 'ultra-yard',
      meta: { ...createStarterProject().meta, name: 'Ultra Yard', spaceType: 'exterior' as const },
      room: yardRoom,
      activeOptionId: yardOpt.id,
      options: [yardOpt],
    };

    const ultraYard = buildKitchenScene(yardProject, yardOpt, 'ultra', 'daylight');
    try {
      expect(ultraYard.sunLight.shadow.mapSize.width).toBe(2048);
      expect(ultraYard.root.getObjectByName('exterior-sky-dome')).toBeTruthy();
    } finally {
      ultraYard.dispose();
    }

    const yardPrompt = buildPhotorealPrompt({
      project: yardProject,
      option: yardOpt,
      stylePreset: 'golden_hour',
      lightingMood: 'evening',
      customNotes: 'California olive trees',
    });
    expect(yardPrompt).toContain('backyard patio');
    expect(yardPrompt).toContain('louvered pergola');
    expect(yardPrompt).toContain('concrete fire pit');
    expect(yardPrompt).toContain('California olive trees');

    const closetRoom = createDefaultRoomShell('closet', 120, 108, 96);
    const closetOpt = generateSpaceOption(closetRoom, 'walk_in_island_closet');
    const closetProject = {
      ...createStarterProject(),
      id: 'ultra-closet',
      meta: { ...createStarterProject().meta, name: 'Ultra Closet', spaceType: 'closet' as const },
      room: closetRoom,
      activeOptionId: closetOpt.id,
      options: [closetOpt],
    };
    const closetPrompt = buildPhotorealPrompt({
      project: closetProject,
      option: closetOpt,
      stylePreset: 'architectural',
      lightingMood: 'daylight',
    });
    expect(closetPrompt).toContain('walk-in closet');
    expect(closetPrompt).toContain('jewelry valet island');
  });
});
