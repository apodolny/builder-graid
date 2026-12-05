import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildKitchenScene, IN_TO_FT } from '../src/client/three/buildKitchenScene';
import { KitchenElementSchema } from '../src/shared/schema';
import { createStarterProject } from '../src/shared/templates';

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
});
