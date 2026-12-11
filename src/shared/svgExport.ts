import { analyzeOption } from './analysis.js';
import { compareOptions } from './diff.js';
import {
  computeFrontSegments,
  getCountertopRect,
  getEffectiveOpenings,
  getEffectiveWalls,
  getElementFootprint,
  getOpeningWorldSegment,
  listElevationTargets,
  projectWallElevation,
} from './geometry.js';
import { generateSchedules } from './schedules.js';
import type { DesignOption, LayerVisibility, Project } from './schema.js';
import { DEFAULT_LAYERS } from './schema.js';
import {
  formatArchDim,
  formatArea,
  formatDimension,
  formatScaleLabel,
  formatShortDim,
  formatVolume,
} from './units.js';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTitleBlock(
  project: Project,
  optionName: string,
  sheetNumber: string,
  sheetTitle: string,
  width = 1400,
  height = 980
): string {
  const tbY = height - 108;
  const dateStr = new Date().toISOString().slice(0, 10);
  const scaleStr = formatScaleLabel(project.meta.units);

  return `
    <!-- Outer architectural border -->
    <rect x="24" y="24" width="${width - 48}" height="${height - 48}" fill="none" stroke="#1e293b" stroke-width="2.5" />
    <rect x="30" y="30" width="${width - 60}" height="${height - 60}" fill="none" stroke="#475569" stroke-width="0.75" />

    <!-- Title Block -->
    <rect x="30" y="${tbY}" width="${width - 60}" height="78" fill="#f8fafc" stroke="#1e293b" stroke-width="1.5" />
    <line x1="360" y1="${tbY}" x2="360" y2="${tbY + 78}" stroke="#1e293b" stroke-width="1" />
    <line x1="780" y1="${tbY}" x2="780" y2="${tbY + 78}" stroke="#1e293b" stroke-width="1" />
    <line x1="1060" y1="${tbY}" x2="1060" y2="${tbY + 78}" stroke="#1e293b" stroke-width="1" />
    <line x1="1220" y1="${tbY}" x2="1220" y2="${tbY + 78}" stroke="#1e293b" stroke-width="1" />

    <text x="44" y="${tbY + 22}" font-family="ui-monospace, monospace" font-size="10" fill="#64748b" letter-spacing="1.5">BUILDER GRAID // CONSTRUCTION DRAWINGS</text>
    <text x="44" y="${tbY + 46}" font-family="system-ui, sans-serif" font-size="18" font-weight="700" fill="#0f172a">${esc(project.meta.name)}</text>
    <text x="44" y="${tbY + 66}" font-family="system-ui, sans-serif" font-size="11" fill="#475569">${esc(project.meta.address || 'Local Project')}</text>

    <text x="376" y="${tbY + 22}" font-family="ui-monospace, monospace" font-size="10" fill="#64748b">DESIGN OPTION / SHEET TITLE</text>
    <text x="376" y="${tbY + 44}" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#0f172a">${esc(sheetTitle)}</text>
    <text x="376" y="${tbY + 64}" font-family="system-ui, sans-serif" font-size="12" fill="#334155">${esc(optionName)}</text>

    <text x="796" y="${tbY + 22}" font-family="ui-monospace, monospace" font-size="10" fill="#64748b">PROJECT INFO</text>
    <text x="796" y="${tbY + 42}" font-family="system-ui, sans-serif" font-size="11" fill="#0f172a">Client: ${esc(project.meta.client || '—')}</text>
    <text x="796" y="${tbY + 60}" font-family="system-ui, sans-serif" font-size="11" fill="#0f172a">Designer: ${esc(project.meta.designer || 'Builder Graid')}</text>

    <text x="1076" y="${tbY + 22}" font-family="ui-monospace, monospace" font-size="10" fill="#64748b">SCALE &amp; UNITS</text>
    <text x="1076" y="${tbY + 44}" font-family="ui-monospace, monospace" font-size="12" font-weight="600" fill="#0f172a">${esc(scaleStr)}</text>
    <text x="1076" y="${tbY + 64}" font-family="ui-monospace, monospace" font-size="10" fill="#475569">${dateStr} · ${project.meta.units.toUpperCase()}</text>

    <text x="1295" y="${tbY + 22}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" fill="#64748b">SHEET</text>
    <text x="1295" y="${tbY + 58}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="28" font-weight="700" fill="#0f172a">${esc(sheetNumber)}</text>
  `;
}

