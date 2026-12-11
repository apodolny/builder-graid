import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeOption } from '../src/shared/analysis.js';
import { compareOptions } from '../src/shared/diff.js';
import {
  getOpeningWorldSegment,
  computeFrontSegments,
  isCountertopOnlyElement,
  isFloatingShelfElement,
  listElevationTargets,
  projectWallElevation,
} from '../src/shared/geometry.js';
import { generateSchedules } from '../src/shared/schedules.js';
import {
  renderComparisonSheetSvg,
  renderElevationsSheetSvg,
  renderFloorPlanSheetSvg,
  renderMepSheetSvg,
} from '../src/shared/svgExport.js';
import { createStarterProject } from '../src/shared/templates.js';
import { formatArchDim, formatDimension, parseDimension } from '../src/shared/units.js';
import { createAppServer } from '../src/server/index.js';
import { createBuilderGraidMcpServer } from '../src/server/mcpTools.js';
import { buildStandaloneShareHtml } from '../src/server/shareExport.js';
import { ProjectStore } from '../src/server/store.js';
import {
  buildViewerShareUrl,
  decodeProjectFromHash,
  encodeProjectToHash,
  prepareProjectForShare,
} from '../src/shared/shareCodec.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'builder-graid-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Units (Imperial & Metric)', () => {
  it('formats and parses imperial feet-inches and fractions cleanly', () => {
    expect(formatArchDim(180, 'imperial')).toBe(`15'-0"`);
    expect(formatDimension(36, 'imperial')).toBe(`36"`);
    expect(formatDimension(54.5, 'imperial')).toBe(`4'-6 1/2"`);
    expect(parseDimension(`12'-6 1/2"`, 'imperial')).toBeCloseTo(150.5, 4);
    expect(parseDimension(`36"`, 'imperial')).toBeCloseTo(36, 4);
  });

  it('formats and parses metric mm/cm/m accurately', () => {
    expect(formatDimension(36, 'metric')).toBe('914 mm');
    expect(parseDimension('914mm', 'metric')).toBeCloseTo(35.984, 2);
    expect(parseDimension('1.5 m', 'metric')).toBeCloseTo(59.055, 2);
    expect(parseDimension('91.4 cm', 'imperial')).toBeCloseTo(35.984, 2);
  });
});

