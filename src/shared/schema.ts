import { z } from 'zod';

export const UnitSystemSchema = z.enum(['imperial', 'metric']);
export type UnitSystem = z.infer<typeof UnitSystemSchema>;

export const SpaceTypeSchema = z.enum(['kitchen', 'closet', 'exterior']);
export type SpaceType = z.infer<typeof SpaceTypeSchema>;

export const RotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);
export type Rotation = z.infer<typeof RotationSchema>;

export const WallSideSchema = z.enum(['north', 'east', 'south', 'west', 'interior']);
export type WallSide = z.infer<typeof WallSideSchema>;

export const WallSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  side: WallSideSchema,
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  thickness: z.number().positive().default(4.5),
  height: z.number().positive().default(96),
  structural: z.boolean().default(true),
  exterior: z.boolean().default(false),
});
export type Wall = z.infer<typeof WallSchema>;

export const OpeningTypeSchema = z.enum(['door', 'window', 'cased_opening']);
export type OpeningType = z.infer<typeof OpeningTypeSchema>;

export const SwingDirectionSchema = z.enum([
  'in-left',
  'in-right',
  'out-left',
  'out-right',
  'none',
]);
export type SwingDirection = z.infer<typeof SwingDirectionSchema>;

export const OpeningSchema = z.object({
  id: z.string().min(1),
  wallId: z.string().min(1),
  type: OpeningTypeSchema,
  label: z.string().default(''),
  offset: z.number().min(0), // Distance along wall from (x1,y1) to start of opening
  width: z.number().positive(),
  height: z.number().positive(),
  sillHeight: z.number().min(0).default(0), // 0 for doors, e.g. 42 for kitchen window
  swingDirection: SwingDirectionSchema.default('none'),
});
export type Opening = z.infer<typeof OpeningSchema>;

export const ElementCategorySchema = z.enum([
  'base_cabinet',
  'upper_cabinet',
  'tall_cabinet',
  'corner_cabinet',
  'island',
  'countertop',
  'shelf',
  'furniture',
  'appliance',
  'fixture',
  'seating',
  'closet',
  'hardscape',
  'structure',
  'landscape',
  'outdoor',
]);
export type ElementCategory = z.infer<typeof ElementCategorySchema>;

export const ElementTypeSchema = z.enum([
  'base',
  'drawer_base',
  'sink_base',
  'lazy_susan',
  'blind_corner',
  'upper',
  'upper_microwave',
  'pantry',
  'oven_tall',
  'fridge_enclosure',
  'island_base',
  'peninsula_base',
  'countertop_slab',
  'floating_shelf',
  'filler_panel',
  'end_panel',
  'refrigerator',
  'range',
  'cooktop',
  'wall_oven',
  'dishwasher',
  'range_hood',
  'microwave_drawer',
  'wine_cooler',
  'sink',
  'bar_stool',
  'dining_table',
  'round_table',
  'dining_chair',
  'dining_bench',
  'custom_appliance',
  // Closet & Dressing Room elements
  'closet_single_hang',
  'closet_double_hang',
  'closet_shelves',
  'closet_shoe_tower',
  'closet_drawer_tower',
  'closet_hamper',
  'closet_island',
  'closet_bench',
  'vanity_desk',
  'full_mirror',
  // Exterior Landscaping, Hardscape, Structures & Outdoor Living
  'patio_paver',
  'wood_deck',
  'walkway_path',
  'gravel_court',
  'swimming_pool',
  'hot_tub',
  'pergola',
  'privacy_fence',
  'retaining_wall',
  'outdoor_kitchen',
  'fire_pit',
  'outdoor_sofa',
  'lounge_chair',
  'raised_bed',
  'planter_box',
  'tree_canopy',
  'privacy_hedge',
  'ornamental_shrub',
]);
export type ElementType = z.infer<typeof ElementTypeSchema>;