function renderFloorPlanGroup(
  project: Project,
  option: DesignOption,
  ox: number,
  oy: number,
  scale: number,
  layers: LayerVisibility
): string {
  const units = project.meta.units;
  const room = project.room;
  const { walls } = getEffectiveWalls(room, option);
  const openings = getEffectiveOpenings(room, option);
  const analysis = analyzeOption(project, option);
  const parts: string[] = [];

  parts.push(`<g transform="translate(${ox}, ${oy})">`);

  // Subtle floor grid
  const step = units === 'metric' ? 12 / 1 : 12; // 1 ft grid
  for (let gx = 0; gx <= room.width; gx += step) {
    parts.push(
      `<line x1="${gx * scale}" y1="0" x2="${gx * scale}" y2="${room.depth * scale}" stroke="#e2e8f0" stroke-width="0.5" />`
    );
  }
  for (let gy = 0; gy <= room.depth; gy += step) {
    parts.push(
      `<line x1="0" y1="${gy * scale}" x2="${room.width * scale}" y2="${gy * scale}" stroke="#e2e8f0" stroke-width="0.5" />`
    );
  }

  // Room floor fill
  parts.push(
    `<rect x="0" y="0" width="${room.width * scale}" height="${room.depth * scale}" fill="#ffffff" fill-opacity="0.7" />`
  );

  // Base cabinets, tall cabinets, islands, appliances, seating
  for (const el of option.elements) {
    if (el.category === 'upper_cabinet' || el.type === 'range_hood') continue;
    const fp = getElementFootprint(el);
    const rx = fp.x * scale;
    const ry = fp.y * scale;
    const rw = fp.w * scale;
    const rh = fp.h * scale;

    let fill = '#f1f5f9';
    let stroke = '#1e293b';
    if (el.category === 'island') fill = '#fef3c7';
    else if (el.category === 'tall_cabinet') fill = '#e2e8f0';
    else if (el.category === 'appliance') fill = '#dbeafe';
    else if (el.category === 'fixture') fill = '#e0f2fe';
    else if (el.category === 'furniture') fill = '#f5efe6';
    else if (el.category === 'seating') fill = '#f8fafc';

    if (el.type === 'round_table') {
      const r = (Math.min(fp.w, fp.h) / 2) * scale;
      parts.push(
        `<circle cx="${fp.cx * scale}" cy="${fp.cy * scale}" r="${r}" fill="${fill}" stroke="#574330" stroke-width="1.3" />`
      );
      parts.push(
        `<text x="${fp.cx * scale}" y="${fp.cy * scale + 3}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="8.5" font-weight="600" fill="#0f172a">${esc(el.code)}</text>`
      );
      continue;
    }

    if (el.category === 'seating') {
      if (el.type === 'bar_stool') {
        parts.push(
          `<circle cx="${fp.cx * scale}" cy="${fp.cy * scale}" r="${(Math.min(fp.w, fp.h) / 2) * scale}" fill="${fill}" stroke="#475569" stroke-width="1" />`
        );
      } else {
        parts.push(
          `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="3" fill="${fill}" stroke="#475569" stroke-width="1" />`
        );
      }
      continue;
    }

    // Countertop overhang first
    if (layers.countertops && el.countertop) {
      const cr = getCountertopRect(el);
      if (cr) {
        parts.push(
          `<rect x="${cr.x * scale}" y="${cr.y * scale}" width="${cr.w * scale}" height="${cr.h * scale}" fill="#fafaf9" stroke="#64748b" stroke-width="0.9" />`
        );
      }
    }

    parts.push(
      `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" />`
    );

    // Appliance details (burners / sink basin)
    if (el.type === 'range' || el.type === 'cooktop') {
      const cols = el.width >= 36 ? 3 : 2;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < cols; c++) {
          const bx = rx + (rw * (c + 0.5)) / cols;
          const by = ry + (rh * (r + 0.5)) / 2;
          parts.push(
            `<circle cx="${bx}" cy="${by}" r="${Math.min(rw, rh) * 0.14}" fill="none" stroke="#1e293b" stroke-width="1" />`
          );
        }
      }
    } else if (el.type === 'sink') {
      parts.push(
        `<rect x="${rx + 4}" y="${ry + 4}" width="${Math.max(4, rw - 8)}" height="${Math.max(4, rh - 8)}" rx="3" fill="#ffffff" stroke="#0284c7" stroke-width="1" />`
      );
      parts.push(
        `<circle cx="${fp.cx * scale}" cy="${fp.cy * scale}" r="2.5" fill="#0284c7" />`
      );
    }

    parts.push(
      `<text x="${fp.cx * scale}" y="${fp.cy * scale + 3}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="8.5" font-weight="600" fill="#0f172a">${esc(el.code)}</text>`
    );
  }

  // Upper cabinets (dashed architectural convention!)
  if (layers.upperCabinets) {
    for (const el of option.elements) {
      if (el.category !== 'upper_cabinet' && el.type !== 'range_hood') continue;
      const fp = getElementFootprint(el);
      parts.push(
        `<rect x="${fp.x * scale}" y="${fp.y * scale}" width="${fp.w * scale}" height="${fp.h * scale}" fill="none" stroke="#475569" stroke-width="1" stroke-dasharray="4 3" />`
      );
    }
  }

  // Walls
  for (const w of walls) {
    const t = (w.thickness || 4.5) * scale;
    parts.push(
      `<line x1="${w.x1 * scale}" y1="${w.y1 * scale}" x2="${w.x2 * scale}" y2="${w.y2 * scale}" stroke="#0f172a" stroke-width="${Math.max(4, t)}" stroke-linecap="square" />`
    );
  }

  // Openings (windows, doors, cased openings)
  for (const o of openings) {
    const w = walls.find((wall) => wall.id === o.wallId);
    if (!w) continue;
    const seg = getOpeningWorldSegment(w, o);
    const sx1 = seg.x1 * scale;
    const sy1 = seg.y1 * scale;
    const sx2 = seg.x2 * scale;
    const sy2 = seg.y2 * scale;
    parts.push(
      `<line x1="${sx1}" y1="${sy1}" x2="${sx2}" y2="${sy2}" stroke="#ffffff" stroke-width="${Math.max(5, (w.thickness + 1) * scale)}" />`
    );
    if (o.type === 'window') {
      parts.push(
        `<line x1="${sx1}" y1="${sy1}" x2="${sx2}" y2="${sy2}" stroke="#0284c7" stroke-width="2.2" />`
      );
    } else if (o.type === 'door') {
      const r = o.width * scale;
      const swingX = sx1 + seg.nx * r;
      const swingY = sy1 + seg.ny * r;
      parts.push(
        `<line x1="${sx1}" y1="${sy1}" x2="${swingX}" y2="${swingY}" stroke="#0f172a" stroke-width="1.3" />`
      );
      parts.push(
        `<path d="M ${sx2} ${sy2} Q ${sx2 + seg.nx * r * 0.7} ${sy2 + seg.ny * r * 0.7} ${swingX} ${swingY}" fill="none" stroke="#64748b" stroke-width="0.9" stroke-dasharray="3 2" />`
      );
    }
  }

  // Work Triangle overlay
  if (layers.nkbaOverlays && analysis.workTriangle.present) {
    const { sink, cook, fridge } = analysis.workTriangle;
    if (sink && cook && fridge) {
      parts.push(
        `<polygon points="${sink.x * scale},${sink.y * scale} ${cook.x * scale},${cook.y * scale} ${fridge.x * scale},${fridge.y * scale}" fill="#10b981" fill-opacity="0.06" stroke="#059669" stroke-width="1.4" stroke-dasharray="6 4" />`
      );
    }
  }

  // MEP items
  for (const m of option.mep) {
    const show =
      (m.category === 'electrical' && layers.electrical) ||
      (m.category === 'lighting' && layers.lighting) ||
      (m.category === 'plumbing' && layers.plumbing) ||
      ((m.category === 'gas' || m.category === 'ventilation') && layers.gasVent);
    if (!show) continue;
    const mx = m.x * scale;
    const my = m.y * scale;
    const color =
      m.category === 'electrical'
        ? '#d97706'
        : m.category === 'lighting'
          ? '#7c3aed'
          : m.category === 'plumbing'
            ? '#0284c7'
            : '#dc2626';
    parts.push(
      `<circle cx="${mx}" cy="${my}" r="5" fill="#ffffff" stroke="${color}" stroke-width="1.5" />`
    );
    parts.push(
      `<text x="${mx}" y="${my - 7}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="7.5" fill="${color}">${esc(m.label)}</text>`
    );
  }

  // Overall Exterior Dimension Chains
  if (layers.dimensions) {
    const dimOff = 28;
    const wPx = room.width * scale;
    const dPx = room.depth * scale;
    // Top dimension
    parts.push(
      `<line x1="0" y1="${-dimOff}" x2="${wPx}" y2="${-dimOff}" stroke="#334155" stroke-width="0.9" />`
    );
    parts.push(
      `<line x1="0" y1="${-dimOff - 6}" x2="0" y2="${-6}" stroke="#94a3b8" stroke-width="0.6" />`
    );
    parts.push(
      `<line x1="${wPx}" y1="${-dimOff - 6}" x2="${wPx}" y2="${-6}" stroke="#94a3b8" stroke-width="0.6" />`
    );
    parts.push(
      `<rect x="${wPx / 2 - 36}" y="${-dimOff - 9}" width="72" height="16" fill="#ffffff" />`
    );
    parts.push(
      `<text x="${wPx / 2}" y="${-dimOff + 3}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#0f172a">${esc(formatArchDim(room.width, units))}</text>`
    );

    // Left dimension
    parts.push(
      `<line x1="${-dimOff}" y1="0" x2="${-dimOff}" y2="${dPx}" stroke="#334155" stroke-width="0.9" />`
    );
    parts.push(
      `<text x="${-dimOff - 6}" y="${dPx / 2}" text-anchor="middle" transform="rotate(-90, ${-dimOff - 6}, ${dPx / 2})" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#0f172a">${esc(formatArchDim(room.depth, units))}</text>`
    );
  }

  parts.push('</g>');
  return parts.join('\n');
}