describe('Starter Project, Elevations, NKBA Analysis & Diffs', () => {
  const project = createStarterProject();
  const [optA, optB, optC] = project.options;

  it('projects interior elevations for walls and island faces', () => {
    const targets = listElevationTargets(project.room, optA);
    expect(targets.length).toBeGreaterThanOrEqual(6); // 4 walls + 2 island faces
    const north = projectWallElevation(project.room, optA, 'wall-north');
    expect(north).not.toBeNull();
    expect(north!.openings.length).toBe(1);
    expect(north!.elements.length).toBeGreaterThan(4);
    const west = projectWallElevation(project.room, optA, 'wall-west');
    expect(west!.elements.some((e) => e.element.type === 'range')).toBe(true);
  });

  it('projects distinct front (work side) vs back (seating side) graphics for islands', () => {
    const island = optA.elements.find((e) => e.category === 'island')!;
    const front = projectWallElevation(project.room, optA, `island:${island.id}:front`);
    const back = projectWallElevation(project.room, optA, `island:${island.id}:back`);

    expect(front).not.toBeNull();
    expect(back).not.toBeNull();

    const frontIsl = front!.elements.find((e) => e.element.id === island.id)!;
    const backIsl = back!.elements.find((e) => e.element.id === island.id)!;

    expect(frontIsl.face).toBe('front');
    expect(frontIsl.faceConfig.style).toBe('cabinets');
    expect(frontIsl.faceConfig.doors).toBe(island.doors);
    expect(frontIsl.faceConfig.drawers).toBe(island.drawers);

    // Back defaults to plain finished seating-side panel with 0 doors and 0 drawers
    expect(backIsl.face).toBe('back');
    expect(backIsl.faceConfig.style).toBe('plain_panel');
    expect(backIsl.faceConfig.doors).toBe(0);
    expect(backIsl.faceConfig.drawers).toBe(0);
    // Stools appear on seating side only
    expect(front!.elements.some((e) => e.element.category === 'seating')).toBe(false);
    expect(back!.elements.some((e) => e.element.category === 'seating')).toBe(true);
  });

  it('orients island work-side elevation from physical viewing direction (rotation=180 looks South: East on left, West on right)', () => {
    const clonedOpt = structuredClone(optA);
    const island = clonedOpt.elements.find((e) => e.category === 'island')!;
    // Starter Option A island has rotation=180 (work side faces North -> viewer looks South)
    expect(island.rotation).toBe(180);

    // Place a microwave drawer on the WEST end and an oven on the EAST end of the island
    clonedOpt.elements.push(
      {
        id: 'test-mw-west',
        code: 'MW-W',
        name: 'West Microwave Drawer',
        category: 'appliance',
        type: 'microwave_drawer',
        x: island.x + 2,
        y: island.y,
        width: 24,
        depth: 24,
        height: 36,
        elevation: 0,
        rotation: 180,
        doors: 0,
        drawers: 1,
        hingeSide: 'none',
        countertop: false,
      },
      {
        id: 'test-oven-east',
        code: 'OVN-E',
        name: 'East Island Oven',
        category: 'appliance',
        type: 'wall_oven',
        x: island.x + island.width - 30,
        y: island.y,
        width: 30,
        depth: 24,
        height: 36,
        elevation: 0,
        rotation: 180,
        doors: 1,
        drawers: 0,
        hingeSide: 'none',
        countertop: false,
      }
    );

    const front = projectWallElevation(project.room, clonedOpt, `island:${island.id}:front`)!;
    expect(front.target.orientation).toEqual({ looking: 'South', left: 'East', right: 'West' });

    const mwProj = front.elements.find((e) => e.element.id === 'test-mw-west')!;
    const ovenProj = front.elements.find((e) => e.element.id === 'test-oven-east')!;

    // Standing at cooktop looking South: East oven is on the LEFT, West microwave is on the RIGHT!
    expect(ovenProj.x).toBeLessThan(mwProj.x);

    // Seating side looks North: West is on the LEFT, East is on the RIGHT, and front-facing appliances are hidden
    const back = projectWallElevation(project.room, clonedOpt, `island:${island.id}:back`)!;
    expect(back.target.orientation).toEqual({ looking: 'North', left: 'West', right: 'East' });
    expect(back.elements.some((e) => e.element.id === 'test-mw-west')).toBe(false);
    expect(back.elements.some((e) => e.element.id === 'test-oven-east')).toBe(false);
  });

  it('computes unequal drawer heights and door widths accurately', () => {
    // Shallow upper drawer (8") + deep pot-and-pan lower drawer (18") across 26.5" cooktop body
    const spans = computeFrontSegments(26.5, 2, [8, 18]);
    expect(spans).toHaveLength(2);
    expect(spans[0] + spans[1]).toBeCloseTo(26.5, 4);
    expect(spans[1]).toBeCloseTo(spans[0] * (18 / 8), 4);

    // Unequal 12" / 24" door fronts on a 36" cabinet
    const doorSpans = computeFrontSegments(33.6, 2, [12, 24]);
    expect(doorSpans[1]).toBeCloseTo(doorSpans[0] * 2, 4);

    // Falls back to equal fronts when custom sizes omitted
    const equalSpans = computeFrontSegments(30, 3);
    expect(equalSpans).toEqual([10, 10, 10]);
  });

  it('identifies countertop-only slabs and floating shelves cleanly (both first-class and thin legacy elements)', () => {
    const slab = {
      id: 'ct1',
      code: 'ISL-TOP98',
      name: 'Island countertop',
      category: 'island' as const,
      type: 'island_base' as const,
      x: 0,
      y: 0,
      width: 98,
      depth: 41,
      height: 1.5,
      elevation: 34.5,
      rotation: 180 as const,
      doors: 0,
      drawers: 0,
      hingeSide: 'none' as const,
      countertop: true,
    };
    const shelf = {
      id: 'sh1',
      code: 'SHELF61.5',
      name: 'Open oak shelf',
      category: 'upper_cabinet' as const,
      type: 'upper' as const,
      x: 0,
      y: 0,
      width: 61.5,
      depth: 12,
      height: 1.5,
      elevation: 54,
      rotation: 0 as const,
      doors: 2,
      drawers: 0,
      hingeSide: 'both' as const,
      countertop: false,
    };
    expect(isCountertopOnlyElement(slab)).toBe(true);
    expect(isFloatingShelfElement(shelf)).toBe(true);
  });

  it('evaluates NKBA compliance, schedules, and costs for all 3 starter options', () => {
    for (const opt of [optA, optB, optC]) {
      const analysis = analyzeOption(project, opt);
      expect(analysis.workTriangle.present).toBe(true);
      expect(analysis.metrics.nkbaScore).toBeGreaterThanOrEqual(70);
      expect(analysis.metrics.estimatedCost.total).toBeGreaterThan(10000);

      const schedules = generateSchedules(project, opt);
      expect(schedules.cabinets.length).toBeGreaterThan(4);
      expect(schedules.appliances.length).toBeGreaterThanOrEqual(3);
      expect(schedules.mep.length).toBeGreaterThan(5);
    }
  });

  it('computes meaningful geometric & metric diffs between Option A and Option B', () => {
    const diff = compareOptions(project, optA, optB);
    expect(diff.elementDiffs.some((d) => d.status === 'added' || d.status === 'removed')).toBe(true);
    expect(diff.highlights.length).toBeGreaterThan(0);
    expect(diff.deltas.estimatedCost).not.toBe(0);
  });

  it('exports valid architectural SVG sheets (A1.01 through A4.01)', () => {
    const s1 = renderFloorPlanSheetSvg(project, optA);
    const s2 = renderElevationsSheetSvg(project, optA);
    const s3 = renderMepSheetSvg(project, optA);
    const s4 = renderComparisonSheetSvg(project, optA, optB);

    expect(s1).toContain('<svg');
    expect(s1).toContain('A1.01');
    expect(s2).toContain('A2.01');
    expect(s3).toContain('A3.01');
    expect(s4).toContain('A4.01');
  });

  it('encodes & decodes shareable #share= links and builds standalone single-file HTML', async () => {
    const filtered = prepareProjectForShare(project, {
      optionIds: [optA.id],
      includeAnnotations: false,
    });
    expect(filtered.options).toHaveLength(1);
    expect(filtered.options[0].annotations).toHaveLength(0);

    const payload = await encodeProjectToHash(filtered);
    const decoded = await decodeProjectFromHash(payload);
    expect(decoded.id).toBe(project.id);
    expect(decoded.options).toHaveLength(1);
    expect(decoded.options[0].elements.length).toBe(optA.elements.length);

    const url = buildViewerShareUrl('https://example.github.io/builder-graid/', {
      gistId: 'abc123def4567890',
      view: '3d',
    });
    expect(url).toBe('https://example.github.io/builder-graid/?gist=abc123def4567890&view=3d');

    // Verify standalone HTML bundler inlines CSS, JS, and escaped project JSON safely
    const mockDist = makeTempDir();
    fs.mkdirSync(path.join(mockDist, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(mockDist, 'assets', 'app.css'), 'body{color:#fff}', 'utf-8');
    fs.writeFileSync(path.join(mockDist, 'assets', 'app.js'), 'console.log("ok");', 'utf-8');
    fs.writeFileSync(
      path.join(mockDist, 'index.html'),
      `<!doctype html><html><head><title>BG</title><link rel="stylesheet" href="/assets/app.css"><script type="module" src="/assets/app.js"></script></head><body><div id="root"></div></body></html>`,
      'utf-8'
    );

    const html = buildStandaloneShareHtml(filtered, {
      clientDistDir: mockDist,
      defaultView: '3d',
    });
    expect(html).toContain('window.__BUILDER_GRAID_SHARED_PROJECT__');
    expect(html).toContain('window.__BUILDER_GRAID_SHARE_CONFIG__');
    expect(html).toContain('<style>\nbody{color:#fff}\n</style>');
    expect(html).toContain('<script type="module">\nconsole.log("ok");\n</script>');
    expect(html).not.toContain('href="/assets/app.css"');
    expect(html).not.toContain('src="/assets/app.js"');
  });
});

describe('ProjectStore & MCP Tool Registry End-to-End', () => {
  it('supports full MCP workflow: create, unit toggle, clone, edit, MEP, pins, compare, export', async () => {
    const dataDir = makeTempDir();
    const exportDir = makeTempDir();
    const store = new ProjectStore(dataDir);
    const { registry } = createBuilderGraidMcpServer(store, { exportDir });

    const parseText = (res: { content: Array<{ type: string; text?: string }> }) => {
      const first = res.content[0];
      if (!first || typeof first.text !== 'string') throw new Error('Expected text content');
      return JSON.parse(first.text);
    };

    // 1. Starter project is seeded automatically
    const listRes = parseText(await registry.callTool('list_projects', {}));
    expect(listRes.projects.length).toBe(1);
    const starterId = listRes.projects[0].id;

    // 2. Rename project via MCP and verify persistence
    const renameRes = parseText(
      await registry.callTool('rename_project', {
        projectId: starterId,
        name: 'Maple St. Remodel — Renamed',
      })
    );
    expect(renameRes.name).toBe('Maple St. Remodel — Renamed');

    // 2b. Toggle unit system & verify persistence on disk
    const unitRes = parseText(
      await registry.callTool('set_project_units', { projectId: starterId, units: 'metric' })
    );
    expect(unitRes.units).toBe('metric');
    const savedOnDisk = JSON.parse(
      fs.readFileSync(path.join(dataDir, `${starterId}.bgraid.json`), 'utf-8')
    );
    expect(savedOnDisk.meta.units).toBe('metric');

    // 3. Clone Option A and add a microwave drawer via MCP
    const cloneRes = parseText(
      await registry.callTool('clone_option', {
        projectId: starterId,
        newName: 'Option D — Island Microwave Test',
      })
    );
    expect(cloneRes.optionId).toBeTruthy();

    const addRes = parseText(
      await registry.callTool('add_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        catalogKey: 'microwave_drawer_24',
        x: '80"',
        y: '72"',
        rotation: 180,
        purpose: 'Quick Reheat & Kids Snacks',
      })
    );
    expect(addRes.added.code).toBe('MWD24');
    expect(addRes.added.purpose).toBe('Quick Reheat & Kids Snacks');

    // Update cabinet purpose via MCP update_element & verify Cabinet Schedule carries it
    const baseCab = store
      .getProject(starterId)!
      .options.find((o) => o.id === cloneRes.optionId)!
      .elements.find((e) => e.category === 'base_cabinet')!;
    const purposeUpd = parseText(
      await registry.callTool('update_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        elementId: baseCab.id,
        purpose: 'Pots & Pans',
      })
    );
    expect(purposeUpd.updated.purpose).toBe('Pots & Pans');
    const schedWithPurpose = parseText(
      await registry.callTool('get_schedules', {
        projectId: starterId,
        optionId: cloneRes.optionId,
      })
    );
    expect(
      schedWithPurpose.schedules.cabinets.find((r: { id: string }) => r.id === baseCab.id)?.purpose
    ).toBe('Pots & Pans');

    // 3b. Customize island backFace independently via MCP update_element
    const projSnapshot = store.getProject(starterId)!;
    const clonedOpt = projSnapshot.options.find((o) => o.id === cloneRes.optionId)!;
    const isl = clonedOpt.elements.find((e) => e.category === 'island')!;
    const backUpdate = parseText(
      await registry.callTool('update_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        elementId: isl.id,
        backFace: { style: 'wainscoting', panels: 4 },
      })
    );
    expect(backUpdate.updated.doors).toBe(isl.doors);
    expect(backUpdate.updated.backFace.style).toBe('wainscoting');
    expect(backUpdate.updated.backFace.panels).toBe(4);
    const backElevRes = parseText(
      await registry.callTool('get_elevation_data', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        targetId: `island:${isl.id}:back`,
      })
    );
    const backIslProj = backElevRes.elevation.elements.find(
      (e: { element: { id: string } }) => e.element.id === isl.id
    );
    expect(backIslProj.faceConfig.style).toBe('wainscoting');
    expect(backIslProj.faceConfig.doors).toBe(0);

    // 3c. Set unequal drawer heights (shallow upper + deep pot drawer) & unequal door widths via MCP
    const cooktopAdd = parseText(
      await registry.callTool('add_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        catalogKey: 'cooktop_36',
        x: '12"',
        y: '0"',
        rotation: 0,
        wallId: 'wall-north',
        drawerHeights: ['8"', '18"'],
      })
    );
    expect(cooktopAdd.added.drawers).toBe(2);
    expect(cooktopAdd.added.drawerHeights).toEqual([8, 18]);

    const northElev = parseText(
      await registry.callTool('get_elevation_data', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        targetId: 'wall-north',
      })
    );
    const cooktopProj = northElev.elevation.elements.find(
      (e: { element: { id: string } }) => e.element.id === cooktopAdd.added.id
    );
    expect(cooktopProj.faceConfig.drawerHeights).toEqual([8, 18]);

    // 3d. Configure separate 3D materials, panel-ready appliance, reeded-glass display upper, and countertop-only slab via MCP
    const matRes = parseText(
      await registry.callTool('update_option_materials', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        materials: {
          baseCabinets: { color: '#caa77b', pattern: 'wood_oak' },
          upperCabinets: { color: '#caa77b', pattern: 'wood_oak' },
          island: { color: '#6f523b', pattern: 'wood_walnut' },
          shelves: { color: '#caa77b', pattern: 'wood_oak' },
          toeKicks: { color: '#8d6b43', pattern: 'wood_oak' },
          backsplash: { color: '#f5f1e8', secondaryColor: '#d4ccc0', pattern: 'tile_square' },
          floor: { color: '#c6a77f', pattern: 'floor_herringbone' },
        },
      })
    );
    expect(matRes.finishPalette.materials.upperCabinets.pattern).toBe('wood_oak');

    // 3e. Add a custom 3D appliance via dedicated MCP add_custom_appliance tool
    const customApplRes = parseText(
      await registry.callTool('add_custom_appliance', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        code: 'ESPR',
        name: 'La Marzocco Linea Micra',
        purpose: 'Morning Espresso Bar',
        x: '24"',
        y: '4"',
        width: '12"',
        depth: '15"',
        height: '14"',
        elevation: '36"',
        preset: 'espresso_machine',
        finish: 'matte_black',
        modelUrl: '/api/assets/espresso.glb',
        modelRotationY: 90,
        modelFit: 'contain',
        unitCost: 3900,
      })
    );
    expect(customApplRes.added.type).toBe('custom_appliance');
    expect(customApplRes.added.elevation).toBe(36);
    expect(customApplRes.added.customModel.preset).toBe('espresso_machine');
    expect(customApplRes.added.customModel.finish).toBe('matte_black');
    expect(customApplRes.added.customModel.url).toBe('/api/assets/espresso.glb');
    expect(customApplRes.added.customModel.rotationY).toBe(90);

    // 3f. Add a pocket-door coffee bar pantry from catalog & toggle open/closed via MCP
    const pocketAdd = parseText(
      await registry.callTool('add_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        catalogKey: 'pocket_coffee_bar_36',
        x: '120"',
        y: '0"',
        rotation: 0,
        wallId: 'wall-north',
      })
    );
    expect(pocketAdd.added.doorMechanism).toBe('pocket');
    expect(pocketAdd.added.doorsOpen).toBe(true);
    expect(pocketAdd.added.interiorConfig.rolloutDrawers).toBe(4);
    expect(pocketAdd.added.interiorConfig.upperBridgeHeight).toBe(16);

    const pocketClose = parseText(
      await registry.callTool('update_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        elementId: pocketAdd.added.id,
        doorsOpen: false,
        interiorConfig: { rolloutColumns: 2, rolloutDrawers: 3 },
      })
    );
    expect(pocketClose.updated.doorsOpen).toBe(false);
    expect(pocketClose.updated.interiorConfig.rolloutColumns).toBe(2);
    expect(pocketClose.updated.interiorConfig.rolloutDrawers).toBe(3);

    // 3g. Create a Closet project and an Exterior Yard project via MCP and verify space-aware analysis
    const closetProj = parseText(
      await registry.callTool('create_project', {
        name: 'Primary Walk-In Closet',
        spaceType: 'closet',
        layoutStyle: 'walk_in_u_closet',
      })
    );
    expect(closetProj.spaceType).toBe('closet');
    const closetAnalysis = parseText(
      await registry.callTool('analyze_option', { projectId: closetProj.projectId })
    );
    expect(closetAnalysis.checks.some((c: { code: string }) => c.code === 'CLOSET-02')).toBe(true);
    expect(closetAnalysis.checks.some((c: { code: string }) => c.code === 'NKBA-01')).toBe(false);

    const yardProj = parseText(
      await registry.callTool('create_project', {
        name: 'Backyard Patio & Garden',
        spaceType: 'exterior',
        layoutStyle: 'backyard_patio_lounge',
      })
    );
    expect(yardProj.spaceType).toBe('exterior');
    const yardAnalysis = parseText(
      await registry.callTool('analyze_option', { projectId: yardProj.projectId })
    );
    expect(yardAnalysis.checks.some((c: { code: string }) => c.code === 'SITE-01')).toBe(true);
    expect(yardAnalysis.checks.some((c: { code: string }) => c.code === 'SITE-03')).toBe(true);
    expect(yardAnalysis.checks.some((c: { code: string }) => c.code === 'NKBA-01')).toBe(false);
    // Dining table on patio under pergola must not trigger false CAD-01 collisions
    const yardCadCheck = yardAnalysis.checks.find((c: { code: string }) => c.code === 'CAD-01');
    expect(yardCadCheck?.status).toBe('pass');
    expect(matRes.finishPalette.materials.floor.pattern).toBe('floor_herringbone');
    expect(matRes.finishPalette.materials.backsplash.pattern).toBe('tile_square');

    const reededAdd = parseText(
      await registry.callTool('add_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        catalogKey: 'upper_reeded_30x36',
        x: '60"',
        y: '0"',
        rotation: 0,
        wallId: 'wall-north',
      })
    );
    expect(reededAdd.added.doorStyle).toBe('reeded_glass');
    expect(reededAdd.added.interiorLight).toBe(true);

    const slabAdd = parseText(
      await registry.callTool('add_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        catalogKey: 'countertop_slab_72',
        x: '40"',
        y: '68"',
        waterfallSides: ['left', 'right'],
      })
    );
    expect(slabAdd.added.type).toBe('countertop_slab');
    expect(slabAdd.added.waterfallSides).toEqual(['left', 'right']);

    const fridge = clonedOpt.elements.find((e) => e.type === 'refrigerator')!;
    const prRes = parseText(
      await registry.callTool('update_element', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        elementId: fridge.id,
        panelReady: true,
      })
    );
    expect(prRes.updated.panelReady).toBe(true);

    // 3e. Add a blank fascia panel above the cooktop via MCP add_blank_panel
    const panelRes = parseText(
      await registry.callTool('add_blank_panel', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        code: 'FP-CKT',
        name: 'Cooktop Fascia Panel',
        x: '12"',
        y: '0"',
        width: '36"',
        depth: '24"',
        height: '7.75"',
        elevation: '26.75"',
        rotation: 0,
        wallId: 'wall-north',
        surface: 'base',
      })
    );
    expect(panelRes.added.type).toBe('filler_panel');
    expect(panelRes.added.doors).toBe(0);
    expect(panelRes.added.drawers).toBe(0);
    expect(panelRes.added.elevation).toBeCloseTo(26.75, 2);

    // 4. Auto-generate MEP & analyze
    const mepRes = parseText(
      await registry.callTool('auto_generate_mep', {
        projectId: starterId,
        optionId: cloneRes.optionId,
      })
    );
    expect(mepRes.count).toBeGreaterThan(8);

    const analysisRes = parseText(
      await registry.callTool('analyze_option', {
        projectId: starterId,
        optionId: cloneRes.optionId,
      })
    );
    expect(analysisRes.metrics.nkbaScore).toBeGreaterThan(0);

    // 5. Add, reply to, and resolve a review pin
    const pinRes = parseText(
      await registry.callTool('add_annotation', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        view: 'plan',
        x: 90,
        y: 80,
        category: 'design',
        title: 'Verify island microwave clearance',
      })
    );
    const replyRes = parseText(
      await registry.callTool('reply_annotation', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        annotationId: pinRes.annotation.id,
        body: 'Confirmed 44" aisle clearance in front of microwave drawer.',
        resolve: true,
      })
    );
    expect(replyRes.annotation.status).toBe('resolved');
    expect(replyRes.annotation.replies.length).toBe(1);

    // 6. Export SVG sheet to disk
    const exportRes = parseText(
      await registry.callTool('export_sheet_svg', {
        projectId: starterId,
        optionId: cloneRes.optionId,
        sheet: 'elevations',
      })
    );
    expect(exportRes.exported).toBe(true);
    expect(fs.existsSync(exportRes.path)).toBe(true);

    // 7. Add dining table + chairs & bench via MCP add_dining_set and verify analysis
    const diningOptRes = parseText(
      await registry.callTool('create_option', {
        projectId: starterId,
        name: 'Option E — Dining Area',
        layoutStyle: 'empty',
        setActive: false,
      })
    );
    const rectSet = parseText(
      await registry.callTool('add_dining_set', {
        projectId: starterId,
        optionId: diningOptRes.optionId,
        shape: 'rectangular',
        x: '24"',
        y: '36"',
        width: '78"',
        depth: '38"',
        chairCount: 6,
      })
    );
    expect(rectSet.table.type).toBe('dining_table');
    expect(rectSet.seating).toHaveLength(6);
    expect(rectSet.addedCount).toBe(7);

    const benchSet = parseText(
      await registry.callTool('add_dining_set', {
        projectId: starterId,
        optionId: diningOptRes.optionId,
        shape: 'rectangular',
        x: '24"',
        y: '100"',
        width: '60"',
        depth: '36"',
        chairCount: 3,
        includeBench: true,
      })
    );
    expect(benchSet.seating.some((s: { type: string }) => s.type === 'dining_bench')).toBe(true);
    expect(benchSet.seating.filter((s: { type: string }) => s.type === 'dining_chair')).toHaveLength(3);

    const roundSet = parseText(
      await registry.callTool('add_dining_set', {
        projectId: starterId,
        optionId: diningOptRes.optionId,
        shape: 'round',
        x: '110"',
        y: '40"',
        width: '48"',
        chairCount: 4,
      })
    );
    expect(roundSet.table.type).toBe('round_table');
    expect(roundSet.seating).toHaveLength(4);

    const diningAnalysis = parseText(
      await registry.callTool('analyze_option', {
        projectId: starterId,
        optionId: diningOptRes.optionId,
      })
    );
    // 6 chairs + 3 chairs + 1 48" bench (2 seats) + 4 chairs = 15 dining seats
    expect(diningAnalysis.metrics.seatingCount).toBe(15);
    const cadCheck = diningAnalysis.checks.find((c: { code: string }) => c.code === 'CAD-01');
    expect(cadCheck?.status).toBe('pass');
    expect(
      diningAnalysis.checks.some((c: { code: string }) => c.code === 'NKBA-09')
    ).toBe(false);
  });

  it('serves REST API and Streamable HTTP MCP (/mcp) cleanly on localhost', async () => {
    const dataDir = makeTempDir();
    const exportDir = makeTempDir();
    const srv = createAppServer({ port: 0, dataDir, exportDir });

    await new Promise<void>((resolve) => {
      srv.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
      expect(health.ok).toBe(true);
      expect(health.projects).toBe(1);

      const svgRes = await fetch(`${baseUrl}/api/projects/maple-st-kitchen/export/svg?sheet=plan`);
      expect(svgRes.ok).toBe(true);
      expect(await svgRes.text()).toContain('A1.01');

      const shareHtmlRes = await fetch(
        `${baseUrl}/api/projects/maple-st-kitchen/export/share-html?view=3d&stripAnnotations=1`
      );
      expect(shareHtmlRes.ok).toBe(true);
      const shareHtml = await shareHtmlRes.text();
      expect(shareHtml).toContain('window.__BUILDER_GRAID_SHARED_PROJECT__');
      expect(shareHtml).toContain('Maple St. Kitchen Remodel');

      // Real MCP JSON-RPC tools/list over Streamable HTTP /mcp
      const mcpResp = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
          params: {},
        }),
      });
      expect(mcpResp.ok).toBe(true);
      const rawBody = await mcpResp.text();
      expect(rawBody).toContain('list_projects');
      expect(rawBody).toContain('rename_project');
      expect(rawBody).toContain('delete_project');
      expect(rawBody).toContain('compare_options');
      expect(rawBody).toContain('auto_generate_mep');
      expect(rawBody).toContain('add_dining_set');
      expect(rawBody).toContain('add_custom_appliance');
      expect(rawBody).toContain('set_ui_view');

      // Test 3D model asset upload & retrieval (/api/assets/upload -> /api/assets/:filename)
      const sampleObj = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';
      const uploadRes = await fetch(`${baseUrl}/api/assets/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: 'Test Espresso.obj',
          base64: Buffer.from(sampleObj, 'utf8').toString('base64'),
        }),
      }).then((r) => r.json());
      expect(uploadRes.format).toBe('obj');
      expect(uploadRes.url).toMatch(/^\/api\/assets\/test-espresso-[a-z0-9]+\.obj$/);
      const fetchedAsset = await fetch(`${baseUrl}${uploadRes.url}`);
      expect(fetchedAsset.ok).toBe(true);
      expect(await fetchedAsset.text()).toBe(sampleObj);

      // Test Photoreal Studio status & gallery listing endpoints
      const renderStatus = await fetch(`${baseUrl}/api/render/status`).then((r) => r.json());
      expect(renderStatus.provider).toBe('gemini');
      expect(typeof renderStatus.configured).toBe('boolean');

      const rendersList = await fetch(
        `${baseUrl}/api/projects/maple-st-kitchen/renders`
      ).then((r) => r.json());
      expect(Array.isArray(rendersList.renders)).toBe(true);

      // Test REST create, PATCH rename, and DELETE project
      const createdProj = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Temp Kitchen' }),
      }).then((r) => r.json());
      expect(createdProj.meta.name).toBe('Temp Kitchen');

      const renamed = await fetch(`${baseUrl}/api/projects/${createdProj.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Renamed Temp Kitchen' }),
      }).then((r) => r.json());
      expect(renamed.project.meta.name).toBe('Renamed Temp Kitchen');

      const delRes = await fetch(`${baseUrl}/api/projects/${createdProj.id}`, {
        method: 'DELETE',
      }).then((r) => r.json());
      expect(delRes.deleted).toBe(true);
      expect(delRes.projects.some((p: { id: string }) => p.id === createdProj.id)).toBe(false);
    } finally {
      await srv.close();
    }
  });
});

it('swings an east-wall bathroom door outside while keeping its north hinge', () => {
  const project = createStarterProject();
  const wall = { ...project.room.walls.find(w => w.id === 'wall-east')!, x1: 94, x2: 94, y2: 102 };
  const door = { ...project.room.openings[0], type: 'door' as const, wallId: wall.id, offset: 34, width: 32 };
  for (const swingDirection of ['out-left', 'in-left'] as const) {
    const seg = getOpeningWorldSegment(wall, { ...door, swingDirection });
    expect([seg.x1, seg.y1]).toEqual([94, 34]);
    expect(seg.x1 + seg.nx * door.width).toBe(swingDirection === 'out-left' ? 126 : 62);
  }
});