export const SurfacePatternSchema = z.enum([
  'solid',
  'wood_oak',
  'wood_walnut',
  'wood_maple',
  'wood_ash',
  'stone_quartzite',
  'stone_marble',
  'stone_soapstone',
  'stone_concrete',
  'tile_zellige',
  'tile_subway',
  'tile_herringbone',
  'tile_square',
  'tile_slab',
  'floor_oak_plank',
  'floor_walnut_plank',
  'floor_herringbone',
  'floor_terrazzo',
  'floor_slate',
  'floor_lawn',
  'floor_pavers',
  'floor_gravel',
  'floor_deck',
  'water_pool',
  'exterior_stucco',
  'exterior_cedar',
  'metal_stainless',
  'metal_brass',
  'metal_black',
  'metal_nickel',
]);
export type SurfacePattern = z.infer<typeof SurfacePatternSchema>;

export const MaterialSpecSchema = z.object({
  color: z.string().optional(),
  secondaryColor: z.string().optional(),
  pattern: SurfacePatternSchema.optional(),
  roughness: z.number().min(0).max(1).optional(),
  metalness: z.number().min(0).max(1).optional(),
  tileScale: z.number().min(0.25).max(4).optional(),
});
export type MaterialSpec = z.infer<typeof MaterialSpecSchema>;

export const OptionMaterialsSchema = z.object({
  baseCabinets: MaterialSpecSchema.optional(),
  upperCabinets: MaterialSpecSchema.optional(),
  tallCabinets: MaterialSpecSchema.optional(),
  island: MaterialSpecSchema.optional(),
  shelves: MaterialSpecSchema.optional(),
  toeKicks: MaterialSpecSchema.optional(),
  countertops: MaterialSpecSchema.optional(),
  islandCountertop: MaterialSpecSchema.optional(),
  backsplash: MaterialSpecSchema.optional(),
  floor: MaterialSpecSchema.optional(),
  walls: MaterialSpecSchema.optional(),
  hardware: MaterialSpecSchema.optional(),
});
export type OptionMaterials = z.infer<typeof OptionMaterialsSchema>;

export const DoorStyleSchema = z.enum([
  'solid',
  'shaker',
  'glass',
  'reeded_glass',
  'mullion_glass',
  'open',
]);
export type DoorStyle = z.infer<typeof DoorStyleSchema>;

export const DoorMechanismSchema = z.enum(['hinged', 'pocket']);
export type DoorMechanism = z.infer<typeof DoorMechanismSchema>;

export const CabinetInteriorSchema = z.object({
  /** Optional interior counter / appliance shelf elevation from cabinet bottom (in inches, e.g. 34" for coffee bar / microwave) */
  counterHeight: z.number().min(0).max(84).optional(),
  /** Number of upper adjustable shelves inside the cabinet bay */
  shelves: z.number().int().min(0).max(8).optional(),
  /** Number of interior wooden roll-out drawers / trays below the counter shelf */
  rolloutDrawers: z.number().int().min(0).max(6).optional(),
  /** Columns of interior roll-out drawers (1 = full width, 2 = side-by-side dual stacks) */
  rolloutColumns: z.number().int().min(1).max(2).optional(),
  /** Optional height (in inches) of a closed upper bridge cabinet section above pocket doors */
  upperBridgeHeight: z.number().min(0).max(48).optional(),
});
export type CabinetInterior = z.infer<typeof CabinetInteriorSchema>;

export const WaterfallSideSchema = z.enum(['left', 'right', 'front', 'back']);
export type WaterfallSide = z.infer<typeof WaterfallSideSchema>;

export const OverhangSchema = z.object({
  front: z.number().min(0).default(1.5),
  back: z.number().min(0).default(0),
  left: z.number().min(0).default(0),
  right: z.number().min(0).default(0),
});
export type Overhang = z.infer<typeof OverhangSchema>;

export const BackFaceStyleSchema = z.enum([
  'plain_panel',
  'wainscoting',
  'cabinets',
  'open_shelving',
]);
export type BackFaceStyle = z.infer<typeof BackFaceStyleSchema>;