export function renderFloorPlanSheetSvg(
  project: Project,
  option: DesignOption,
  layers: LayerVisibility = DEFAULT_LAYERS
): string {
  const W = 1400;
  const H = 980;
  const availW = 920;
  const availH = 680;
  const scale = Math.min(availW / project.room.width, availH / project.room.depth);
  const planW = project.room.width * scale;
  const planH = project.room.depth * scale;
  const ox = 95 + (availW - planW) / 2;
  const oy = 100 + (availH - planH) / 2;

  const analysis = analyzeOption(project, option);
  const units = project.meta.units;

  // Side specification & NKBA notes panel
  const panelX = 1060;
  const checksRows = analysis.checks
    .slice(0, 8)
    .map((c, idx) => {
      const badgeColor =
        c.status === 'pass' ? '#059669' : c.status === 'warn' ? '#d97706' : '#dc2626';
      const y = 180 + idx * 46;
      return `
        <circle cx="${panelX + 16}" cy="${y}" r="4.5" fill="${badgeColor}" />
        <text x="${panelX + 28}" y="${y + 3}" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#0f172a">${esc(c.code)}: ${esc(c.title)}</text>
        <text x="${panelX + 28}" y="${y + 18}" font-family="ui-monospace, monospace" font-size="9.5" fill="#475569">${esc(c.measured)} (Req: ${esc(c.required)})</text>
      `;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#ffffff" />
  ${renderFloorPlanGroup(project, option, ox, oy, scale, layers)}

  <!-- Right Spec & Metrics Panel -->
  <rect x="${panelX}" y="54" width="296" height="790" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
  <text x="${panelX + 14}" y="78" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#0f172a">KEY METRICS &amp; NKBA SUMMARY</text>
  <line x1="${panelX + 14}" y1="88" x2="${panelX + 282}" y2="88" stroke="#cbd5e1" />

  <text x="${panelX + 14}" y="110" font-family="system-ui, sans-serif" font-size="11" fill="#334155">Countertop Area: <tspan font-weight="700" fill="#0f172a">${esc(formatArea(analysis.metrics.countertopAreaSqIn, units))}</tspan></text>
  <text x="${panelX + 14}" y="128" font-family="system-ui, sans-serif" font-size="11" fill="#334155">Storage Volume: <tspan font-weight="700" fill="#0f172a">${esc(formatVolume(analysis.metrics.storageVolumeCuIn, units))}</tspan></text>
  <text x="${panelX + 14}" y="146" font-family="system-ui, sans-serif" font-size="11" fill="#334155">NKBA Score: <tspan font-weight="700" fill="#059669">${analysis.metrics.nkbaScore}/100</tspan> · Est: <tspan font-weight="700" fill="#0f172a">$${analysis.metrics.estimatedCost.total.toLocaleString()}</tspan></text>
  <line x1="${panelX + 14}" y1="160" x2="${panelX + 282}" y2="160" stroke="#cbd5e1" />

  ${checksRows}

  <line x1="${panelX + 14}" y1="570" x2="${panelX + 282}" y2="570" stroke="#cbd5e1" />
  <text x="${panelX + 14}" y="592" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#0f172a">FINISH PALETTE</text>
  <text x="${panelX + 14}" y="614" font-family="system-ui, sans-serif" font-size="10.5" fill="#334155">Cabinets: ${esc(option.finishPalette.cabinetColor)}</text>
  <text x="${panelX + 14}" y="632" font-family="system-ui, sans-serif" font-size="10.5" fill="#334155">Counter: ${esc(option.finishPalette.countertopMaterial)}</text>
  <text x="${panelX + 14}" y="650" font-family="system-ui, sans-serif" font-size="10.5" fill="#334155">Tile: ${esc(option.finishPalette.backsplashMaterial)}</text>
  <text x="${panelX + 14}" y="668" font-family="system-ui, sans-serif" font-size="10.5" fill="#334155">Hardware: ${esc(option.finishPalette.hardwareFinish)}</text>

  <!-- North Arrow -->
  <g transform="translate(88, 82)">
    <circle cx="0" cy="0" r="18" fill="none" stroke="#0f172a" stroke-width="1.2" />
    <polygon points="0,-16 -6,4 0,0 6,4" fill="#0f172a" />
    <text x="0" y="30" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" font-weight="700" fill="#0f172a">N</text>
  </g>

  ${renderTitleBlock(project, option.name, 'A1.01', 'KITCHEN FLOOR PLAN', W, H)}
</svg>`;
}

export function renderElevationsSheetSvg(project: Project, option: DesignOption): string {
  const W = 1400;
  const H = 980;
  const units = project.meta.units;
  const targets = listElevationTargets(project.room, option).slice(0, 4);

  const cellW = 630;
  const cellH = 380;
  const cells = targets
    .map((target, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = 64 + col * (cellW + 24);
      const cy = 58 + row * (cellH + 18);
      const elev = projectWallElevation(project.room, option, target.id);
      if (!elev) return '';

      const scale = Math.min((cellW - 90) / target.length, (cellH - 110) / target.ceilingHeight);
      const wallPx = target.length * scale;
      const ceilPx = target.ceilingHeight * scale;
      const ox = cx + 60 + (cellW - 90 - wallPx) / 2;
      const floorY = cy + cellH - 58;

      const elSvg = elev.elements
        .map((pe) => {
          const rx = ox + pe.x * scale;
          const rw = pe.w * scale;
          const rh = pe.h * scale;
          const ry = floorY - (pe.bottom + pe.h) * scale;
          const fill = pe.isReturnProfile
            ? '#f8fafc'
            : pe.element.category === 'appliance'
              ? '#e0f2fe'
              : pe.element.category === 'upper_cabinet'
                ? '#fffbeb'
                : pe.element.category === 'island'
                  ? '#fef3c7'
                  : '#f1f5f9';

          let frontDetails = '';
          if (!pe.isReturnProfile && pe.element.category === 'closet') {
            const cToePx = pe.bottom === 0 && pe.h >= 18 ? 3.5 * scale : 0;
            const cBoxH = Math.max(8, rh - cToePx);
            const pad = Math.max(1.5, 0.85 * scale);
            const ix = rx + pad;
            const iw = Math.max(4, rw - pad * 2);
            const topY = ry + pad;
            const botY = ry + cBoxH - pad;
            const parts: string[] = [
              `<rect x="${ix}" y="${topY}" width="${iw}" height="${Math.max(4, botY - topY)}" fill="#fdf9f1" stroke="#b89b74" stroke-width="0.6" />`,
            ];
            if (pe.element.type === 'closet_double_hang' || pe.element.type === 'closet_single_hang') {
              const fracs = pe.element.type === 'closet_double_hang' ? [0.86, 0.44] : [0.84];
              for (const f of fracs) {
                const rodY = ry + cBoxH * (1 - f);
                const shY = Math.max(topY + 2, rodY - 2.2 * scale);
                parts.push(
                  `<line x1="${ix}" y1="${shY}" x2="${ix + iw}" y2="${shY}" stroke="#785a38" stroke-width="1" />`,
                  `<line x1="${ix + 1}" y1="${rodY}" x2="${ix + iw - 1}" y2="${rodY}" stroke="#475569" stroke-width="1.5" />`
                );
              }
            } else if (pe.element.type === 'closet_drawer_tower') {
              const dZoneH = Math.min(cBoxH * 0.46, 36 * scale);
              const deckY = botY - dZoneH;
              const dCount = Math.max(2, Math.min(6, pe.element.drawers || 4));
              const spans = computeFrontSegments(dZoneH, dCount, pe.element.drawerHeights);
              const shCount = pe.element.interiorConfig?.shelves ?? 3;
              const upH = deckY - topY;
              for (let s = 1; s <= shCount; s++) {
                const sy = topY + (upH * s) / (shCount + 1);
                parts.push(`<line x1="${ix}" y1="${sy}" x2="${ix + iw}" y2="${sy}" stroke="#785a38" stroke-width="0.9" />`);
              }
              parts.push(`<line x1="${ix}" y1="${deckY}" x2="${ix + iw}" y2="${deckY}" stroke="#57422d" stroke-width="1.4" />`);
              let curY = deckY;
              for (const dh of spans) {
                parts.push(
                  `<rect x="${ix + 1}" y="${curY + 1}" width="${Math.max(2, iw - 2)}" height="${Math.max(2, dh - 2)}" fill="#ffffff" stroke="#57422d" stroke-width="0.7" />`,
                  `<line x1="${ix + iw / 2 - 4}" y1="${curY + dh / 2}" x2="${ix + iw / 2 + 4}" y2="${curY + dh / 2}" stroke="#334155" stroke-width="1.1" />`
                );
                curY += dh;
              }
            } else if (pe.element.type === 'closet_shelves' || pe.element.type === 'closet_shoe_tower') {
              const sCount = pe.element.interiorConfig?.shelves ?? (pe.element.type === 'closet_shoe_tower' ? 7 : 6);
              const upH = botY - topY;
              for (let s = 1; s <= sCount; s++) {
                const sy = topY + (upH * s) / (sCount + 1);
                parts.push(`<line x1="${ix}" y1="${sy}" x2="${ix + iw}" y2="${sy}" stroke="#785a38" stroke-width="0.9" />`);
              }
            }
            frontDetails = parts.join('\n');
          } else if (!pe.isReturnProfile && pe.faceConfig.style === 'cabinets') {
            const toePx = pe.bottom === 0 ? 4 * scale : 0;
            const ctPx = pe.element.countertop ? 1.5 * scale : 0;
            const apronPx = pe.element.type === 'cooktop' ? 4 * scale : 0;
            const by = ry + ctPx + apronPx;
            const bh = Math.max(4, rh - ctPx - apronPx - toePx);

            if (pe.faceConfig.drawers > 0 && pe.faceConfig.doors === 0) {
              const spans = computeFrontSegments(
                bh,
                pe.faceConfig.drawers,
                pe.faceConfig.drawerHeights
              );
              let cy = by;
              frontDetails = spans
                .map((dh) => {
                  const y = cy;
                  cy += dh;
                  return `<rect x="${rx + 2}" y="${y + 1.5}" width="${Math.max(2, rw - 4)}" height="${Math.max(2, dh - 3)}" fill="none" stroke="#64748b" stroke-width="0.65" />`;
                })
                .join('\n');
            } else if (pe.faceConfig.doors > 0) {
              const spans = computeFrontSegments(
                Math.max(4, rw - 4),
                pe.faceConfig.doors,
                pe.faceConfig.doorWidths
              );
              let cxDoor = rx + 2;
              frontDetails = spans
                .map((dw) => {
                  const x = cxDoor;
                  cxDoor += dw;
                  return `<rect x="${x + 1}" y="${by + 2}" width="${Math.max(2, dw - 2)}" height="${Math.max(4, bh - 4)}" fill="none" stroke="#64748b" stroke-width="0.65" />`;
                })
                .join('\n');
            }
          }

          const subtitle =
            pe.face === 'back'
              ? `<text x="${rx + rw / 2}" y="${ry + rh / 2 + 13}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="6.5" fill="#64748b">${esc(
                  pe.faceConfig.style === 'plain_panel'
                    ? 'PLAIN PANEL'
                    : pe.faceConfig.style.toUpperCase()
                )}</text>`
              : '';
          return `
            <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="#1e293b" stroke-width="${pe.isReturnProfile ? 0.8 : 1.2}" stroke-dasharray="${pe.isReturnProfile ? '3 2' : ''}" />
            ${frontDetails}
            <text x="${rx + rw / 2}" y="${ry + rh / 2 + 3}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="8" fill="#0f172a">${esc(pe.element.code)}</text>
            ${subtitle}
          `;
        })
        .join('\n');

      const openSvg = elev.openings
        .map((po) => {
          const rx = ox + po.x * scale;
          const rw = po.w * scale;
          const rh = po.h * scale;
          const ry = floorY - (po.bottom + po.h) * scale;
          return `
            <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#e0f2fe" fill-opacity="0.45" stroke="#0284c7" stroke-width="1.3" />
            <line x1="${rx + rw / 2}" y1="${ry}" x2="${rx + rw / 2}" y2="${ry + rh}" stroke="#0284c7" stroke-width="0.8" />
          `;
        })
        .join('\n');

      return `
        <g>
          <rect x="${cx}" y="${cy}" width="${cellW}" height="${cellH}" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" />
          <text x="${cx + 14}" y="${cy + 22}" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#0f172a">ELEVATION ${esc(target.code)} — ${esc(target.label.toUpperCase())}</text>
          <text x="${cx + cellW - 14}" y="${cy + 22}" text-anchor="end" font-family="ui-monospace, monospace" font-size="10" fill="#64748b">${esc(formatArchDim(target.length, units))} W × ${esc(formatArchDim(target.ceilingHeight, units))} H</text>

          <!-- Wall backdrop -->
          <rect x="${ox}" y="${floorY - ceilPx}" width="${wallPx}" height="${ceilPx}" fill="#fafaf9" stroke="#0f172a" stroke-width="1.6" />
          <!-- Floor line -->
          <line x1="${ox - 16}" y1="${floorY}" x2="${ox + wallPx + 16}" y2="${floorY}" stroke="#0f172a" stroke-width="2.4" />
          ${openSvg}
          ${elSvg}

          <!-- Vertical Height Datum Labels -->
          <text x="${ox - 8}" y="${floorY + 3}" text-anchor="end" font-family="ui-monospace, monospace" font-size="8" fill="#475569">0"</text>
          <text x="${ox - 8}" y="${floorY - 36 * scale + 3}" text-anchor="end" font-family="ui-monospace, monospace" font-size="8" fill="#475569">${esc(formatShortDim(36, units))}</text>
          <text x="${ox - 8}" y="${floorY - 54 * scale + 3}" text-anchor="end" font-family="ui-monospace, monospace" font-size="8" fill="#475569">${esc(formatShortDim(54, units))}</text>
          <text x="${ox - 8}" y="${floorY - ceilPx + 3}" text-anchor="end" font-family="ui-monospace, monospace" font-size="8" fill="#475569">${esc(formatShortDim(target.ceilingHeight, units))}</text>
        </g>
      `;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#ffffff" />
  ${cells}
  ${renderTitleBlock(project, option.name, 'A2.01', 'INTERIOR WALL ELEVATIONS', W, H)}
</svg>`;
}

