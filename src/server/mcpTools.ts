import fs from 'node:fs';
import path from 'node:path';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { analyzeOption } from '../shared/analysis.js';
import {
  DEFAULT_COST_CATALOG,
  ELEMENT_CATALOG,
  findCatalogItem,
  findMepCatalogItem,
  MEP_CATALOG,
} from '../shared/catalog.js';
import { compareOptions } from '../shared/diff.js';
import { listElevationTargets, projectWallElevation } from '../shared/geometry.js';
import { generateSchedules } from '../shared/schedules.js';
import {
  AnnotationCategorySchema,
  BackFaceSchema,
  CabinetInteriorSchema,
  CustomApplianceFinishSchema,
  CustomAppliancePresetSchema,
  CustomModelSpecSchema,
  DoorMechanismSchema,
  DoorStyleSchema,
  ElementCategorySchema,
  ElementTypeSchema,
  MaterialSpecSchema,
  MepCategorySchema,
  MepTypeSchema,
  OpeningTypeSchema,
  OptionMaterialsSchema,
  RotationSchema,
  SpaceTypeSchema,
  SwingDirectionSchema,
  UnitSystemSchema,
  WaterfallSideSchema,
  type DesignOption,
  type KitchenElement,
  type MepItem,
  type Opening,
  type OptionMaterials,
  type Project,
  type ReviewAnnotation,
  type UiFocusEvent,
  type Wall,
} from '../shared/schema.js';
import {
  renderComparisonSheetSvg,
  renderElevationsSheetSvg,
  renderFloorPlanSheetSvg,
  renderMepSheetSvg,
} from '../shared/svgExport.js';
import {
  autoGenerateMep,
  buildDiningSetElements,
  createDefaultRoomShell,
  createExteriorWalls,
  createStandardWalls,
  generateKitchenOption,
  getDefaultLayoutStyle,
  makeId,
  type LayoutStyle,
} from '../shared/templates.js';
import { formatArea, formatDimension, formatVolume, parseDimension } from '../shared/units.js';
import { buildStandaloneShareHtml, publishProjectToGist } from './shareExport.js';
import type { ProjectStore } from './store.js';

type ToolResult = CallToolResult;

function jsonResult(data: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(message: string): ToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: `Error: ${message}` }],
  };
}

function resolveDim(val: number | string | undefined, units: 'imperial' | 'metric'): number | undefined {
  if (val === undefined) return undefined;
  if (typeof val === 'number') return val;
  const parsed = parseDimension(val, units);
  return parsed ?? undefined;
}

function resolveDimArray(
  vals: Array<number | string> | undefined,
  units: 'imperial' | 'metric'
): number[] | undefined {
  if (vals === undefined) return undefined;
  const resolved = vals
    .map((v) => resolveDim(v, units))
    .filter((v): v is number => v !== undefined && Number.isFinite(v) && v > 0);
  return resolved.length > 0 ? resolved : undefined;
}

function getOptionOrThrow(project: Project, optionId?: string): DesignOption {
  const id = optionId ?? project.activeOptionId;
  const opt = project.options.find((o) => o.id === id);
  if (!opt) {
    throw new Error(
      `Option "${id}" not found. Available options: ${project.options.map((o) => `${o.id} (${o.name})`).join(', ')}`
    );
  }
  return opt;
}

const DimValueSchema = z.union([z.number(), z.string()]);

export interface ToolHandlerRegistry {
  callTool(name: string, args: Record<string, unknown>): Promise<ToolResult>;
}