export const BackFaceSchema = z.object({
  style: BackFaceStyleSchema.default('plain_panel'),
  doors: z.number().int().min(0).max(6).default(0),
  drawers: z.number().int().min(0).max(6).default(0),
  hingeSide: z.enum(['left', 'right', 'both', 'none']).default('none'),
  doorStyle: DoorStyleSchema.optional(),
  /** Optional explicit drawer front heights from top to bottom (canonical inches or proportional weights) */
  drawerHeights: z.array(z.number().positive()).max(6).optional(),
  /** Optional explicit door front widths from left to right (canonical inches or proportional weights) */
  doorWidths: z.array(z.number().positive()).max(6).optional(),
  panels: z.number().int().min(1).max(6).optional(),
  notes: z.string().optional(),
});
export type BackFace = z.infer<typeof BackFaceSchema>;

export const CustomAppliancePresetSchema = z.enum([
  'generic_box',
  'espresso_machine',
  'toaster_oven',
  'stand_mixer',
  'builtin_coffee',
  'steam_oven',
  'ice_maker',
]);
export type CustomAppliancePreset = z.infer<typeof CustomAppliancePresetSchema>;

export const CustomApplianceFinishSchema = z.enum([
  'stainless',
  'matte_black',
  'white',
  'brass',
  'panel_ready',
  'custom',
]);
export type CustomApplianceFinish = z.infer<typeof CustomApplianceFinishSchema>;

export const CustomModelSpecSchema = z.object({
  /** URL or local /api/assets/<file> path to a .glb, .gltf, or .obj 3D mesh */
  url: z.string().min(1).optional(),
  /** Optional inline base64 data URI (e.g. data:model/gltf-binary;base64,...) for self-contained share exports */
  dataUrl: z.string().min(1).optional(),
  /** Original uploaded filename (for UI display & format inference) */
  filename: z.string().optional(),
  /** Explicit 3D mesh format hint */
  format: z.enum(['glb', 'gltf', 'obj']).optional(),
  /** Procedural 3D appliance silhouette used when no external mesh file is attached */
  preset: CustomAppliancePresetSchema.optional(),
  /** Body finish for procedural custom appliances */
  finish: CustomApplianceFinishSchema.optional(),
  /** Extra Y-axis rotation in degrees to align imported model front face to +Z */
  rotationY: z.number().default(0),
  /** How imported 3D mesh fits the element's W×D×H bounding box */
  fit: z.enum(['contain', 'stretch']).default('contain'),
});
export type CustomModelSpec = z.infer<typeof CustomModelSpecSchema>;

