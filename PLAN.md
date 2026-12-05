# Builder Graid — Specification & Implementation Plan

**Builder Graid** is a local-first architectural kitchen design, construction-plan, and option-comparison studio controlled both interactively in the browser and programmatically via an **MCP (Model Context Protocol)** server.

---

## 1. Product Goals & Core Requirements

1. **Kitchen-First Construction Drawings**:
   - Interactive **2D Floor Plan** with architectural dimension chains, door swings, window sills, countertops, cabinet/appliance tags, and elevation callout markers.
   - Auto-generated **Interior Wall Elevations** (every perimeter wall + island faces) projected from the unified parametric model, complete with toe-kick, countertop profile, backsplash, upper/tall cabinetry, door/drawer swing notation, appliances, mounting heights (`+AFF`), and vertical/horizontal dimension chains.
   - Toggleable **MEP / Trade Layers**: Electrical (GFCI countertop spacing, 240V/dedicated appliance circuits, switches), Lighting / Reflected Ceiling Plan (recessed cans, pendants, under-cabinet strips, switch legs), and Plumbing & Gas (water supply, drain/vent, ice maker, gas stub-out, range hood ducting).
2. **Automated Kitchen Analysis & Schedules**:
   - **NKBA Kitchen Guidelines Engine**: Work triangle geometry, work/walkway aisle clearances (42"/48"/36"), appliance landing zones (sink, range/cooktop, refrigerator), dishwasher-to-sink proximity, door/appliance swing collision detection, and island seating clearances.
   - **NEC Countertop Outlet Check**: Flags countertop spans exceeding GFCI spacing rules.
   - **Schedules**: Auto-generated Cabinet Schedule (`B36`, `SB36`, `DB24`, `W3036`, `T2484`, etc.), Appliance Schedule, Opening Schedule, and MEP Fixture Schedule.
3. **Multi-Option Design & Comparison**:
   - Each project defines a shared **Room Shell** (existing walls, ceiling height, structural/utility baselines) and multiple named **Design Options** (which can also specify per-option wall/opening modifications such as removing a partition wall).
   - **Side-by-Side Comparison**: Synchronized pan/zoom of two options on either the Floor Plan or matching Wall Elevations.
   - **Overlay Diff View**: Color-coded architectural overlay highlighting added, removed, moved, and modified cabinets, appliances, walls, and MEP rough-ins.
   - **Comparison Metrics & Rough Cost Matrix**: Countertop area, cabinet linear footage, storage volume, seating capacity, NKBA compliance score, plumbing/wall relocation impact, and editable itemized cost estimates.
4. **Review Pins & Redline Collaboration (Human ↔ MCP Agent)**:
   - Pin comments & redline callouts onto exact `(x, y)` coordinates of any Floor Plan or Wall Elevation view, categorized (`design`, `code`, `mep`, `cost`, `question`) with threaded replies and `open | resolved` status.
   - Exposed directly via MCP tools so an AI assistant can read open review comments, update layouts or fork a new comparison option, reply with a summary of changes, and resolve pins.
5. **Units & Project File Format**:
   - **Toggleable Imperial (default) & Metric**, persisted in each project file (`meta.units: "imperial" | "metric"`).
   - Canonical coordinates are stored in decimal inches (exact for US 3" cabinet modules and exact conversion `1 in = 25.4 mm`) with full fractional Imperial (`12'-6 1/2"`, `36"`) and Metric (`3823 mm`, `914 mm`) parsing and display.
   - Local JSON storage (`projects/<slug>.bgraid.json`) with schema versioning, import/export, and undo/redo history.
6. **Architectural Sheet Export**:
   - Generates scaled, print-ready **SVG** and **PDF** sheets (`A1.01 Floor Plan`, `A2.01 Interior Elevations`, `A3.01 MEP & Lighting`, `A4.01 Schedules & Comparison`) with an architectural title block, north arrow, scale notation, and legend.
7. **Local-First Architecture & Real-Time MCP Control**:
   - Runs entirely locally (`http://localhost:4310` by default).
   - Dual MCP transport:
     - **Streamable HTTP MCP** at `http://localhost:4310/mcp`
     - **Stdio MCP** (`npm run mcp` / `npx tsx src/server/mcpStdio.ts`) that seamlessly relays commands to the running local server (with automatic disk-store fallback if the web server is stopped).
   - Real-time **WebSocket sync** so any MCP edit immediately animates/updates the open browser studio, plus an MCP UI-control tool (`set_ui_view`) to focus the user's screen on a specific option, wall elevation, or comparison view.

---

## 2. System Architecture

```text
builder-graid/
├── PLAN.md                      # This specification & implementation plan
├── README.md                    # Setup, MCP client configs, shortcuts
├── package.json
├── tsconfig.json
├── vite.config.ts
├── projects/                    # Local persisted *.bgraid.json projects
└── src/
    ├── shared/                  # Pure TS domain logic (server + MCP + client)
    │   ├── schema.ts            # Zod schemas & TypeScript data model
    │   ├── units.ts             # Imperial/Metric formatters, parsers, scales
    │   ├── catalog.ts           # Standard cabinets, appliances, MEP, default pricing
    │   ├── geometry.ts          # 2D plan math, bounding boxes, wall elevation projector
    │   ├── analysis.ts          # NKBA guidelines, NEC outlet checks, metrics & costing
    │   ├── schedules.ts         # Cabinet, Appliance, Opening, MEP schedules
    │   ├── diff.ts              # Option-to-option geometric & cost diff engine
    │   ├── svgExport.ts         # Architectural SVG drawing sheet renderer
    │   └── templates.ts         # Starter project ("Maple St. Kitchen") + layout generators
    ├── server/                  # Local Node server + MCP transports
    │   ├── store.ts             # Atomic JSON persistence, undo/redo, event emitter
    │   ├── mcpTools.ts          # MCP tool & resource definitions (SDK)
    │   ├── index.ts             # Express HTTP API + WebSocket + Streamable HTTP /mcp
    │   └── mcpStdio.ts          # Stdio MCP server bridging to local server / disk store
    └── client/                  # React + TypeScript + Tailwind architectural studio
        ├── main.tsx
        ├── App.tsx
        ├── api.ts               # REST client + WebSocket live sync hook
        ├── components/
        │   ├── TopBar.tsx       # Project/Option switcher, units toggle, MCP indicator
        │   ├── LibrarySidebar.tsx # Cabinet, appliance, opening, MEP palette
        │   ├── PlanCanvas.tsx   # Interactive 2D CAD floor plan (pan/zoom/drag/snap)
        │   ├── ElevationCanvas.tsx # Auto-projected interior wall & island elevations
        │   ├── CompareView.tsx  # Side-by-side sync + overlay diff + metrics table
        │   ├── SchedulesView.tsx # Schedules + NKBA compliance report + cost editor
        │   ├── ExportView.tsx   # Architectural sheets preview + SVG/PDF/JSON export
        │   ├── InspectorPanel.tsx # Context-sensitive property editor (unit-aware)
        │   └── ReviewDrawer.tsx # Review pins, redline threads & status controls
        └── styles.css
```

---

## 3. Core Data Model (`*.bgraid.json`)

```ts
interface Project {
  schemaVersion: 1;
  id: string;
  meta: {
    name: string;
    description?: string;
    address?: string;
    client?: string;
    designer?: string;
    units: "imperial" | "metric"; // Persisted unit preference (default: "imperial")
    createdAt: string;
    updatedAt: string;
  };
  room: {
    width: number;          // Canonical inches (X-axis, West -> East)
    depth: number;          // Canonical inches (Y-axis, North -> South)
    ceilingHeight: number;  // Default 96" (8'-0") or 108" (9'-0")
    wallThickness: number;  // Default 4.5" interior / 6" exterior
    walls: Wall[];          // Perimeter N/E/S/W + optional interior partition walls
    openings: Opening[];    // Baseline doors, windows, cased openings
  };
  costCatalog: Record<string, CostRule>; // Customizable per-unit / per-linear-ft pricing
  activeOptionId: string;
  options: DesignOption[];
}

interface DesignOption {
  id: string;
  name: string;
  summary?: string;
  finishPalette: {
    cabinetColor: string;
    countertopMaterial: string;
    backsplashMaterial: string;
    hardwareFinish: string;
  };
  wallOverrides?: WallOverride[];       // Option-specific demolished/added walls
  openingOverrides?: OpeningOverride[]; // Option-specific window/door additions/removals
  elements: KitchenElement[];           // Base, upper, tall, corner, island cabinets, appliances, fixtures, seating
  mep: MepItem[];                       // Electrical, lighting/RCP, plumbing, gas, ventilation
  annotations: ReviewAnnotation[];      // Plan & elevation review pins with threaded replies
}
```

### Coordinate System
- **Floor Plan**: Origin `(0, 0)` at top-left (Northwest interior corner). `+X` goes East (right), `+Y` goes South (down).
- **Element Placement**: Each `KitchenElement` stores `(x, y)` (top-left of unrotated bounding box or anchor), `width`, `depth`, `height`, `elevation` (bottom height above finished floor `AFF`, e.g. `0"` for base/tall, `54"` for upper cabinets), `rotation` (`0 | 90 | 180 | 270` degrees), and optional `wallId` association for clean snapping and elevation projection.
- **Elevations**: Automatically derived per wall (`north`, `east`, `south`, `west`, plus `island-north` / `island-south`) by projecting all elements within wall depth zone onto the wall's horizontal axis (`0 -> wallLength`) and vertical axis (`0 -> ceilingHeight`).

---

## 4. MCP Interface Specification

All MCP tools return structured JSON summaries (and clear validation errors via Zod) and automatically broadcast state changes to connected browser clients.

| Category | MCP Tools |
|---|---|
| **Projects** | `list_projects`, `get_project`, `create_project`, `delete_project`, `set_project_units`, `update_room_shell` |
| **Options** | `list_options`, `create_option`, `clone_option`, `delete_option`, `set_active_option`, `compare_options` |
| **Walls & Openings** | `add_or_update_wall`, `add_opening`, `update_opening`, `delete_opening` |
| **Kitchen Layout** | `get_catalog`, `add_element`, `update_element`, `delete_element`, `batch_modify_elements`, `generate_kitchen_layout` |
| **MEP / Trades** | `add_mep_item`, `update_mep_item`, `delete_mep_item`, `auto_generate_mep` |
| **Analysis & Schedules** | `analyze_option`, `get_schedules`, `get_elevation_data` |
| **Review & Redlines** | `list_annotations`, `add_annotation`, `reply_annotation`, `resolve_annotation` |
| **Export & Studio UI** | `export_sheet_svg`, `set_ui_view` |

**MCP Resources**:
- `buildergraid://projects` — List of all local projects
- `buildergraid://project/{projectId}` — Full JSON state of a project
- `buildergraid://catalog` — Complete standard cabinet, appliance, and MEP catalog

---

## 5. Verification Plan

1. **Automated Unit & Integration Tests** (`vitest`):
   - Imperial/Metric formatting & parsing round-trips (fractions, feet-inches, mm/cm).
   - Geometry projection & elevation generation across all 4 walls and islands.
   - NKBA compliance checks (work triangle, aisle widths, landing zones, dishwasher proximity, collision detection) on valid and intentionally flawed layouts.
   - Option diff engine & schedule generation.
   - SVG sheet export structural validation.
   - End-to-end MCP tool invocation tests (create project, clone option, modify elements, auto-generate MEP, add/resolve review pin, compare options, export SVG).
2. **Typecheck & Production Build**: `npm run typecheck` and `npm run build`.
3. **Live Browser & MCP End-to-End Verification**:
   - Start local server, verify web UI renders all 5 workspaces (Plan, Elevations, Compare, Schedules, Export), test interactive editing & unit toggle, and verify live WebSocket sync when calling MCP tools.
