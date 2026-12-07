import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildKitchenScene, IN_TO_FT } from '../src/client/three/buildKitchenScene';
import {
  clampEyeHeightIn,
  collidesWithObstacles,
  computeElementLabelAnchor3D,
  computeSeatCameraPose,
  DEFAULT_STANDING_EYE_IN,
  deriveSeatedEyeHeights,
} from '../src/client/three/walkthroughCamera';
import { KitchenElementSchema } from '../src/shared/schema';
import { buildDiningSetElements, createStarterProject } from '../src/shared/templates';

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