export const KitchenElementSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  /** Functional purpose / storage zone label shown as a floating 3D tag (e.g. "Pots & Pans", "Coffee Station") */
  purpose: z.string().optional(),
  category: ElementCategorySchema,
  type: ElementTypeSchema,
  /** Top-left X of axis-aligned footprint in floor plan (inches) */
  x: z.number(),
  /** Top-left Y of axis-aligned footprint in floor plan (inches) */
  y: z.number(),
  /** Front-face width in inches */
  width: z.number().positive(),
  /** Front-to-back depth in inches */
  depth: z.number().positive(),
  /** Vertical height in inches */
  height: z.number().positive(),
  /** Bottom elevation Above Finished Floor (AFF) in inches */
  elevation: z.number().min(0).default(0),
  /** Facing direction: 0=South, 90=West, 180=North, 270=East */
  rotation: RotationSchema.default(0),
  wallId: z.string().optional(),
  doors: z.number().int().min(0).max(6).default(0),
  drawers: z.number().int().min(0).max(6).default(0),
  hingeSide: z.enum(['left', 'right', 'both', 'none']).default('none'),
  /** Cabinet door style: solid, shaker, glass, reeded_glass, mullion_glass, or open */
  doorStyle: DoorStyleSchema.optional(),
  /** Door opening mechanism: standard hinged swing or retractable pocket doors */
  doorMechanism: DoorMechanismSchema.optional(),
  /** Whether this cabinet's doors (and drawers) are visualized in the open state in 3D / elevation / plan */
  doorsOpen: z.boolean().optional(),
  /** Optional custom interior layout (counter shelf, upper shelves, roll-out drawers, upper bridge) for pocket-door & open cabinets */
  interiorConfig: CabinetInteriorSchema.optional(),
  /** Panel-ready appliance overlay matching surrounding cabinetry (e.g. fridge, dishwasher) */
  panelReady: z.boolean().optional(),
  /** Optional interior cabinet accent lighting (great for glass & reeded-glass display uppers) */
  interiorLight: z.boolean().optional(),
  /** Optional waterfall stone sides on countertop slabs or islands */
  waterfallSides: z.array(WaterfallSideSchema).optional(),
  /** Optional explicit drawer front heights from top to bottom (canonical inches or proportional weights) */
  drawerHeights: z.array(z.number().positive()).max(6).optional(),
  /** Optional explicit door front widths from left to right (canonical inches or proportional weights) */
  doorWidths: z.array(z.number().positive()).max(6).optional(),
  countertop: z.boolean().default(false),
  overhang: OverhangSchema.optional(),
  /** Independent back/seating-side elevation specification (e.g. for islands & peninsulas) */
  backFace: BackFaceSchema.optional(),
  /** Optional per-element 3D material override */
  material: MaterialSpecSchema.optional(),
  /** Optional custom 3D model (.glb/.gltf/.obj) or procedural custom appliance spec */
  customModel: CustomModelSpecSchema.optional(),
  finish: z.string().optional(),
  notes: z.string().optional(),
  unitCost: z.number().min(0).optional(),
});
export type KitchenElement = z.infer<typeof KitchenElementSchema>;

export const MepCategorySchema = z.enum([
  'electrical',
  'lighting',
  'plumbing',
  'gas',
  'ventilation',
]);
export type MepCategory = z.infer<typeof MepCategorySchema>;

export const MepTypeSchema = z.enum([
  'gfci_outlet',
  'outlet_120v',
  'outlet_240v',
  'dedicated_circuit',
  'switch',
  'recessed_light',
  'pendant_light',
  'under_cabinet_light',
  'water_supply',
  'drain_stack',
  'ice_maker',
  'gas_stub',
  'exhaust_duct',
]);
export type MepType = z.infer<typeof MepTypeSchema>;

export const MepItemSchema = z.object({
  id: z.string().min(1),
  category: MepCategorySchema,
  type: MepTypeSchema,
  label: z.string().min(1),
  x: z.number(),
  y: z.number(),
  /** Mounting height AFF in inches (e.g. 44" for countertop GFCI, 96" for ceiling can) */
  elevation: z.number().min(0).default(44),
  wallId: z.string().optional(),
  circuit: z.string().optional(),
  voltage: z.number().optional(),
  amperage: z.number().optional(),
  switchGroup: z.string().optional(),
  notes: z.string().optional(),
});
export type MepItem = z.infer<typeof MepItemSchema>;

export const AnnotationCategorySchema = z.enum([
  'design',
  'code',
  'mep',
  'cost',
  'question',
]);
export type AnnotationCategory = z.infer<typeof AnnotationCategorySchema>;

export const AnnotationReplySchema = z.object({
  id: z.string().min(1),
  author: z.enum(['user', 'agent']),
  body: z.string().min(1),
  createdAt: z.string(),
});
export type AnnotationReply = z.infer<typeof AnnotationReplySchema>;

export const ReviewAnnotationSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().positive(),
  view: z.enum(['plan', 'elevation']),
  wallId: z.string().optional(),
  /** In plan view: room (x,y) inches. In elevation view: (wallOffset, heightAFF) inches */
  x: z.number(),
  y: z.number(),
  category: AnnotationCategorySchema.default('design'),
  status: z.enum(['open', 'resolved']).default('open'),
  author: z.enum(['user', 'agent']).default('user'),
  title: z.string().min(1),
  body: z.string().default(''),
  createdAt: z.string(),
  replies: z.array(AnnotationReplySchema).default([]),
});
export type ReviewAnnotation = z.infer<typeof ReviewAnnotationSchema>;