export function createBuilderGraidMcpServer(
  store: ProjectStore,
  options?: {
    exportDir?: string;
    remoteProxy?: (
      toolName: string,
      args: Record<string, unknown>
    ) => Promise<ToolResult | null>;
  }
): { server: McpServer; registry: ToolHandlerRegistry } {
  const exportDir = path.resolve(options?.exportDir ?? path.join(process.cwd(), 'exports'));
  const remoteProxy = options?.remoteProxy;

  const server = new McpServer({
    name: 'builder-graid',
    version: '1.0.0',
  });

  const handlers = new Map<string, (args: Record<string, unknown>) => Promise<ToolResult>>();

  // Helper that registers a tool with McpServer AND stores it in the local RPC registry
  function register<T extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: T,
    fn: (parsed: z.infer<z.ZodObject<T>>) => Promise<ToolResult> | ToolResult
  ) {
    const zodObj = z.object(shape);
    handlers.set(name, async (rawArgs) => {
      try {
        const parsed = zodObj.parse(rawArgs);
        return await fn(parsed);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    });

    server.registerTool(
      name,
      {
        description,
        inputSchema: shape as z.ZodRawShape,
      },
      async (parsed) => {
        try {
          if (remoteProxy) {
            const proxied = await remoteProxy(name, (parsed ?? {}) as Record<string, unknown>);
            if (proxied) return proxied;
            store.reloadFromDisk();
          }
          return await fn((parsed ?? {}) as z.infer<z.ZodObject<T>>);
        } catch (err) {
          return errorResult(err instanceof Error ? err.message : String(err));
        }
      }
    );
  }

  // ==================== PROJECT TOOLS ====================

  register(
    'list_projects',
    'List all saved Builder Graid kitchen projects with metadata and unit systems.',
    {},
    () => jsonResult({ projects: store.listProjects() })
  );

  register(
    'get_project',
    'Fetch the complete JSON state of a project (room shell, all options, elements, MEP, annotations). Defaults to the most recently updated project if projectId is omitted.',
    {
      projectId: z.string().optional().describe('Project ID (optional; defaults to latest project)'),
    },
    ({ projectId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      return jsonResult(project);
    }
  );

  register(
    'create_project',
    'Create a new Builder Graid architectural project (kitchen, walk-in/reach-in closet, or exterior yard/landscaping) with dimensions, unit preference, and starter layout.',
    {
      name: z.string().min(1).describe('Project title, e.g. "Oak Ave Kitchen", "Primary Walk-In Closet", or "Backyard Patio"'),
      spaceType: SpaceTypeSchema.default('kitchen').describe(
        'Type of space to design: "kitchen", "closet" (walk-in / reach-in dressing room), or "exterior" (yard / patio / landscaping)'
      ),
      width: DimValueSchema.optional().describe('Space width (inches or dimension string; defaults: 168" kitchen, 120" closet, 360" yard)'),
      depth: DimValueSchema.optional().describe('Space depth (inches or dimension string; defaults: 144" kitchen, 108" closet, 288" yard)'),
      ceilingHeight: DimValueSchema.optional().describe('Ceiling or house eave height (default 96" indoor, 108" exterior)'),
      units: UnitSystemSchema.default('imperial').describe('Persisted unit preference: "imperial" or "metric"'),
      address: z.string().optional(),
      client: z.string().optional(),
      layoutStyle: z
        .enum([
          'l_shape_island',
          'u_shape_peninsula',
          'galley_pantry',
          'single_wall_island',
          'walk_in_u_closet',
          'walk_in_island_closet',
          'reach_in_closet',
          'backyard_patio_lounge',
          'pool_courtyard',
          'garden_retreat',
          'empty',
        ])
        .optional()
        .describe('Initial starter layout to generate (defaults to best starter for the selected spaceType)'),
    },
    (args) => {
      const spaceType = args.spaceType ?? 'kitchen';
      const w = resolveDim(args.width, args.units);
      const d = resolveDim(args.depth, args.units);
      const ch = resolveDim(args.ceilingHeight, args.units);
      const now = new Date().toISOString();
      const slug =
        args.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) || makeId('proj');
      const id = store.getProject(slug) ? `${slug}-${Date.now().toString(36).slice(-4)}` : slug;

      const room = createDefaultRoomShell(spaceType, w, d, ch);
      const style = args.layoutStyle ?? getDefaultLayoutStyle(spaceType);

      const firstOption: DesignOption =
        style === 'empty'
          ? {
              id: makeId('opt'),
              name: 'Option A — Baseline',
              summary: 'Empty space shell ready for custom layout.',
              finishPalette: {
                cabinetColor: 'Rift White Oak',
                countertopMaterial: 'Honed Quartzite (3cm)',
                backsplashMaterial: 'Ceramic Tile',
                hardwareFinish: 'Brushed Brass',
              },
              wallOverrides: [],
              openingOverrides: [],
              elements: [],
              mep: [],
              annotations: [],
              createdAt: now,
              updatedAt: now,
            }
          : generateKitchenOption(room, style as LayoutStyle);

      const project: Project = {
        schemaVersion: 1,
        id,
        meta: {
          name: args.name,
          spaceType,
          description: '',
          address: args.address ?? '',
          client: args.client ?? '',
          designer: 'Builder Graid Studio',
          units: args.units,
          createdAt: now,
          updatedAt: now,
        },
        room,
        costCatalog: { ...DEFAULT_COST_CATALOG },
        activeOptionId: firstOption.id,
        options: [firstOption],
      };

      const saved = store.saveProject(project, 'mcp', `MCP: Created ${spaceType} project "${args.name}"`);
      store.emitUiFocus({
        type: 'ui_focus',
        projectId: saved.id,
        optionId: saved.activeOptionId,
        workspace: 'plan',
        toast: `Created project "${saved.meta.name}"`,
      });
      return jsonResult({
        projectId: saved.id,
        spaceType: saved.meta.spaceType,
        activeOptionId: saved.activeOptionId,
        units: saved.meta.units,
      });
    }
  );

  register(
    'rename_project',
    'Rename an existing saved project by ID (or the active default project if projectId is omitted).',
    {
      projectId: z.string().optional(),
      name: z.string().min(1).describe('New project name'),
    },
    ({ projectId, name }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const trimmed = name.trim();
      if (!trimmed) return errorResult('Project name cannot be empty.');
      const previousName = project.meta.name;
      project.meta.name = trimmed;
      const saved = store.saveProject(project, 'mcp', `MCP: Renamed project to "${trimmed}"`);
      return jsonResult({ projectId: saved.id, previousName, name: saved.meta.name });
    }
  );

  register(
    'delete_project',
    'Delete a saved project by ID.',
    { projectId: z.string().min(1) },
    ({ projectId }) => {
      const ok = store.deleteProject(projectId);
      if (!ok) return errorResult(`Project "${projectId}" not found.`);
      return jsonResult({ deleted: true, projectId });
    }
  );

  register(
    'set_project_units',
    'Toggle a project\'s unit system ("imperial" or "metric") and persist the choice in the project file.',
    {
      projectId: z.string().optional(),
      units: UnitSystemSchema,
    },
    ({ projectId, units }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      project.meta.units = units;
      const saved = store.saveProject(project, 'mcp', `MCP: Switched units to ${units}`);
      return jsonResult({ projectId: saved.id, units: saved.meta.units });
    }
  );

  register(
    'update_room_shell',
    'Update room shell dimensions (width, depth, ceilingHeight) or project metadata.',
    {
      projectId: z.string().optional(),
      width: DimValueSchema.optional(),
      depth: DimValueSchema.optional(),
      ceilingHeight: DimValueSchema.optional(),
      name: z.string().optional(),
      address: z.string().optional(),
      client: z.string().optional(),
      designer: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const u = project.meta.units;
      const w = resolveDim(args.width, u) ?? project.room.width;
      const d = resolveDim(args.depth, u) ?? project.room.depth;
      const ch = resolveDim(args.ceilingHeight, u) ?? project.room.ceilingHeight;

      if (w !== project.room.width || d !== project.room.depth || ch !== project.room.ceilingHeight) {
        project.room.width = w;
        project.room.depth = d;
        project.room.ceilingHeight = ch;
        // Update standard perimeter walls while preserving custom interior walls
        const interiorWalls = project.room.walls.filter((wall) => wall.side === 'interior');
        project.room.walls = [
          ...(project.meta.spaceType === 'exterior'
            ? createExteriorWalls(w, d, ch)
            : createStandardWalls(w, d, ch)),
          ...interiorWalls,
        ];
      }
      if (args.name) project.meta.name = args.name;
      if (args.address !== undefined) project.meta.address = args.address;
      if (args.client !== undefined) project.meta.client = args.client;
      if (args.designer !== undefined) project.meta.designer = args.designer;

      const saved = store.saveProject(project, 'mcp', 'MCP: Updated room shell');
      return jsonResult({
        projectId: saved.id,
        room: {
          width: formatDimension(saved.room.width, u),
          depth: formatDimension(saved.room.depth, u),
          ceilingHeight: formatDimension(saved.room.ceilingHeight, u),
        },
      });
    }
  );

  // ==================== OPTION TOOLS ====================

  register(
    'list_options',
    'List all design options in a project along with summary metrics, NKBA score, and estimated cost.',
    { projectId: z.string().optional() },
    ({ projectId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const u = project.meta.units;
      const options = project.options.map((o) => {
        const a = analyzeOption(project, o);
        return {
          id: o.id,
          name: o.name,
          summary: o.summary,
          active: o.id === project.activeOptionId,
          elementCount: o.elements.length,
          openAnnotations: o.annotations.filter((pin) => pin.status === 'open').length,
          countertopArea: formatArea(a.metrics.countertopAreaSqIn, u),
          storageVolume: formatVolume(a.metrics.storageVolumeCuIn, u),
          seatingCount: a.metrics.seatingCount,
          nkbaScore: a.metrics.nkbaScore,
          estimatedCost: a.metrics.estimatedCost.total,
        };
      });
      return jsonResult({ projectId: project.id, units: u, options });
    }
  );

  register(
    'create_option',
    'Create a new design option (either blank or auto-generated from a kitchen layout style).',
    {
      projectId: z.string().optional(),
      name: z.string().min(1),
      summary: z.string().optional(),
      layoutStyle: z
        .enum([
          'l_shape_island',
          'u_shape_peninsula',
          'galley_pantry',
          'single_wall_island',
          'walk_in_u_closet',
          'walk_in_island_closet',
          'reach_in_closet',
          'backyard_patio_lounge',
          'pool_courtyard',
          'garden_retreat',
          'empty',
        ])
        .default('empty'),
      setActive: z.boolean().default(true),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const now = new Date().toISOString();
      const newOpt: DesignOption =
        args.layoutStyle === 'empty'
          ? {
              id: makeId('opt'),
              name: args.name,
              summary: args.summary ?? '',
              finishPalette: {
                cabinetColor: 'Rift White Oak',
                countertopMaterial: 'Honed Quartzite (3cm)',
                backsplashMaterial: 'Ceramic Tile',
                hardwareFinish: 'Brushed Brass',
              },
              wallOverrides: [],
              openingOverrides: [],
              elements: [],
              mep: [],
              annotations: [],
              createdAt: now,
              updatedAt: now,
            }
          : generateKitchenOption(project.room, args.layoutStyle as LayoutStyle, args.name);

      if (args.summary) newOpt.summary = args.summary;
      project.options.push(newOpt);
      if (args.setActive) project.activeOptionId = newOpt.id;
      store.saveProject(project, 'mcp', `MCP: Created option "${newOpt.name}"`);
      return jsonResult({ optionId: newOpt.id, name: newOpt.name, elementCount: newOpt.elements.length });
    }
  );

  register(
    'clone_option',
    'Clone an existing design option to explore an alternative layout variation for comparison.',
    {
      projectId: z.string().optional(),
      sourceOptionId: z.string().optional().describe('Option ID to clone (defaults to active option)'),
      newName: z.string().min(1).describe('Name for the cloned option'),
      summary: z.string().optional(),
      setActive: z.boolean().default(true),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const src = getOptionOrThrow(project, args.sourceOptionId);
      const now = new Date().toISOString();
      const cloned: DesignOption = {
        ...structuredClone(src),
        id: makeId('opt'),
        name: args.newName,
        summary: args.summary ?? `Cloned from ${src.name}`,
        createdAt: now,
        updatedAt: now,
      };
      project.options.push(cloned);
      if (args.setActive) project.activeOptionId = cloned.id;
      store.saveProject(project, 'mcp', `MCP: Cloned "${src.name}" → "${cloned.name}"`);
      return jsonResult({ optionId: cloned.id, name: cloned.name, clonedFrom: src.id });
    }
  );

  register(
    'delete_option',
    'Delete a design option from a project (at least one option must remain).',
    {
      projectId: z.string().optional(),
      optionId: z.string().min(1),
    },
    ({ projectId, optionId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      if (project.options.length <= 1) {
        return errorResult('Cannot delete the only remaining option in a project.');
      }
      const idx = project.options.findIndex((o) => o.id === optionId);
      if (idx === -1) return errorResult(`Option "${optionId}" not found.`);
      const [removed] = project.options.splice(idx, 1);
      if (project.activeOptionId === optionId) {
        project.activeOptionId = project.options[0].id;
      }
      store.saveProject(project, 'mcp', `MCP: Deleted option "${removed.name}"`);
      return jsonResult({ deleted: true, optionId, activeOptionId: project.activeOptionId });
    }
  );

  register(
    'set_active_option',
    'Switch the active design option in a project.',
    {
      projectId: z.string().optional(),
      optionId: z.string().min(1),
    },
    ({ projectId, optionId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      project.activeOptionId = opt.id;
      store.saveProject(project, 'mcp', `MCP: Switched to "${opt.name}"`);
      store.emitUiFocus({ type: 'ui_focus', projectId: project.id, optionId: opt.id });
      return jsonResult({ activeOptionId: opt.id, name: opt.name });
    }
  );

  register(
    'compare_options',
    'Compare two design options side-by-side: geometric diffs, plumbing/wall relocations, NKBA scores, storage/countertop deltas, and estimated cost delta.',
    {
      projectId: z.string().optional(),
      optionAId: z.string().min(1),
      optionBId: z.string().min(1),
    },
    ({ projectId, optionAId, optionBId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const optA = getOptionOrThrow(project, optionAId);
      const optB = getOptionOrThrow(project, optionBId);
      const comp = compareOptions(project, optA, optB);
      return jsonResult(comp);
    }
  );

  register(
    'update_option_materials',
    'Set separate 3D/finish material controls for an option: baseCabinets, upperCabinets, tallCabinets, island, shelves, toeKicks, countertops, islandCountertop, backsplash (tile pattern/color/grout), floor (plank/herringbone/terrazzo/slate), walls, and hardware.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      cabinetColor: z.string().optional().describe('Optional human-readable cabinet finish description'),
      countertopMaterial: z.string().optional(),
      backsplashMaterial: z.string().optional(),
      hardwareFinish: z.string().optional(),
      materials: OptionMaterialsSchema.optional().describe(
        'Structured per-surface material overrides ({ baseCabinets, upperCabinets, tallCabinets, island, shelves, toeKicks, countertops, islandCountertop, backsplash, floor, walls, hardware })'
      ),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);

      if (args.cabinetColor !== undefined) opt.finishPalette.cabinetColor = args.cabinetColor;
      if (args.countertopMaterial !== undefined)
        opt.finishPalette.countertopMaterial = args.countertopMaterial;
      if (args.backsplashMaterial !== undefined)
        opt.finishPalette.backsplashMaterial = args.backsplashMaterial;
      if (args.hardwareFinish !== undefined)
        opt.finishPalette.hardwareFinish = args.hardwareFinish;

      if (args.materials) {
        const current: OptionMaterials = { ...(opt.finishPalette.materials ?? {}) };
        for (const [k, spec] of Object.entries(args.materials)) {
          if (spec) {
            const key = k as keyof OptionMaterials;
            current[key] = { ...(current[key] ?? {}), ...spec };
          }
        }
        opt.finishPalette.materials = current;
      }

      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Updated 3D materials for ${opt.name}`);
      return jsonResult({ optionId: opt.id, finishPalette: opt.finishPalette });
    }
  );

  // ==================== CATALOG & ELEMENTS ====================

  register(
    'get_catalog',
    'Return the complete catalog of standard kitchen cabinets, islands, appliances, fixtures, dining tables/chairs/benches, bar stools, and MEP items.',
    {
      category: z.string().optional().describe('Optional filter by category (e.g. "base_cabinet", "appliance", "furniture", "seating", "mep")'),
    },
    ({ category }) => {
      if (category === 'mep') {
        return jsonResult({ mep: MEP_CATALOG });
      }
      const elements = category
        ? ELEMENT_CATALOG.filter((e) => e.category === category)
        : ELEMENT_CATALOG;
      return jsonResult({ elements, mep: category ? [] : MEP_CATALOG });
    }
  );

  register(
    'add_element',
    'Add a kitchen cabinet, appliance, island, sink, stool, dining table, dining chair, or dining bench to a design option. Supply catalogKey (e.g. "base_36", "range_36", "island_84x39", "dining_table_60x36", "round_table_48", "dining_chair", "dining_bench_60") and position (x, y).',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      catalogKey: z.string().optional().describe('Catalog key or code, e.g. "base_36", "B36", "range_36", "sink_33", "island_84x39", "dining_table_60x36", "round_table_48", "dining_chair"'),
      code: z.string().optional(),
      name: z.string().optional(),
      purpose: z
        .string()
        .optional()
        .describe('Functional cabinet purpose / storage zone label shown as a floating 3D label (e.g. "Pots & Pans", "Coffee Station", "Trash & Recycling")'),
      category: ElementCategorySchema.optional(),
      type: ElementTypeSchema.optional(),
      x: DimValueSchema,
      y: DimValueSchema,
      width: DimValueSchema.optional(),
      depth: DimValueSchema.optional(),
      height: DimValueSchema.optional(),
      elevation: DimValueSchema.optional(),
      rotation: RotationSchema.default(0),
      wallId: z.string().optional(),
      doors: z.number().int().min(0).max(6).optional(),
      drawers: z.number().int().min(0).max(6).optional(),
      hingeSide: z.enum(['left', 'right', 'both', 'none']).optional(),
      doorStyle: DoorStyleSchema.optional().describe(
        'Cabinet door front style: solid, shaker, glass, reeded_glass, mullion_glass, or open'
      ),
      doorMechanism: DoorMechanismSchema.optional().describe(
        'Door opening mechanism: hinged (standard swing) or pocket (retractable pocket doors for coffee bars / appliance garages)'
      ),
      doorsOpen: z
        .boolean()
        .optional()
        .describe('Visualize this cabinet with its doors (or pocket doors / drawers) open in 3D, elevation, and plan'),
      interiorConfig: CabinetInteriorSchema.optional().describe(
        'Interior layout for pocket-door & open cabinets ({ counterHeight, shelves, rolloutDrawers, rolloutColumns, upperBridgeHeight })'
      ),
      panelReady: z
        .boolean()
        .optional()
        .describe('True for panel-ready fridge/dishwasher fronts matching surrounding cabinetry'),
      interiorLight: z
        .boolean()
        .optional()
        .describe('Enable warm interior cabinet accent lighting (great for glass/reeded-glass doors)'),
      waterfallSides: z
        .array(WaterfallSideSchema)
        .optional()
        .describe('Stone waterfall legs on countertop slabs or islands (left, right, front, back)'),
      material: MaterialSpecSchema.optional().describe(
        'Optional per-element 3D material override ({ color, secondaryColor, pattern, roughness, metalness, tileScale })'
      ),
      customModel: CustomModelSpecSchema.optional().describe(
        'Optional custom 3D model (.glb/.gltf/.obj url or dataUrl) or procedural custom appliance preset'
      ),
      drawerHeights: z
        .array(DimValueSchema)
        .max(6)
        .optional()
        .describe('Explicit unequal drawer front heights from top to bottom (e.g. [8, 18] or ["6\\"", "12\\"", "12\\""])'),
      doorWidths: z
        .array(DimValueSchema)
        .max(6)
        .optional()
        .describe('Explicit unequal door front widths from left to right (e.g. [12, 24])'),
      countertop: z.boolean().optional(),
      backFace: BackFaceSchema.optional().describe(
        'Independent back/seating-side elevation spec for islands/peninsulas (style: plain_panel | wainscoting | cabinets | open_shelving)'
      ),
      unitCost: z.number().optional(),
      notes: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;
      const cat = args.catalogKey ? findCatalogItem(args.catalogKey) : undefined;

      if (!cat && (!args.category || !args.type || !args.width || !args.depth || !args.height)) {
        return errorResult(
          'Provide a valid catalogKey (see get_catalog) OR specify category, type, width, depth, and height.'
        );
      }

      const drawerHeights = resolveDimArray(args.drawerHeights, u) ?? cat?.drawerHeights;
      const doorWidths = resolveDimArray(args.doorWidths, u) ?? cat?.doorWidths;
      const el: KitchenElement = {
        id: makeId('el'),
        code: args.code ?? cat?.code ?? 'CUST',
        name: args.name ?? cat?.name ?? 'Custom Unit',
        purpose: args.purpose,
        category: args.category ?? cat!.category,
        type: args.type ?? cat!.type,
        x: resolveDim(args.x, u) ?? 0,
        y: resolveDim(args.y, u) ?? 0,
        width: resolveDim(args.width, u) ?? cat!.width,
        depth: resolveDim(args.depth, u) ?? cat!.depth,
        height: resolveDim(args.height, u) ?? cat!.height,
        elevation: resolveDim(args.elevation, u) ?? cat?.elevation ?? 0,
        rotation: args.rotation,
        wallId: args.wallId,
        doors: args.doors ?? (args.doorWidths ? doorWidths?.length : undefined) ?? cat?.doors ?? 1,
        drawers:
          args.drawers ??
          (args.drawerHeights && (args.doors ?? cat?.doors ?? 0) === 0
            ? drawerHeights?.length
            : undefined) ??
          cat?.drawers ??
          0,
        hingeSide: args.hingeSide ?? cat?.hingeSide ?? 'none',
        doorStyle: args.doorStyle ?? cat?.doorStyle,
        doorMechanism: args.doorMechanism ?? cat?.doorMechanism,
        doorsOpen: args.doorsOpen ?? cat?.doorsOpen,
        interiorConfig: args.interiorConfig ?? (cat?.interiorConfig ? { ...cat.interiorConfig } : undefined),
        panelReady: args.panelReady ?? cat?.panelReady,
        interiorLight: args.interiorLight ?? cat?.interiorLight,
        waterfallSides: args.waterfallSides,
        material: args.material,
        customModel: args.customModel ?? cat?.customModel,
        drawerHeights,
        doorWidths,
        countertop: args.countertop ?? cat?.countertop ?? false,
        overhang: cat?.overhang,
        backFace: args.backFace ?? cat?.backFace,
        unitCost: args.unitCost ?? cat?.defaultCost,
        notes: args.notes,
      };

      opt.elements.push(el);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Added ${el.name} to ${opt.name}`);
      return jsonResult({ added: el, optionId: opt.id });
    }
  );

  register(
    'add_blank_panel',
    'Add a blank finished cabinetry filler, fascia, apron, or surround panel to enclose gaps around appliances (cooktop apron, oven/microwave header, side fillers, or end panels) with no doors, drawers, pulls, or toe-kick.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      code: z.string().default('FP').describe('Short tag code, e.g. "FP-CKT", "FP-OVN", "FP-MW"'),
      name: z.string().default('Blank Filler Panel'),
      x: DimValueSchema,
      y: DimValueSchema,
      width: DimValueSchema,
      depth: DimValueSchema.default(24).describe('Depth in inches (24" aligns flush with standard cabinets; 0.75" creates a thin front fascia strip)'),
      height: DimValueSchema,
      elevation: DimValueSchema.default(0).describe('Bottom height AFF (e.g. 26.75" for cooktop apron, 30" for microwave header)'),
      rotation: RotationSchema.default(0),
      wallId: z.string().optional(),
      surface: z
        .enum(['base', 'upper', 'tall', 'island'])
        .default('base')
        .describe('Which cabinetry material group this blank panel should match'),
      panelType: z.enum(['filler_panel', 'end_panel']).default('filler_panel'),
      material: MaterialSpecSchema.optional(),
      notes: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;

      const categoryMap = {
        base: 'base_cabinet',
        upper: 'upper_cabinet',
        tall: 'tall_cabinet',
        island: 'island',
      } as const;

      const el: KitchenElement = {
        id: makeId('el'),
        code: args.code,
        name: args.name,
        category: categoryMap[args.surface],
        type: args.panelType,
        x: resolveDim(args.x, u) ?? 0,
        y: resolveDim(args.y, u) ?? 0,
        width: resolveDim(args.width, u) ?? 36,
        depth: resolveDim(args.depth, u) ?? 24,
        height: resolveDim(args.height, u) ?? 6,
        elevation: resolveDim(args.elevation, u) ?? 0,
        rotation: args.rotation,
        wallId: args.wallId,
        doors: 0,
        drawers: 0,
        hingeSide: 'none',
        countertop: false,
        material: args.material,
        notes: args.notes,
        unitCost: 180,
      };

      opt.elements.push(el);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Added blank panel ${el.code} to ${opt.name}`);
      return jsonResult({ added: el, optionId: opt.id });
    }
  );

  register(
    'add_dining_set',
    'Add a complete dining table (rectangular or round) with automatically arranged inward-facing dining chairs (and an optional dining bench along one long side) in a single atomic step.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      shape: z.enum(['rectangular', 'round']).default('rectangular'),
      x: DimValueSchema.describe('Top-left X coordinate of the dining table footprint'),
      y: DimValueSchema.describe('Top-left Y coordinate of the dining table footprint'),
      width: DimValueSchema.optional().describe('Table width (or diameter for round tables). Defaults to 60" (4 seats), 78" (6+ seats), or 48" (round)'),
      depth: DimValueSchema.optional().describe('Table depth (defaults to 36"/38" for rectangular or matches width for round)'),
      height: DimValueSchema.optional().describe('Table height (default 30")'),
      rotation: RotationSchema.default(0).describe('Table orientation (0 or 180 = horizontal; 90 or 270 = vertical)'),
      chairCount: z.number().int().min(0).max(8).default(4).describe('Number of dining chairs to arrange around the table (0–8)'),
      includeBench: z.boolean().default(false).describe('If true (rectangular tables only), places a dining bench along one long side and chairs on the remaining sides'),
      code: z.string().optional(),
      name: z.string().optional(),
      tableMaterial: MaterialSpecSchema.optional().describe('Optional 3D wood/finish override for the table (and bench)'),
      chairMaterial: MaterialSpecSchema.optional().describe('Optional 3D wood/finish override for the dining chairs'),
      notes: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;

      const built = buildDiningSetElements({
        shape: args.shape,
        x: resolveDim(args.x, u) ?? 0,
        y: resolveDim(args.y, u) ?? 0,
        width: resolveDim(args.width, u),
        depth: resolveDim(args.depth, u),
        height: resolveDim(args.height, u),
        rotation: args.rotation,
        chairCount: args.chairCount,
        includeBench: args.includeBench,
        code: args.code,
        name: args.name,
        tableMaterial: args.tableMaterial,
        chairMaterial: args.chairMaterial,
        notes: args.notes,
      });

      opt.elements.push(...built.elements);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(
        project,
        'mcp',
        `MCP: Added dining set (${built.table.name} + ${built.seating.length} seats) to ${opt.name}`
      );
      return jsonResult({
        optionId: opt.id,
        table: built.table,
        seating: built.seating,
        addedCount: built.elements.length,
      });
    }
  );

  register(
    'add_custom_appliance',
    'Add a custom 3D appliance (countertop or built-in) using either a procedural 3D preset (espresso_machine, stand_mixer, toaster_oven, builtin_coffee, steam_oven, ice_maker, generic_box) or an external/uploaded .glb, .gltf, or .obj 3D model URL.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      code: z.string().default('CAPP').describe('Short architectural tag code, e.g. "ESPR", "MIXR", "STEAM24"'),
      name: z.string().min(1).describe('Human-readable appliance name, e.g. "La Marzocco Linea Micra" or "Miele Combi Steam Oven"'),
      purpose: z.string().optional().describe('Optional floating 3D label text'),
      x: DimValueSchema,
      y: DimValueSchema,
      width: DimValueSchema.default(14),
      depth: DimValueSchema.default(16),
      height: DimValueSchema.default(15),
      elevation: DimValueSchema.default(36).describe('Bottom height AFF (36" for countertop appliances, 0" for floor-standing, or cutout height for built-ins)'),
      rotation: RotationSchema.default(0),
      wallId: z.string().optional(),
      preset: CustomAppliancePresetSchema.default('generic_box').describe('Procedural 3D silhouette when no modelUrl is given'),
      finish: CustomApplianceFinishSchema.default('stainless'),
      modelUrl: z.string().optional().describe('Optional URL or /api/assets/<file> path to a .glb, .gltf, or .obj 3D mesh'),
      modelRotationY: z.number().default(0).describe('Extra Y rotation (degrees) to align imported 3D mesh front to +Z'),
      modelFit: z.enum(['contain', 'stretch']).default('contain'),
      material: MaterialSpecSchema.optional(),
      unitCost: z.number().min(0).default(1200),
      notes: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;

      const el: KitchenElement = {
        id: makeId('el'),
        code: args.code,
        name: args.name,
        purpose: args.purpose,
        category: 'appliance',
        type: 'custom_appliance',
        x: resolveDim(args.x, u) ?? 0,
        y: resolveDim(args.y, u) ?? 0,
        width: resolveDim(args.width, u) ?? 14,
        depth: resolveDim(args.depth, u) ?? 16,
        height: resolveDim(args.height, u) ?? 15,
        elevation: resolveDim(args.elevation, u) ?? 36,
        rotation: args.rotation,
        wallId: args.wallId,
        doors: 0,
        drawers: 0,
        hingeSide: 'none',
        countertop: false,
        material: args.material,
        customModel: {
          ...(args.modelUrl ? { url: args.modelUrl } : {}),
          preset: args.preset,
          finish: args.finish,
          rotationY: args.modelRotationY,
          fit: args.modelFit,
        },
        unitCost: args.unitCost,
        notes: args.notes,
      };

      opt.elements.push(el);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Added custom 3D appliance "${el.name}" to ${opt.name}`);
      return jsonResult({ added: el, optionId: opt.id });
    }
  );

  register(
    'update_element',
    'Modify an existing kitchen element (move, resize, rotate, change elevation, front doors/drawers, island backFace panel/cabinets/wainscoting/open_shelving, notes/cost/overhang).',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      elementId: z.string().min(1),
      code: z.string().optional(),
      name: z.string().optional(),
      purpose: z
        .string()
        .optional()
        .describe('Functional cabinet purpose / storage zone label shown as a floating 3D label (pass "" to clear)'),
      x: DimValueSchema.optional(),
      y: DimValueSchema.optional(),
      width: DimValueSchema.optional(),
      depth: DimValueSchema.optional(),
      height: DimValueSchema.optional(),
      elevation: DimValueSchema.optional(),
      rotation: RotationSchema.optional(),
      wallId: z.string().optional(),
      doors: z.number().int().min(0).max(6).optional(),
      drawers: z.number().int().min(0).max(6).optional(),
      hingeSide: z.enum(['left', 'right', 'both', 'none']).optional(),
      doorStyle: DoorStyleSchema.optional().describe(
        'Cabinet door front style: solid, shaker, glass, reeded_glass, mullion_glass, or open'
      ),
      doorMechanism: DoorMechanismSchema.optional().describe(
        'Door opening mechanism: hinged (standard swing) or pocket (retractable pocket doors)'
      ),
      doorsOpen: z
        .boolean()
        .optional()
        .describe('Toggle whether this cabinet is visualized open (true) or closed (false)'),
      interiorConfig: CabinetInteriorSchema.optional().describe(
        'Update pocket-door / open-cabinet interior layout ({ counterHeight, shelves, rolloutDrawers, rolloutColumns, upperBridgeHeight })'
      ),
      panelReady: z
        .boolean()
        .optional()
        .describe('True for panel-ready fridge/dishwasher fronts matching surrounding cabinetry'),
      interiorLight: z
        .boolean()
        .optional()
        .describe('Enable warm interior cabinet accent lighting (great for glass/reeded-glass doors)'),
      waterfallSides: z
        .array(WaterfallSideSchema)
        .optional()
        .describe('Stone waterfall legs on countertop slabs or islands (left, right, front, back)'),
      material: MaterialSpecSchema.optional().describe(
        'Optional per-element 3D material override ({ color, secondaryColor, pattern, roughness, metalness, tileScale })'
      ),
      customModel: CustomModelSpecSchema.nullable().optional().describe(
        'Attach or update a custom 3D model (.glb/.gltf/.obj) or procedural appliance preset (pass null to clear)'
      ),
      drawerHeights: z
        .array(DimValueSchema)
        .max(6)
        .optional()
        .describe('Explicit unequal drawer front heights from top to bottom (e.g. [8, 18] or ["6\\"", "12\\"", "12\\""])'),
      doorWidths: z
        .array(DimValueSchema)
        .max(6)
        .optional()
        .describe('Explicit unequal door front widths from left to right (e.g. [12, 24])'),
      countertop: z.boolean().optional(),
      overhang: z
        .object({
          front: z.number().min(0).optional(),
          back: z.number().min(0).optional(),
          left: z.number().min(0).optional(),
          right: z.number().min(0).optional(),
        })
        .optional(),
      backFace: BackFaceSchema.partial().optional().describe(
        'Independent back/seating-side elevation config (e.g. { style: "plain_panel" }, { style: "wainscoting", panels: 3 }, { style: "cabinets", doors: 4, drawers: 0 }, { style: "open_shelving", panels: 3 })'
      ),
      unitCost: z.number().min(0).optional(),
      notes: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const el = opt.elements.find((e) => e.id === args.elementId);
      if (!el) return errorResult(`Element "${args.elementId}" not found in option "${opt.name}".`);
      const u = project.meta.units;

      if (args.code !== undefined) el.code = args.code;
      if (args.name !== undefined) el.name = args.name;
      if (args.purpose !== undefined) el.purpose = args.purpose.trim() || undefined;
      if (args.x !== undefined) el.x = resolveDim(args.x, u) ?? el.x;
      if (args.y !== undefined) el.y = resolveDim(args.y, u) ?? el.y;
      if (args.width !== undefined) el.width = resolveDim(args.width, u) ?? el.width;
      if (args.depth !== undefined) el.depth = resolveDim(args.depth, u) ?? el.depth;
      if (args.height !== undefined) el.height = resolveDim(args.height, u) ?? el.height;
      if (args.elevation !== undefined) el.elevation = resolveDim(args.elevation, u) ?? el.elevation;
      if (args.rotation !== undefined) el.rotation = args.rotation;
      if (args.wallId !== undefined) el.wallId = args.wallId;
      if (args.doors !== undefined) el.doors = args.doors;
      if (args.drawers !== undefined) el.drawers = args.drawers;
      if (args.hingeSide !== undefined) el.hingeSide = args.hingeSide;
      if (args.doorStyle !== undefined) el.doorStyle = args.doorStyle;
      if (args.doorMechanism !== undefined) el.doorMechanism = args.doorMechanism;
      if (args.doorsOpen !== undefined) el.doorsOpen = args.doorsOpen;
      if (args.interiorConfig !== undefined) {
        el.interiorConfig = { ...(el.interiorConfig ?? {}), ...args.interiorConfig };
      }
      if (args.panelReady !== undefined) el.panelReady = args.panelReady;
      if (args.interiorLight !== undefined) el.interiorLight = args.interiorLight;
      if (args.waterfallSides !== undefined) el.waterfallSides = args.waterfallSides;
      if (args.material !== undefined) el.material = { ...(el.material ?? {}), ...args.material };
      if (args.customModel !== undefined) {
        el.customModel = args.customModel === null ? undefined : args.customModel;
      }
      if (args.drawerHeights !== undefined) {
        el.drawerHeights = resolveDimArray(args.drawerHeights, u);
        if (args.drawers === undefined && el.doors === 0 && el.drawerHeights?.length) {
          el.drawers = el.drawerHeights.length;
        }
      }
      if (args.doorWidths !== undefined) {
        el.doorWidths = resolveDimArray(args.doorWidths, u);
        if (args.doors === undefined && el.doorWidths?.length) {
          el.doors = el.doorWidths.length;
        }
      }
      if (args.countertop !== undefined) el.countertop = args.countertop;
      if (args.overhang !== undefined) {
        el.overhang = {
          front: args.overhang.front ?? el.overhang?.front ?? 1.5,
          back: args.overhang.back ?? el.overhang?.back ?? 0,
          left: args.overhang.left ?? el.overhang?.left ?? 0,
          right: args.overhang.right ?? el.overhang?.right ?? 0,
        };
      }
      if (args.backFace !== undefined) {
        const nextStyle = args.backFace.style ?? el.backFace?.style ?? 'plain_panel';
        el.backFace = {
          style: nextStyle,
          doors:
            args.backFace.doors ??
            (nextStyle === 'cabinets' ? (el.backFace?.doors ?? 0) : 0),
          drawers:
            args.backFace.drawers ??
            (nextStyle === 'cabinets' ? (el.backFace?.drawers ?? 0) : 0),
          hingeSide:
            args.backFace.hingeSide ??
            (nextStyle === 'cabinets' ? (el.backFace?.hingeSide ?? 'both') : 'none'),
          doorStyle: args.backFace.doorStyle ?? el.backFace?.doorStyle,
          drawerHeights: args.backFace.drawerHeights ?? el.backFace?.drawerHeights,
          doorWidths: args.backFace.doorWidths ?? el.backFace?.doorWidths,
          panels: args.backFace.panels ?? el.backFace?.panels,
          notes: args.backFace.notes ?? el.backFace?.notes,
        };
      }
      if (args.unitCost !== undefined) el.unitCost = args.unitCost;
      if (args.notes !== undefined) el.notes = args.notes;

      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Updated ${el.code} in ${opt.name}`);
      return jsonResult({ updated: el });
    }
  );

  register(
    'delete_element',
    'Remove a cabinet, appliance, fixture, or stool from a design option.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      elementId: z.string().min(1),
    },
    ({ projectId, optionId, elementId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      const idx = opt.elements.findIndex((e) => e.id === elementId);
      if (idx === -1) return errorResult(`Element "${elementId}" not found.`);
      const [removed] = opt.elements.splice(idx, 1);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Removed ${removed.code} from ${opt.name}`);
      return jsonResult({ deleted: true, elementId, code: removed.code });
    }
  );

  register(
    'batch_modify_elements',
    'Atomically add, update, and/or delete multiple elements in a single transaction.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      deleteIds: z.array(z.string()).optional(),
      updates: z
        .array(
          z.object({
            elementId: z.string(),
            x: DimValueSchema.optional(),
            y: DimValueSchema.optional(),
            width: DimValueSchema.optional(),
            depth: DimValueSchema.optional(),
            height: DimValueSchema.optional(),
            elevation: DimValueSchema.optional(),
            rotation: RotationSchema.optional(),
            wallId: z.string().optional(),
            doorStyle: DoorStyleSchema.optional(),
            panelReady: z.boolean().optional(),
            interiorLight: z.boolean().optional(),
            material: MaterialSpecSchema.optional(),
            purpose: z.string().optional(),
            notes: z.string().optional(),
          })
        )
        .optional(),
      additions: z
        .array(
          z.object({
            catalogKey: z.string(),
            x: DimValueSchema,
            y: DimValueSchema,
            rotation: RotationSchema.default(0),
            wallId: z.string().optional(),
            width: DimValueSchema.optional(),
            purpose: z.string().optional(),
            notes: z.string().optional(),
          })
        )
        .optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;

      let deletedCount = 0;
      if (args.deleteIds?.length) {
        const delSet = new Set(args.deleteIds);
        const before = opt.elements.length;
        opt.elements = opt.elements.filter((e) => !delSet.has(e.id));
        deletedCount = before - opt.elements.length;
      }

      let updatedCount = 0;
      for (const upd of args.updates ?? []) {
        const el = opt.elements.find((e) => e.id === upd.elementId);
        if (!el) continue;
        if (upd.x !== undefined) el.x = resolveDim(upd.x, u) ?? el.x;
        if (upd.y !== undefined) el.y = resolveDim(upd.y, u) ?? el.y;
        if (upd.width !== undefined) el.width = resolveDim(upd.width, u) ?? el.width;
        if (upd.depth !== undefined) el.depth = resolveDim(upd.depth, u) ?? el.depth;
        if (upd.height !== undefined) el.height = resolveDim(upd.height, u) ?? el.height;
        if (upd.elevation !== undefined) el.elevation = resolveDim(upd.elevation, u) ?? el.elevation;
        if (upd.rotation !== undefined) el.rotation = upd.rotation;
        if (upd.wallId !== undefined) el.wallId = upd.wallId;
        if (upd.doorStyle !== undefined) el.doorStyle = upd.doorStyle;
        if (upd.panelReady !== undefined) el.panelReady = upd.panelReady;
        if (upd.interiorLight !== undefined) el.interiorLight = upd.interiorLight;
        if (upd.material !== undefined) el.material = { ...(el.material ?? {}), ...upd.material };
        if (upd.purpose !== undefined) el.purpose = upd.purpose.trim() || undefined;
        if (upd.notes !== undefined) el.notes = upd.notes;
        updatedCount++;
      }

      const addedIds: string[] = [];
      for (const add of args.additions ?? []) {
        const cat = findCatalogItem(add.catalogKey);
        if (!cat) return errorResult(`Unknown catalogKey "${add.catalogKey}" in batch additions.`);
        const el: KitchenElement = {
          id: makeId('el'),
          code: cat.code,
          name: cat.name,
          category: cat.category,
          type: cat.type,
          x: resolveDim(add.x, u) ?? 0,
          y: resolveDim(add.y, u) ?? 0,
          width: resolveDim(add.width, u) ?? cat.width,
          depth: cat.depth,
          height: cat.height,
          elevation: cat.elevation,
          rotation: add.rotation,
          wallId: add.wallId,
          doors: cat.doors,
          drawers: cat.drawers,
          hingeSide: cat.hingeSide,
          countertop: cat.countertop,
          overhang: cat.overhang,
          unitCost: cat.defaultCost,
          purpose: add.purpose?.trim() || undefined,
          notes: add.notes,
        };
        opt.elements.push(el);
        addedIds.push(el.id);
      }

      opt.updatedAt = new Date().toISOString();
      store.saveProject(
        project,
        'mcp',
        `MCP: Batch edited ${opt.name} (+${addedIds.length} / ~${updatedCount} / -${deletedCount})`
      );
      return jsonResult({ addedIds, updatedCount, deletedCount });
    }
  );

  // ==================== WALLS & OPENINGS ====================

  register(
    'add_or_update_wall',
    'Add an interior partition wall to the room shell or toggle an option-specific wall override (demolish/add).',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional().describe('If provided with action="demolish", demolishes wall only in this option'),
      action: z.enum(['upsert_shell', 'demolish_in_option', 'restore_in_option']).default('upsert_shell'),
      wallId: z.string().optional(),
      label: z.string().optional(),
      x1: DimValueSchema.optional(),
      y1: DimValueSchema.optional(),
      x2: DimValueSchema.optional(),
      y2: DimValueSchema.optional(),
      thickness: DimValueSchema.optional(),
      structural: z.boolean().default(false),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const u = project.meta.units;

      if (args.action === 'demolish_in_option') {
        const opt = getOptionOrThrow(project, args.optionId);
        if (!args.wallId) return errorResult('wallId is required for demolish_in_option.');
        opt.wallOverrides = opt.wallOverrides.filter((o) => o.wallId !== args.wallId);
        opt.wallOverrides.push({ wallId: args.wallId, action: 'demolish' });
        store.saveProject(project, 'mcp', `MCP: Demolished wall ${args.wallId} in ${opt.name}`);
        return jsonResult({ demolished: args.wallId, optionId: opt.id });
      }

      if (args.action === 'restore_in_option') {
        const opt = getOptionOrThrow(project, args.optionId);
        if (!args.wallId) return errorResult('wallId is required for restore_in_option.');
        opt.wallOverrides = opt.wallOverrides.filter((o) => o.wallId !== args.wallId);
        store.saveProject(project, 'mcp', `MCP: Restored wall ${args.wallId} in ${opt.name}`);
        return jsonResult({ restored: args.wallId, optionId: opt.id });
      }

      const wallId = args.wallId ?? makeId('wall');
      const existing = project.room.walls.find((w) => w.id === wallId);
      const wall: Wall = {
        id: wallId,
        label: args.label ?? existing?.label ?? 'Interior Wall',
        side: existing?.side ?? 'interior',
        x1: resolveDim(args.x1, u) ?? existing?.x1 ?? 0,
        y1: resolveDim(args.y1, u) ?? existing?.y1 ?? 0,
        x2: resolveDim(args.x2, u) ?? existing?.x2 ?? 72,
        y2: resolveDim(args.y2, u) ?? existing?.y2 ?? 0,
        thickness: resolveDim(args.thickness, u) ?? existing?.thickness ?? 4.5,
        height: existing?.height ?? project.room.ceilingHeight,
        structural: args.structural,
        exterior: existing?.exterior ?? false,
      };
      if (existing) {
        Object.assign(existing, wall);
      } else {
        project.room.walls.push(wall);
      }
      store.saveProject(project, 'mcp', `MCP: Updated wall "${wall.label}"`);
      return jsonResult({ wall });
    }
  );

  register(
    'add_opening',
    'Add a door, window, or cased opening to a wall in the room shell.',
    {
      projectId: z.string().optional(),
      wallId: z.string().min(1),
      type: OpeningTypeSchema,
      label: z.string().default(''),
      offset: DimValueSchema.describe('Distance from wall start to opening start'),
      width: DimValueSchema,
      height: DimValueSchema.default(44),
      sillHeight: DimValueSchema.default(42),
      swingDirection: SwingDirectionSchema.default('none'),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const u = project.meta.units;
      const opening: Opening = {
        id: makeId('open'),
        wallId: args.wallId,
        type: args.type,
        label: args.label || args.type,
        offset: resolveDim(args.offset, u) ?? 24,
        width: resolveDim(args.width, u) ?? 36,
        height: resolveDim(args.height, u) ?? (args.type === 'window' ? 44 : 80),
        sillHeight: resolveDim(args.sillHeight, u) ?? (args.type === 'window' ? 42 : 0),
        swingDirection: args.swingDirection,
      };
      project.room.openings.push(opening);
      store.saveProject(project, 'mcp', `MCP: Added ${opening.type} on ${args.wallId}`);
      return jsonResult({ opening });
    }
  );

  register(
    'delete_opening',
    'Delete a door, window, or cased opening from the room shell.',
    {
      projectId: z.string().optional(),
      openingId: z.string().min(1),
    },
    ({ projectId, openingId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const before = project.room.openings.length;
      project.room.openings = project.room.openings.filter((o) => o.id !== openingId);
      if (project.room.openings.length === before) {
        return errorResult(`Opening "${openingId}" not found.`);
      }
      store.saveProject(project, 'mcp', 'MCP: Removed wall opening');
      return jsonResult({ deleted: true, openingId });
    }
  );

  // ==================== MEP TOOLS ====================

  register(
    'add_mep_item',
    'Add an electrical outlet, switch, lighting fixture (recessed/pendant/under-cabinet), plumbing stub, gas line, or exhaust duct.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      type: MepTypeSchema,
      category: MepCategorySchema.optional(),
      label: z.string().optional(),
      x: DimValueSchema,
      y: DimValueSchema,
      elevation: DimValueSchema.optional(),
      wallId: z.string().optional(),
      circuit: z.string().optional(),
      voltage: z.number().optional(),
      amperage: z.number().optional(),
      notes: z.string().optional(),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;
      const mc = findMepCatalogItem(args.type);

      const item: MepItem = {
        id: makeId('mep'),
        category: args.category ?? mc?.category ?? 'electrical',
        type: args.type,
        label: args.label ?? mc?.label ?? args.type,
        x: resolveDim(args.x, u) ?? 0,
        y: resolveDim(args.y, u) ?? 0,
        elevation: resolveDim(args.elevation, u) ?? mc?.defaultElevation ?? 44,
        wallId: args.wallId,
        circuit: args.circuit,
        voltage: args.voltage ?? mc?.voltage,
        amperage: args.amperage ?? mc?.amperage,
        notes: args.notes,
      };
      opt.mep.push(item);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Added ${item.label} (${item.category})`);
      return jsonResult({ added: item });
    }
  );

  register(
    'delete_mep_item',
    'Remove an MEP / lighting item from an option.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      mepId: z.string().min(1),
    },
    ({ projectId, optionId, mepId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      const before = opt.mep.length;
      opt.mep = opt.mep.filter((m) => m.id !== mepId);
      if (opt.mep.length === before) return errorResult(`MEP item "${mepId}" not found.`);
      store.saveProject(project, 'mcp', 'MCP: Removed MEP item');
      return jsonResult({ deleted: true, mepId });
    }
  );

  register(
    'auto_generate_mep',
    'Automatically regenerate NEC/NKBA-compliant GFCI outlets, dedicated appliance circuits, lighting (recessed cans, island pendants, under-cabinet strips), plumbing, gas, and hood ducting based on placed cabinets and appliances.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
    },
    ({ projectId, optionId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      opt.mep = autoGenerateMep(project.room, opt);
      opt.updatedAt = new Date().toISOString();
      store.saveProject(project, 'mcp', `MCP: Auto-generated ${opt.mep.length} MEP points for ${opt.name}`);
      return jsonResult({ optionId: opt.id, count: opt.mep.length, mep: opt.mep });
    }
  );

  // ==================== ANALYSIS, SCHEDULES & ELEVATIONS ====================

  register(
    'analyze_option',
    'Run full NKBA kitchen guidelines analysis (work triangle, aisle widths, landing zones, dishwasher proximity, interference), NEC GFCI check, storage/counter metrics, and rough cost estimate.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
    },
    ({ projectId, optionId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      return jsonResult(analyzeOption(project, opt));
    }
  );

  register(
    'get_schedules',
    'Generate formatted Cabinet, Appliance, Opening, and MEP schedules in the project\'s active unit system.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
    },
    ({ projectId, optionId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      return jsonResult({
        optionId: opt.id,
        optionName: opt.name,
        units: project.meta.units,
        schedules: generateSchedules(project, opt),
      });
    }
  );

  register(
    'get_elevation_data',
    'List all available elevation targets (walls & island faces) and return projected 2D elevation coordinates for a specified targetId.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      targetId: z.string().optional().describe('Wall ID (e.g. "wall-north") or island target ID'),
    },
    ({ projectId, optionId, targetId }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      const targets = listElevationTargets(project.room, opt);
      const elevation = projectWallElevation(project.room, opt, targetId ?? targets[0]?.id ?? 'wall-north');
      return jsonResult({ targets, elevation });
    }
  );

  // ==================== REVIEW PINS & REDLINES ====================

  register(
    'list_annotations',
    'List review pins and redline comments on plans & elevations (filterable by option and status).',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      status: z.enum(['all', 'open', 'resolved']).default('all'),
    },
    ({ projectId, optionId, status }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const targetOptions = optionId
        ? [getOptionOrThrow(project, optionId)]
        : project.options;
      const results = targetOptions.flatMap((opt) =>
        opt.annotations
          .filter((a) => status === 'all' || a.status === status)
          .map((a) => ({ optionId: opt.id, optionName: opt.name, ...a }))
      );
      return jsonResult({ count: results.length, annotations: results });
    }
  );

  register(
    'add_annotation',
    'Drop a numbered review pin / redline comment onto a Floor Plan or Wall Elevation.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      view: z.enum(['plan', 'elevation']).default('plan'),
      wallId: z.string().optional(),
      x: DimValueSchema,
      y: DimValueSchema,
      category: AnnotationCategorySchema.default('design'),
      title: z.string().min(1),
      body: z.string().default(''),
      author: z.enum(['user', 'agent']).default('agent'),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const u = project.meta.units;
      const nextNum =
        opt.annotations.reduce((max, a) => Math.max(max, a.number), 0) + 1;
      const pin: ReviewAnnotation = {
        id: makeId('pin'),
        number: nextNum,
        view: args.view,
        wallId: args.wallId,
        x: resolveDim(args.x, u) ?? 60,
        y: resolveDim(args.y, u) ?? 60,
        category: args.category,
        status: 'open',
        author: args.author,
        title: args.title,
        body: args.body,
        createdAt: new Date().toISOString(),
        replies: [],
      };
      opt.annotations.push(pin);
      store.saveProject(project, 'mcp', `MCP: Added review pin #${pin.number}`);
      return jsonResult({ annotation: pin });
    }
  );

  register(
    'reply_annotation',
    'Post a reply to an existing review pin thread.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      annotationId: z.string().min(1),
      body: z.string().min(1),
      author: z.enum(['user', 'agent']).default('agent'),
      resolve: z.boolean().default(false).describe('Optionally mark the pin resolved at the same time'),
    },
    (args) => {
      const project = args.projectId ? store.getProject(args.projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${args.projectId}" not found.`);
      const opt = getOptionOrThrow(project, args.optionId);
      const pin = opt.annotations.find((a) => a.id === args.annotationId);
      if (!pin) return errorResult(`Annotation "${args.annotationId}" not found.`);
      pin.replies.push({
        id: makeId('rep'),
        author: args.author,
        body: args.body,
        createdAt: new Date().toISOString(),
      });
      if (args.resolve) pin.status = 'resolved';
      store.saveProject(project, 'mcp', `MCP: Replied to review pin #${pin.number}`);
      return jsonResult({ annotation: pin });
    }
  );

  register(
    'resolve_annotation',
    'Resolve or reopen a review pin.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      annotationId: z.string().min(1),
      status: z.enum(['resolved', 'open']).default('resolved'),
    },
    ({ projectId, optionId, annotationId, status }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      const pin = opt.annotations.find((a) => a.id === annotationId);
      if (!pin) return errorResult(`Annotation "${annotationId}" not found.`);
      pin.status = status;
      store.saveProject(project, 'mcp', `MCP: Marked pin #${pin.number} ${status}`);
      return jsonResult({ annotation: pin });
    }
  );

  // ==================== EXPORT & LIVE UI CONTROL ====================

  register(
    'export_sheet_svg',
    'Generate a scaled architectural drawing sheet as SVG (A1.01 plan, A2.01 elevations, A3.01 mep, or A4.01 comparison) and save it to the local exports/ directory.',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      compareOptionId: z.string().optional().describe('Required when sheet="comparison"'),
      sheet: z.enum(['plan', 'elevations', 'mep', 'comparison']).default('plan'),
      filename: z.string().optional(),
    },
    ({ projectId, optionId, compareOptionId, sheet, filename }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const opt = getOptionOrThrow(project, optionId);
      let svg: string;
      if (sheet === 'plan') {
        svg = renderFloorPlanSheetSvg(project, opt);
      } else if (sheet === 'elevations') {
        svg = renderElevationsSheetSvg(project, opt);
      } else if (sheet === 'mep') {
        svg = renderMepSheetSvg(project, opt);
      } else {
        const optB =
          (compareOptionId ? getOptionOrThrow(project, compareOptionId) : project.options.find((o) => o.id !== opt.id)) ??
          opt;
        svg = renderComparisonSheetSvg(project, opt, optB);
      }

      fs.mkdirSync(exportDir, { recursive: true });
      const safeName = (filename ?? `${project.id}-${opt.id}-${sheet}.svg`).replace(/[^a-zA-Z0-9._-]/g, '-');
      const outPath = path.join(exportDir, safeName.endsWith('.svg') ? safeName : `${safeName}.svg`);
      fs.writeFileSync(outPath, svg, 'utf-8');
      return jsonResult({ exported: true, path: outPath, bytes: Buffer.byteLength(svg, 'utf-8'), sheet });
    }
  );

  register(
    'export_share_html',
    'Export a self-contained single-file interactive HTML viewer (Floor Plan, Interior Elevations & 3D Walkthrough) to the local exports/ directory, ready to host on GitHub Pages (as index.html) or open offline.',
    {
      projectId: z.string().optional(),
      optionIds: z.array(z.string()).optional().describe('Optional subset of option IDs to include'),
      defaultView: z.enum(['plan', 'elevations', '3d']).default('3d'),
      includeAnnotations: z.boolean().default(false),
      filename: z.string().optional(),
    },
    ({ projectId, optionIds, defaultView, includeAnnotations, filename }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const html = buildStandaloneShareHtml(project, {
        optionIds,
        defaultView,
        includeAnnotations,
      });
      fs.mkdirSync(exportDir, { recursive: true });
      const safeName = (filename ?? `${project.id}-share.html`).replace(/[^a-zA-Z0-9._-]/g, '-');
      const outPath = path.join(exportDir, safeName.endsWith('.html') ? safeName : `${safeName}.html`);
      fs.writeFileSync(outPath, html, 'utf-8');
      return jsonResult({
        exported: true,
        path: outPath,
        bytes: Buffer.byteLength(html, 'utf-8'),
        defaultView,
      });
    }
  );

  register(
    'publish_share_gist',
    'Publish a project snapshot to a GitHub Gist via the local "gh" CLI and return a clean shareable viewer link (?gist=<id>) for Floor Plan, Elevations, and 3D Walkthrough.',
    {
      projectId: z.string().optional(),
      optionIds: z.array(z.string()).optional(),
      defaultView: z.enum(['plan', 'elevations', '3d']).default('3d'),
      includeAnnotations: z.boolean().default(false),
      isPublic: z.boolean().default(false),
      viewerBaseUrl: z.string().optional().describe('Hosted GitHub Pages viewer URL, e.g. https://<user>.github.io/builder-graid/'),
    },
    async ({ projectId, optionIds, defaultView, includeAnnotations, isPublic, viewerBaseUrl }) => {
      const project = projectId ? store.getProject(projectId) : store.getDefaultProject();
      if (!project) return errorResult(`Project "${projectId}" not found.`);
      const result = await publishProjectToGist(project, {
        optionIds,
        defaultView,
        includeAnnotations,
        isPublic,
        viewerBaseUrl,
      });
      return jsonResult(result);
    }
  );

  register(
    'set_ui_view',
    'Control the live Builder Graid browser window (switch workspace, active option, comparison option, wall elevation, or toggle MEP/NKBA layers).',
    {
      projectId: z.string().optional(),
      optionId: z.string().optional(),
      compareOptionId: z.string().optional(),
      workspace: z.enum(['plan', 'elevations', '3d', 'compare', 'schedules', 'export']).optional(),
      wallId: z.string().optional(),
      compareMode: z.enum(['side-by-side', 'overlay']).optional(),
      layers: z
        .object({
          baseCabinets: z.boolean().optional(),
          upperCabinets: z.boolean().optional(),
          countertops: z.boolean().optional(),
          dimensions: z.boolean().optional(),
          electrical: z.boolean().optional(),
          lighting: z.boolean().optional(),
          plumbing: z.boolean().optional(),
          gasVent: z.boolean().optional(),
          nkbaOverlays: z.boolean().optional(),
          annotations: z.boolean().optional(),
        })
        .optional(),
      toast: z.string().optional(),
    },
    (args) => {
      const ev: UiFocusEvent = {
        type: 'ui_focus',
        ...args,
      };
      store.emitUiFocus(ev);
      return jsonResult({ broadcasted: true, event: ev });
    }
  );

  // ==================== MCP RESOURCES ====================

  server.resource(
    'projects-list',
    'buildergraid://projects',
    { description: 'List of all Builder Graid kitchen projects', mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(store.listProjects(), null, 2),
        },
      ],
    })
  );

  server.resource(
    'catalog',
    'buildergraid://catalog',
    { description: 'Standard kitchen cabinet, appliance, and MEP catalog', mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify({ elements: ELEMENT_CATALOG, mep: MEP_CATALOG }, null, 2),
        },
      ],
    })
  );

  server.resource(
    'project-detail',
    new ResourceTemplate('buildergraid://project/{projectId}', { list: undefined }),
    { description: 'Complete JSON state of a Builder Graid project', mimeType: 'application/json' },
    async (uri, { projectId }) => {
      const id = String(projectId);
      const project = store.getProject(id);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(project ?? { error: 'Not found' }, null, 2),
          },
        ],
      };
    }
  );

  const registry: ToolHandlerRegistry = {
    async callTool(name, args) {
      const handler = handlers.get(name);
      if (!handler) return errorResult(`Unknown tool "${name}"`);
      return handler(args);
    },
  };

  return { server, registry };
}