export function renderMepSheetSvg(project: Project, option: DesignOption): string {
  const W = 1400;
  const H = 980;
  const mepLayers: LayerVisibility = {
    baseCabinets: true,
    upperCabinets: true,
    countertops: true,
    dimensions: true,
    electrical: true,
    lighting: true,
    plumbing: true,
    gasVent: true,
    nkbaOverlays: false,
    annotations: false,
  };
  const availW = 920;
  const availH = 680;
  const scale = Math.min(availW / project.room.width, availH / project.room.depth);
  const ox = 95 + (availW - project.room.width * scale) / 2;
  const oy = 100 + (availH - project.room.depth * scale) / 2;

  const schedules = generateSchedules(project, option);
  const rows = schedules.mep
    .slice(0, 22)
    .map((m, idx) => {
      const y = 110 + idx * 28;
      return `
        <text x="1074" y="${y}" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700" fill="#0f172a">${esc(m.tag)}</text>
        <text x="1114" y="${y}" font-family="system-ui, sans-serif" font-size="9.5" fill="#1e293b">${esc(m.label)} (${esc(m.mountingHeight)})</text>
        <text x="1344" y="${y}" text-anchor="end" font-family="ui-monospace, monospace" font-size="9" fill="#64748b">${esc(m.circuit)}</text>
      `;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#ffffff" />
  ${renderFloorPlanGroup(project, option, ox, oy, scale, mepLayers)}
  <rect x="1060" y="54" width="296" height="790" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
  <text x="1074" y="78" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#0f172a">MEP &amp; LIGHTING SCHEDULE</text>
  <line x1="1074" y1="88" x2="1344" y2="88" stroke="#cbd5e1" />
  ${rows}
  ${renderTitleBlock(project, option.name, 'A3.01', 'MEP, ELECTRICAL & REFLECTED CEILING PLAN', W, H)}
</svg>`;
}

export function renderComparisonSheetSvg(
  project: Project,
  optionA: DesignOption,
  optionB: DesignOption
): string {
  const W = 1400;
  const H = 980;
  const units = project.meta.units;
  const comp = compareOptions(project, optionA, optionB);

  const boxW = 600;
  const boxH = 440;
  const scale = Math.min((boxW - 80) / project.room.width, (boxH - 80) / project.room.depth);
  const planW = project.room.width * scale;
  const planH = project.room.depth * scale;

  const oxA = 60 + (boxW - planW) / 2;
  const oyA = 95 + (boxH - planH) / 2;
  const oxB = 735 + (boxW - planW) / 2;
  const oyB = 95 + (boxH - planH) / 2;

  const rows = [
    [
      'Countertop Area',
      formatArea(comp.optionA.metrics.countertopAreaSqIn, units),
      formatArea(comp.optionB.metrics.countertopAreaSqIn, units),
    ],
    [
      'Cabinet Storage Volume',
      formatVolume(comp.optionA.metrics.storageVolumeCuIn, units),
      formatVolume(comp.optionB.metrics.storageVolumeCuIn, units),
    ],
    [
      'Counter Seating',
      `${comp.optionA.metrics.seatingCount} stool(s)`,
      `${comp.optionB.metrics.seatingCount} stool(s)`,
    ],
    [
      'Min Work Aisle',
      comp.optionA.metrics.minAisleIn ? formatDimension(comp.optionA.metrics.minAisleIn, units) : '—',
      comp.optionB.metrics.minAisleIn ? formatDimension(comp.optionB.metrics.minAisleIn, units) : '—',
    ],
    [
      'NKBA Compliance Score',
      `${comp.optionA.metrics.nkbaScore}/100`,
      `${comp.optionB.metrics.nkbaScore}/100`,
    ],
    [
      'Estimated Rough Cost',
      `$${comp.optionA.metrics.estimatedCost.total.toLocaleString()}`,
      `$${comp.optionB.metrics.estimatedCost.total.toLocaleString()}`,
    ],
  ];

  const tableSvg = rows
    .map((r, idx) => {
      const y = 626 + idx * 34;
      return `
        <line x1="60" y1="${y - 22}" x2="1335" y2="${y - 22}" stroke="#e2e8f0" />
        <text x="76" y="${y}" font-family="system-ui, sans-serif" font-size="12" font-weight="600" fill="#334155">${esc(r[0])}</text>
        <text x="580" y="${y}" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#0f172a">${esc(r[1])}</text>
        <text x="980" y="${y}" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#0f172a">${esc(r[2])}</text>
      `;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#ffffff" />

  <rect x="54" y="48" width="615" height="510" fill="#ffffff" stroke="#cbd5e1" />
  <text x="70" y="72" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#0f172a">${esc(optionA.name.toUpperCase())}</text>
  ${renderFloorPlanGroup(project, optionA, oxA, oyA, scale, DEFAULT_LAYERS)}

  <rect x="728" y="48" width="615" height="510" fill="#ffffff" stroke="#cbd5e1" />
  <text x="744" y="72" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#0f172a">${esc(optionB.name.toUpperCase())}</text>
  ${renderFloorPlanGroup(project, optionB, oxB, oyB, scale, DEFAULT_LAYERS)}

  <!-- Comparison Table -->
  <rect x="54" y="574" width="1289" height="270" fill="#f8fafc" stroke="#cbd5e1" />
  <text x="76" y="596" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#64748b">METRIC</text>
  <text x="580" y="596" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#2563eb">${esc(optionA.name)}</text>
  <text x="980" y="596" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#059669">${esc(optionB.name)}</text>
  ${tableSvg}

  ${renderTitleBlock(project, `${optionA.name} vs ${optionB.name}`, 'A4.01', 'OPTION COMPARISON & METRICS', W, H)}
</svg>`;
}