export const WallOverrideSchema = z.object({
  wallId: z.string().min(1),
  action: z.enum(['demolish', 'add', 'modify']),
  wall: WallSchema.optional(),
});
export type WallOverride = z.infer<typeof WallOverrideSchema>;

export const OpeningOverrideSchema = z.object({
  openingId: z.string().min(1),
  action: z.enum(['remove', 'add', 'modify']),
  opening: OpeningSchema.optional(),
});
export type OpeningOverride = z.infer<typeof OpeningOverrideSchema>;

export const FinishPaletteSchema = z.object({
  cabinetColor: z.string().default('Warm Rift White Oak / Satin White'),
  countertopMaterial: z.string().default('Honed Quartzite (3cm)'),
  backsplashMaterial: z.string().default('Handmade Ceramic Zellige Tile'),
  hardwareFinish: z.string().default('Brushed Unlacquered Brass'),
  /** Structured per-surface 3D material controls (bases, uppers, island, shelves, toe kicks, tile, floor, etc.) */
  materials: OptionMaterialsSchema.optional(),
});
export type FinishPalette = z.infer<typeof FinishPaletteSchema>;

export const DesignOptionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().default(''),
  finishPalette: FinishPaletteSchema.default({}),
  wallOverrides: z.array(WallOverrideSchema).default([]),
  openingOverrides: z.array(OpeningOverrideSchema).default([]),
  elements: z.array(KitchenElementSchema).default([]),
  mep: z.array(MepItemSchema).default([]),
  annotations: z.array(ReviewAnnotationSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DesignOption = z.infer<typeof DesignOptionSchema>;

export const CostRuleSchema = z.object({
  label: z.string(),
  unit: z.enum(['each', 'linear_ft', 'sq_ft']),
  unitCost: z.number().min(0),
});
export type CostRule = z.infer<typeof CostRuleSchema>;

export const RoomShellSchema = z.object({
  width: z.number().positive(), // X inches
  depth: z.number().positive(), // Y inches
  ceilingHeight: z.number().positive().default(96),
  wallThickness: z.number().positive().default(4.5),
  walls: z.array(WallSchema),
  openings: z.array(OpeningSchema).default([]),
});
export type RoomShell = z.infer<typeof RoomShellSchema>;

export const ProjectMetaSchema = z.object({
  name: z.string().min(1),
  spaceType: SpaceTypeSchema.default('kitchen'),
  description: z.string().default(''),
  address: z.string().default(''),
  client: z.string().default(''),
  designer: z.string().default('Builder Graid Studio'),
  units: UnitSystemSchema.default('imperial'),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;

export const ProjectSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  id: z.string().min(1),
  meta: ProjectMetaSchema,
  room: RoomShellSchema,
  costCatalog: z.record(z.string(), CostRuleSchema).default({}),
  activeOptionId: z.string().min(1),
  options: z.array(DesignOptionSchema).min(1),
});
export type Project = z.infer<typeof ProjectSchema>;

export interface UiFocusEvent {
  type: 'ui_focus';
  projectId?: string;
  optionId?: string;
  compareOptionId?: string;
  workspace?: 'plan' | 'elevations' | '3d' | 'compare' | 'schedules' | 'export';
  wallId?: string;
  compareMode?: 'side-by-side' | 'overlay';
  layers?: Partial<LayerVisibility>;
  toast?: string;
}

export interface LayerVisibility {
  baseCabinets: boolean;
  upperCabinets: boolean;
  countertops: boolean;
  dimensions: boolean;
  electrical: boolean;
  lighting: boolean;
  plumbing: boolean;
  gasVent: boolean;
  nkbaOverlays: boolean;
  annotations: boolean;
}

export const DEFAULT_LAYERS: LayerVisibility = {
  baseCabinets: true,
  upperCabinets: true,
  countertops: true,
  dimensions: true,
  electrical: false,
  lighting: false,
  plumbing: false,
  gasVent: false,
  nkbaOverlays: true,
  annotations: true,
};
