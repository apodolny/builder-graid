# Builder Graid

**Builder Graid** is a local-first architectural kitchen design, construction-plan, interior-elevation, and option-comparison studio controllable both interactively in the browser and programmatically via an **MCP (Model Context Protocol)** server.

## Quick Start

```bash
npm install
npm run dev
```

- **Web Studio (dev)**: `http://localhost:5173`
- **Local Server & API**: `http://localhost:4310`
- **Streamable HTTP MCP**: `http://localhost:4310/mcp`
- **Production Build & Run**:
  ```bash
  npm run build
  npm start
  ```
  Then open `http://localhost:4310`.

## Connecting via MCP

Builder Graid supports **both** MCP transports and pushes all MCP changes straight to any open browser studio tab in real time over WebSocket.

### Option 1 — Streamable HTTP MCP (Recommended while app is running)

```json
{
  "mcpServers": {
    "builder-graid": {
      "serverUrl": "http://localhost:4310/mcp"
    }
  }
}
```

### Option 2 — Stdio MCP (Works both standalone and synced with the live UI)

```json
{
  "mcpServers": {
    "builder-graid": {
      "command": "npm",
      "args": ["run", "mcp", "--silent"],
      "cwd": "/Users/apodolny/builder-graid"
    }
  }
}
```

## Key Capabilities

- **Floor Plan & Interior Elevations**: Interactive 2D CAD plan with grid snapping, drag/rotate/resize, dimension chains, clickable wall elevation callouts (`A`–`D`), and auto-projected wall & island elevations with toe-kicks, door/drawer swings, and `+AFF` heights.
- **Units Persisted Per Project**: Toggle seamlessly between **Imperial (`FT/IN`, default)** and **Metric (`MM`)** — stored in each `projects/*.bgraid.json` file.
- **Multi-Option Comparison**: Compare options **Side-by-Side** (synchronized pan/zoom floor plans or matching wall elevations) or in **Overlay Diff** mode with countertop area, storage volume, NKBA compliance, plumbing relocation, and budget deltas.
- **NKBA Guidelines, NEC GFCI & Schedules**: Live work triangle, work aisle clearances, landing zones, dishwasher proximity, collision detection, and Cabinet / Appliance / Opening / MEP schedules.
- **MEP / Trade Layers**: Toggleable Electrical, Lighting / Reflected Ceiling Plan (with switch legs), Plumbing, and Gas / Ventilation layers, plus one-click **Auto-Generate Code MEP**.
- **Review Pins & Redlines**: Drop numbered pins on floor plans or wall elevations; AI agents can read open pins via `list_annotations`, modify layouts or clone options, reply via `reply_annotation`, and resolve pins.
- **Architectural Sheet Export**: Preview and export scaled SVG and print-to-PDF drawing sets (`A1.01` Floor Plan, `A2.01` Interior Elevations, `A3.01` MEP & Lighting, `A4.01` Option Comparison) with architectural title blocks.
- **Shareable Links & GitHub Pages Viewer**: Click **Share** in the top bar (or use MCP `export_share_html` / `publish_share_gist`) to share a clean, 100% static read-only viewer (Floor Plan, Interior Elevations, and 3D Walkthrough with Orbit + WASD):
  1. **Standalone Single-File HTML**: Downloads one self-contained `<project>-share.html` file — drop it as `index.html` into any GitHub Pages repo or open offline.
  2. **GitHub Pages + Gist (`?gist=<id>`)**: Enable GitHub Pages on this repo (workflow included at `.github/workflows/pages.yml`), then publish any project via local `gh` CLI for a short `?gist=` share link.
  3. **Direct Compressed Link (`#share=`)**: Zero-upload gzip-compressed URL hash link for quick sharing.

## Keyboard Shortcuts

- `Cmd/Ctrl + Z` / `Cmd/Ctrl + Shift + Z` — Undo / Redo
- `R` — Rotate selected cabinet/appliance 90°
- `Backspace` / `Delete` — Delete selected item
- `Shift + Drag` — Coarse cabinet module snap (3" Imperial / 50mm Metric)
- `Esc` — Clear selection
