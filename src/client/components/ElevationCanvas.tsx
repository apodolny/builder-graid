import React, { useMemo, useState } from 'react';
import { Grid2X2, MapPin, Square } from 'lucide-react';
import {
  computeFrontSegments,
  isBlankPanelElement,
  isCountertopOnlyElement,
  isFloatingShelfElement,
  listElevationTargets,
  projectWallElevation,
  type WallElevationData,
} from '@shared/geometry';
import type { DesignOption, Project } from '@shared/schema';
import { formatArchDim, formatShortDim } from '@shared/units';
import type { SelectionTarget } from './PlanCanvas';

interface ElevationCanvasProps {
  project: Project;
  option: DesignOption;
  activeWallId: string;
  onSelectWall: (wallId: string) => void;
  selection: SelectionTarget;
  onSelect: (sel: SelectionTarget) => void;
  onDropElevationPin: (wallId: string, x: number, y: number) => void;
  showMep: boolean;
  readOnly?: boolean;
  compact?: boolean;
}

const SingleElevationSvg: React.FC<{
  project: Project;
  option: DesignOption;
  data: WallElevationData;
  selection: SelectionTarget;
  onSelect: (sel: SelectionTarget) => void;
  pinMode: boolean;
  onDropPin: (wallId: string, x: number, y: number) => void;
  showMep: boolean;
  compact?: boolean;
}> = ({
  project,
  option,
  data,
  selection,
  onSelect,
  pinMode,
  onDropPin,
  showMep,
  compact = false,
}) => {
  const units = project.meta.units;
  const wallW = data.target.length;
  const wallH = data.target.ceilingHeight;

  const padLeft = 42;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 38;
  const vbW = wallW + padLeft + padRight;
  const vbH = wallH + padTop + padBottom;

  const toSvgY = (aff: number) => padTop + (wallH - aff);

  const handleSvgClick: React.MouseEventHandler<SVGSVGElement> = (e) => {
    if (!pinMode) return;
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const scaleX = vbW / rect.width;
    const scaleY = vbH / rect.height;
    const vx = (e.clientX - rect.left) * scaleX - padLeft;
    const vy = wallH - ((e.clientY - rect.top) * scaleY - padTop);
    if (vx >= 0 && vx <= wallW && vy >= 0 && vy <= wallH) {
      onDropPin(data.target.id, Math.round(vx), Math.round(vy));
    }
  };

  const pins = option.annotations.filter(
    (a) => a.view === 'elevation' && a.wallId === data.target.id
  );

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      onClick={handleSvgClick}
      className={`w-full h-full bg-[#faf9f6] ${pinMode ? 'cursor-crosshair' : ''}`}
    >
      <defs>
        <pattern id={`tile-${data.target.id}`} width="6" height="3" patternUnits="userSpaceOnUse">
          <rect width="6" height="3" fill="#fdfcfb" stroke="#e7e5e4" strokeWidth="0.22" />
        </pattern>
      </defs>

      {/* Wall Interior Plane */}
      <rect
        x={padLeft}
        y={padTop}
        width={wallW}
        height={wallH}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth={1.1}
      />

      {/* Subtle Backsplash Band (36" -> 54" AFF, kitchen perimeter walls only) */}
      {data.target.kind === 'wall' && (project.meta.spaceType ?? 'kitchen') === 'kitchen' && (
        <rect
          x={padLeft}
          y={toSvgY(54)}
          width={wallW}
          height={18}
          fill={`url(#tile-${data.target.id})`}
          opacity={0.7}
        />
      )}

      {/* Horizontal Datum Guide Lines */}
      {data.verticalKeyHeights.map((vh) => (
        <g key={vh.label} pointerEvents="none">
          <line
            x1={padLeft - 4}
            y1={toSvgY(vh.y)}
            x2={padLeft + wallW + 4}
            y2={toSvgY(vh.y)}
            stroke="#cbd5e1"
            strokeWidth={0.35}
            strokeDasharray="2 2"
          />
          <text
            x={padLeft - 6}
            y={toSvgY(vh.y) + 1.5}
            textAnchor="end"
            fontSize={4}
            fontFamily="ui-monospace, monospace"
            fill="#475569"
          >
            {formatShortDim(vh.y, units)}
          </text>
          <text
            x={padLeft + wallW + 5}
            y={toSvgY(vh.y) + 1.5}
            fontSize={3.2}
            fontFamily="ui-monospace, monospace"
            fill="#94a3b8"
          >
            {vh.label}
          </text>
        </g>
      ))}

      {/* Wall Openings (Windows / Doors / Cased Openings) */}
      {data.openings.map((po) => {
        const rx = padLeft + po.x;
        const ry = toSvgY(po.bottom + po.h);
        const isSelected = selection?.kind === 'opening' && selection.id === po.opening.id;
        return (
          <g
            key={po.opening.id}
            onClick={(e) => {
              if (pinMode) return;
              e.stopPropagation();
              onSelect({ kind: 'opening', id: po.opening.id });
            }}
            className="cursor-pointer"
          >
            {/* Exterior trim casing */}
            <rect
              x={rx - 2}
              y={ry - 2}
              width={po.w + 4}
              height={po.h + (po.bottom > 0 ? 4 : 2)}
              fill="#f8fafc"
              stroke={isSelected ? '#d97706' : '#64748b'}
              strokeWidth={0.6}
            />
            <rect
              x={rx}
              y={ry}
              width={po.w}
              height={po.h}
              fill={po.opening.type === 'window' ? '#e0f2fe' : '#f1f5f9'}
              stroke={isSelected ? '#d97706' : '#0284c7'}
              strokeWidth={0.85}
            />
            {po.opening.type === 'window' && (
              <>
                <line
                  x1={rx + po.w / 2}
                  y1={ry}
                  x2={rx + po.w / 2}
                  y2={ry + po.h}
                  stroke="#0284c7"
                  strokeWidth={0.65}
                />
                <line
                  x1={rx}
                  y1={ry + po.h * 0.55}
                  x2={rx + po.w}
                  y2={ry + po.h * 0.55}
                  stroke="#0284c7"
                  strokeWidth={0.45}
                />
              </>
            )}
            <text
              x={rx + po.w / 2}
              y={ry + po.h / 2 + 1.5}
              textAnchor="middle"
              fontSize={3.8}
              fontFamily="ui-monospace, monospace"
              fill="#0369a1"
            >
              {po.opening.label || po.opening.type.toUpperCase()}
            </text>
          </g>
        );
      })}

      {/* Projected Kitchen Cabinets, Appliances & Fixtures */}
      {data.elements.map((pe) => {
        const el = pe.element;
        const rx = padLeft + pe.x;
        const ry = toSvgY(pe.bottom + pe.h);
        const rw = pe.w;
        const rh = pe.h;
        const isSelected = selection?.kind === 'element' && selection.id === el.id;

        if (pe.isReturnProfile) {
          return (
            <rect
              key={`ret-${el.id}`}
              x={rx}
              y={ry}
              width={rw}
              height={rh}
              fill="#f1f5f9"
              fillOpacity={0.55}
              stroke="#94a3b8"
              strokeWidth={0.55}
              strokeDasharray="2.5 1.5"
            />
          );
        }

        const isCabinet =
          el.category === 'base_cabinet' ||
          el.category === 'upper_cabinet' ||
          el.category === 'tall_cabinet' ||
          el.category === 'corner_cabinet' ||
          el.category === 'island';

        // Pure countertop slab (no carcass, no toe-kick)
        if (isCountertopOnlyElement(el)) {
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={Math.max(1.2, rh)}
                fill="#78716c"
                stroke={isSelected ? '#d97706' : '#1e293b'}
                strokeWidth={isSelected ? 1.1 : 0.55}
              />
            </g>
          );
        }

        // Floating open shelf (solid wood plank, no doors/pulls)
        if (isFloatingShelfElement(el)) {
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={Math.max(1.2, rh)}
                fill="#e7d7bf"
                stroke={isSelected ? '#d97706' : '#785a38'}
                strokeWidth={isSelected ? 1.1 : 0.65}
              />
            </g>
          );
        }

        // Crisp architectural silhouettes for seating (bar stools, dining chairs, dining benches)
        if (el.category === 'seating') {
          if (el.type === 'dining_chair') {
            const seatH = 1.8;
            const seatTopY = ry + Math.max(8, rh - 18);
            const legInset = Math.min(2.5, rw * 0.16);
            return (
              <g
                key={el.id}
                onClick={(e) => {
                  if (pinMode) return;
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                }}
                className="cursor-pointer"
              >
                {/* Backrest */}
                <rect
                  x={rx + legInset}
                  y={ry}
                  width={Math.max(4, rw - legInset * 2)}
                  height={Math.max(4, seatTopY - ry)}
                  rx={1}
                  fill="#f5efe6"
                  stroke={isSelected ? '#d97706' : '#44403c'}
                  strokeWidth={isSelected ? 1.1 : 0.7}
                />
                {/* Seat */}
                <rect
                  x={rx + 0.8}
                  y={seatTopY}
                  width={Math.max(4, rw - 1.6)}
                  height={seatH}
                  rx={0.8}
                  fill="#faf5ee"
                  stroke={isSelected ? '#d97706' : '#334155'}
                  strokeWidth={isSelected ? 1.1 : 0.75}
                />
                {/* Legs */}
                <line
                  x1={rx + legInset}
                  y1={seatTopY + seatH}
                  x2={rx + legInset * 0.75}
                  y2={ry + rh}
                  stroke={isSelected ? '#d97706' : '#475569'}
                  strokeWidth={0.95}
                />
                <line
                  x1={rx + rw - legInset}
                  y1={seatTopY + seatH}
                  x2={rx + rw - legInset * 0.75}
                  y2={ry + rh}
                  stroke={isSelected ? '#d97706' : '#475569'}
                  strokeWidth={0.95}
                />
              </g>
            );
          }

          if (el.type === 'dining_bench') {
            const plankH = 2.0;
            const legInset = Math.min(4.5, rw * 0.12);
            return (
              <g
                key={el.id}
                onClick={(e) => {
                  if (pinMode) return;
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                }}
                className="cursor-pointer"
              >
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={plankH}
                  rx={0.6}
                  fill="#e7d7bf"
                  stroke={isSelected ? '#d97706' : '#44403c'}
                  strokeWidth={isSelected ? 1.1 : 0.75}
                />
                <line
                  x1={rx + legInset}
                  y1={ry + plankH}
                  x2={rx + legInset - 1}
                  y2={ry + rh}
                  stroke={isSelected ? '#d97706' : '#44403c'}
                  strokeWidth={1.1}
                />
                <line
                  x1={rx + rw - legInset}
                  y1={ry + plankH}
                  x2={rx + rw - legInset + 1}
                  y2={ry + rh}
                  stroke={isSelected ? '#d97706' : '#44403c'}
                  strokeWidth={1.1}
                />
              </g>
            );
          }

          const seatY = ry;
          const seatH = 2.4;
          const footY = ry + rh - 7;
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              {/* Legs */}
              <line
                x1={rx + 3}
                y1={seatY + seatH}
                x2={rx + 1.5}
                y2={ry + rh}
                stroke={isSelected ? '#d97706' : '#475569'}
                strokeWidth={0.9}
              />
              <line
                x1={rx + rw - 3}
                y1={seatY + seatH}
                x2={rx + rw - 1.5}
                y2={ry + rh}
                stroke={isSelected ? '#d97706' : '#475569'}
                strokeWidth={0.9}
              />
              {/* Footrest rung */}
              <line
                x1={rx + 2}
                y1={footY}
                x2={rx + rw - 2}
                y2={footY}
                stroke="#64748b"
                strokeWidth={0.65}
              />
              {/* Seat cushion */}
              <rect
                x={rx + 1}
                y={seatY}
                width={Math.max(4, rw - 2)}
                height={seatH}
                rx={1}
                fill="#ffffff"
                stroke={isSelected ? '#d97706' : '#334155'}
                strokeWidth={isSelected ? 1.1 : 0.75}
              />
            </g>
          );
        }

        // Closet & Dressing Room Architectural Elevation Graphics (matches 3D proportions!)
        if (el.category === 'closet' || el.type === 'closet_bench') {
          const strokeCol = isSelected ? '#d97706' : '#57422d';
          const sw = isSelected ? 1.25 : 0.75;

          // Full-length Mirror
          if (el.type === 'full_mirror') {
            return (
              <g
                key={el.id}
                onClick={(e) => {
                  if (pinMode) return;
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                }}
                className="cursor-pointer"
              >
                <rect x={rx} y={ry} width={rw} height={rh} fill="#334155" stroke={strokeCol} strokeWidth={sw} />
                <rect
                  x={rx + 1}
                  y={ry + 1}
                  width={Math.max(2, rw - 2)}
                  height={Math.max(4, rh - 2)}
                  fill="#e0f2fe"
                  stroke="#0284c7"
                  strokeWidth={0.45}
                />
                <line
                  x1={rx + rw * 0.25}
                  y1={ry + rh * 0.24}
                  x2={rx + rw * 0.6}
                  y2={ry + rh * 0.14}
                  stroke="#38bdf8"
                  strokeWidth={0.5}
                />
                <line
                  x1={rx + rw * 0.35}
                  y1={ry + rh * 0.3}
                  x2={rx + rw * 0.68}
                  y2={ry + rh * 0.21}
                  stroke="#38bdf8"
                  strokeWidth={0.4}
                />
                <text
                  x={rx + rw / 2}
                  y={ry + rh - 2.5}
                  textAnchor="middle"
                  fontSize={3}
                  fontFamily="ui-monospace, monospace"
                  fontWeight={700}
                  fill="#0369a1"
                >
                  {el.code}
                </text>
              </g>
            );
          }

          // Upholstered Dressing Bench / Ottoman
          if (el.type === 'closet_bench') {
            const cushH = Math.min(5.5, rh * 0.38);
            const legH = Math.max(4, rh - cushH);
            return (
              <g
                key={el.id}
                onClick={(e) => {
                  if (pinMode) return;
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                }}
                className="cursor-pointer"
              >
                <rect x={rx + 2} y={ry + cushH} width={1.4} height={legH} fill="#64748b" />
                <rect x={rx + rw - 3.4} y={ry + cushH} width={1.4} height={legH} fill="#64748b" />
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={cushH}
                  rx={1}
                  fill="#f5efe6"
                  stroke={strokeCol}
                  strokeWidth={sw}
                />
                <text
                  x={rx + rw / 2}
                  y={ry + cushH / 2 + 1.1}
                  textAnchor="middle"
                  fontSize={2.9}
                  fontFamily="ui-monospace, monospace"
                  fontWeight={700}
                  fill="#57534e"
                >
                  {el.code}
                </text>
              </g>
            );
          }

          // Dressing Vanity Desk + Tabletop Mirror
          if (el.type === 'vanity_desk') {
            const topH = 1.4;
            const apronH = 5.2;
            const legH = Math.max(6, rh - topH);
            return (
              <g
                key={el.id}
                onClick={(e) => {
                  if (pinMode) return;
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                }}
                className="cursor-pointer"
              >
                {/* Mirror above tabletop */}
                <rect
                  x={rx + rw * 0.2}
                  y={ry - 24}
                  width={rw * 0.6}
                  height={22}
                  fill="#e0f2fe"
                  stroke="#475569"
                  strokeWidth={0.65}
                />
                {/* Legs */}
                <rect x={rx + 1.5} y={ry + topH} width={1.4} height={legH} fill="#e7d7bf" stroke="#785a38" strokeWidth={0.45} />
                <rect x={rx + rw - 2.9} y={ry + topH} width={1.4} height={legH} fill="#e7d7bf" stroke="#785a38" strokeWidth={0.45} />
                {/* Tabletop */}
                <rect x={rx} y={ry} width={rw} height={topH} fill="#e2e8f0" stroke={strokeCol} strokeWidth={sw} />
                {/* Apron + 2 drawers */}
                <rect x={rx + 1.5} y={ry + topH} width={Math.max(4, rw - 3)} height={apronH} fill="#fef3c7" stroke={strokeCol} strokeWidth={0.6} />
                {[0, 1].map((di) => {
                  const dw = (rw - 5) / 2;
                  const dx = rx + 2 + di * (dw + 1);
                  return (
                    <g key={di}>
                      <rect x={dx} y={ry + topH + 0.7} width={Math.max(2, dw)} height={apronH - 1.4} fill="#ffffff" stroke="#785a38" strokeWidth={0.45} />
                      <line x1={dx + dw / 2 - 1.5} y1={ry + topH + apronH / 2} x2={dx + dw / 2 + 1.5} y2={ry + topH + apronH / 2} stroke="#334155" strokeWidth={0.75} />
                    </g>
                  );
                })}
              </g>
            );
          }

          // Glass-Top Valet Closet Island
          if (el.type === 'closet_island') {
            const cToeH = pe.bottom === 0 ? 3.5 : 0;
            const trayH = 3.5;
            const drawerZoneH = Math.max(8, rh - cToeH - trayH - 1);
            const drawerCount = Math.max(2, Math.min(4, el.drawers || 3));
            const spans = computeFrontSegments(drawerZoneH, drawerCount, el.drawerHeights);
            let curY = ry + trayH + 0.8;
            return (
              <g
                key={el.id}
                onClick={(e) => {
                  if (pinMode) return;
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                }}
                className="cursor-pointer"
              >
                <rect x={rx} y={ry} width={rw} height={rh} fill="#f5ebe0" stroke={strokeCol} strokeWidth={sw} />
                {/* Glass jewelry tray top */}
                <rect x={rx + 0.5} y={ry + 0.5} width={Math.max(4, rw - 1)} height={trayH} fill="#e0f2fe" fillOpacity={0.75} stroke="#0284c7" strokeWidth={0.5} />
                {spans.map((dh, di) => {
                  const dy = curY;
                  curY += dh;
                  return (
                    <g key={di}>
                      <rect x={rx + 1.2} y={dy + 0.5} width={Math.max(4, rw - 2.4)} height={Math.max(2, dh - 1)} fill="#ffffff" stroke="#785a38" strokeWidth={0.5} />
                      <line x1={rx + rw / 2 - 2.5} y1={dy + dh / 2} x2={rx + rw / 2 + 2.5} y2={dy + dh / 2} stroke="#334155" strokeWidth={0.8} />
                    </g>
                  );
                })}
                {cToeH > 0 && (
                  <rect x={rx + 0.5} y={ry + rh - cToeH} width={Math.max(2, rw - 1)} height={cToeH} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.4} />
                )}
                <text x={rx + rw / 2} y={ry + trayH - 0.8} textAnchor="middle" fontSize={2.8} fontFamily="ui-monospace, monospace" fontWeight={700} fill="#0369a1">
                  {el.code}
                </text>
              </g>
            );
          }

          // Built-in Wardrobe Towers: Double-Hang, Single-Hang, Drawer+Shelf Tower, Shoe Tower, Open Shelves, Hamper
          const panelT = 0.85;
          const cToeH = pe.bottom === 0 && rh >= 18 ? 3.5 : 0;
          const boxH = Math.max(10, rh - cToeH);
          const innerX = rx + panelT;
          const innerW = Math.max(4, rw - panelT * 2);
          const boxTopY = ry + panelT;
          const boxBotY = ry + boxH - panelT;

          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              {/* Outer millwork carcass */}
              <rect x={rx} y={ry} width={rw} height={rh} fill="#ead9c0" stroke={strokeCol} strokeWidth={sw} />
              {/* Warm open interior bay */}
              <rect
                x={innerX}
                y={boxTopY}
                width={innerW}
                height={Math.max(4, boxBotY - boxTopY)}
                fill="#fdf9f1"
                stroke="#b89b74"
                strokeWidth={0.4}
              />
              {/* Recessed toe-kick */}
              {cToeH > 0 && (
                <rect
                  x={rx + 0.4}
                  y={ry + rh - cToeH}
                  width={Math.max(2, rw - 0.8)}
                  height={cToeH}
                  fill="#cbb89d"
                  stroke="#785a38"
                  strokeWidth={0.45}
                />
              )}

              {/* Optional interior LED top strip */}
              {el.interiorLight && (
                <line
                  x1={innerX + 1.2}
                  y1={boxTopY + 0.7}
                  x2={innerX + innerW - 1.2}
                  y2={boxTopY + 0.7}
                  stroke="#f59e0b"
                  strokeWidth={0.7}
                />
              )}

              {/* Double-Hang & Single-Hang: Top Shelf + Metallic Hanging Rod + End Flanges */}
              {(el.type === 'closet_double_hang' || el.type === 'closet_single_hang') && (() => {
                const rodFracs = el.type === 'closet_double_hang' ? [0.86, 0.44] : [0.84];
                return rodFracs.map((frac, ri) => {
                  const rodY = ry + boxH * (1 - frac);
                  const shelfY = Math.max(boxTopY + 1, rodY - 2.2);
                  return (
                    <g key={ri} pointerEvents="none">
                      {/* Shelf directly above rod */}
                      <rect
                        x={innerX}
                        y={shelfY - 0.45}
                        width={innerW}
                        height={0.9}
                        fill="#e2cca9"
                        stroke="#785a38"
                        strokeWidth={0.45}
                      />
                      {/* Hanging rod + end brackets */}
                      <line
                        x1={innerX + 0.8}
                        y1={rodY}
                        x2={innerX + innerW - 0.8}
                        y2={rodY}
                        stroke="#475569"
                        strokeWidth={1.15}
                      />
                      <circle cx={innerX + 0.9} cy={rodY} r={0.85} fill="#475569" />
                      <circle cx={innerX + innerW - 0.9} cy={rodY} r={0.85} fill="#475569" />
                      {/* Subtle architectural garment hang-zone dashed lines */}
                      <line
                        x1={innerX + innerW * 0.25}
                        y1={rodY + 1.5}
                        x2={innerX + innerW * 0.25}
                        y2={Math.min(boxBotY - 2, rodY + (el.type === 'closet_double_hang' ? 28 : 48))}
                        stroke="#cbd5e1"
                        strokeWidth={0.35}
                        strokeDasharray="1.8 1.8"
                      />
                      <line
                        x1={innerX + innerW * 0.75}
                        y1={rodY + 1.5}
                        x2={innerX + innerW * 0.75}
                        y2={Math.min(boxBotY - 2, rodY + (el.type === 'closet_double_hang' ? 28 : 48))}
                        stroke="#cbd5e1"
                        strokeWidth={0.35}
                        strokeDasharray="1.8 1.8"
                      />
                    </g>
                  );
                });
              })()}

              {/* Drawer & Open-Shelf Tower (matches 3D: lower drawer bank + counter deck + upper open shelves!) */}
              {el.type === 'closet_drawer_tower' && (() => {
                const drawerZoneH = Math.min(boxH * 0.46, 36);
                const drawerCount = Math.max(2, Math.min(6, el.drawers || 4));
                const deckY = boxBotY - drawerZoneH;
                const spans = computeFrontSegments(drawerZoneH, drawerCount, el.drawerHeights);
                let curY = deckY;
                const shelfCount = el.interiorConfig?.shelves ?? 3;
                const upperH = deckY - boxTopY;

                return (
                  <g pointerEvents="none">
                    {/* Upper open shelves */}
                    {Array.from({ length: shelfCount }).map((_, si) => {
                      const sy = boxTopY + (upperH * (si + 1)) / (shelfCount + 1);
                      return (
                        <rect
                          key={`sh-${si}`}
                          x={innerX}
                          y={sy - 0.45}
                          width={innerW}
                          height={0.9}
                          fill="#e2cca9"
                          stroke="#785a38"
                          strokeWidth={0.45}
                        />
                      );
                    })}
                    {/* Thick counter/deck shelf separating drawers & open shelves */}
                    <rect
                      x={innerX}
                      y={deckY - 0.9}
                      width={innerW}
                      height={1.1}
                      fill="#d6ba90"
                      stroke="#57422d"
                      strokeWidth={0.55}
                    />
                    {/* Lower drawer stack with shaker inset & horizontal pulls */}
                    {spans.map((dh, di) => {
                      const dy = curY;
                      curY += dh;
                      return (
                        <g key={`drw-${di}`}>
                          <rect
                            x={innerX + 0.5}
                            y={dy + 0.45}
                            width={Math.max(2, innerW - 1)}
                            height={Math.max(2, dh - 0.9)}
                            fill="#ffffff"
                            stroke="#57422d"
                            strokeWidth={0.5}
                          />
                          {dh >= 5.5 && innerW >= 8 && (
                            <rect
                              x={innerX + 1.5}
                              y={dy + 1.35}
                              width={Math.max(2, innerW - 3)}
                              height={Math.max(1.5, dh - 2.7)}
                              fill="none"
                              stroke="#cbd5e1"
                              strokeWidth={0.35}
                            />
                          )}
                          <line
                            x1={innerX + innerW / 2 - Math.min(3, innerW * 0.16)}
                            y1={dy + dh / 2}
                            x2={innerX + innerW / 2 + Math.min(3, innerW * 0.16)}
                            y2={dy + dh / 2}
                            stroke="#334155"
                            strokeWidth={0.85}
                          />
                        </g>
                      );
                    })}
                  </g>
                );
              })()}

              {/* Open Sweater & Handbag Shelf Tower */}
              {el.type === 'closet_shelves' && (() => {
                const shelfCount = el.interiorConfig?.shelves ?? 6;
                const availH = boxBotY - boxTopY;
                return (
                  <g pointerEvents="none">
                    {Array.from({ length: shelfCount }).map((_, si) => {
                      const sy = boxTopY + (availH * (si + 1)) / (shelfCount + 1);
                      return (
                        <rect
                          key={si}
                          x={innerX}
                          y={sy - 0.45}
                          width={innerW}
                          height={0.9}
                          fill="#e2cca9"
                          stroke="#785a38"
                          strokeWidth={0.45}
                        />
                      );
                    })}
                  </g>
                );
              })()}

              {/* Angled Shoe Display Tower (7 tilted shelves with front heel-stop bar) */}
              {el.type === 'closet_shoe_tower' && (() => {
                const count = el.interiorConfig?.shelves ?? 7;
                const startY = boxTopY + 5;
                const spanY = Math.max(8, boxBotY - startY - 4);
                return (
                  <g pointerEvents="none">
                    {Array.from({ length: count }).map((_, si) => {
                      const sy = startY + (spanY * si) / Math.max(1, count - 1);
                      return (
                        <g key={si}>
                          <rect
                            x={innerX}
                            y={sy - 1.1}
                            width={innerW}
                            height={1.4}
                            fill="#e7d7bf"
                            stroke="#8c6d46"
                            strokeWidth={0.35}
                          />
                          <line
                            x1={innerX}
                            y1={sy + 0.3}
                            x2={innerX + innerW}
                            y2={sy + 0.3}
                            stroke="#475569"
                            strokeWidth={0.7}
                          />
                        </g>
                      );
                    })}
                  </g>
                );
              })()}

              {/* Tilt-Out Laundry Hamper Tower */}
              {el.type === 'closet_hamper' && (() => {
                const hamperH = Math.min(boxH * 0.38, 28);
                const deckY = boxBotY - hamperH;
                const upperH = deckY - boxTopY;
                return (
                  <g pointerEvents="none">
                    {Array.from({ length: 4 }).map((_, si) => {
                      const sy = boxTopY + (upperH * (si + 1)) / 5;
                      return (
                        <rect
                          key={si}
                          x={innerX}
                          y={sy - 0.45}
                          width={innerW}
                          height={0.9}
                          fill="#e2cca9"
                          stroke="#785a38"
                          strokeWidth={0.45}
                        />
                      );
                    })}
                    <rect
                      x={innerX + 0.5}
                      y={deckY + 0.5}
                      width={Math.max(2, innerW - 1)}
                      height={Math.max(4, hamperH - 1)}
                      fill="#ffffff"
                      stroke="#57422d"
                      strokeWidth={0.55}
                    />
                    {/* Tilt-out hinge dashed V + top pull */}
                    <polyline
                      points={`${innerX + 1},${boxBotY - 0.5} ${innerX + innerW / 2},${deckY + 1} ${innerX + innerW - 1},${boxBotY - 0.5}`}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={0.35}
                      strokeDasharray="1.5 1.5"
                    />
                    <line
                      x1={innerX + innerW / 2 - 2.5}
                      y1={deckY + 2.6}
                      x2={innerX + innerW / 2 + 2.5}
                      y2={deckY + 2.6}
                      stroke="#334155"
                      strokeWidth={0.85}
                    />
                  </g>
                );
              })()}

              {/* Crisp Unit Tag Code (tucked neatly at top inside bay so it never obscures drawers/cubbies) */}
              <text
                x={rx + rw / 2}
                y={boxTopY + 4.4}
                textAnchor="middle"
                fontSize={3.1}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill={isSelected ? '#b45309' : '#78350f'}
                pointerEvents="none"
              >
                {el.code}
              </text>
            </g>
          );
        }

        // Exterior Landscaping, Structures & Outdoor Living Elevation Silhouettes
        if (
          el.category === 'hardscape' ||
          el.category === 'structure' ||
          el.category === 'landscape' ||
          el.category === 'outdoor'
        ) {
          const extFill =
            el.category === 'landscape'
              ? '#bbf7d0'
              : el.type === 'pergola'
                ? '#fed7aa'
                : el.type === 'swimming_pool' || el.type === 'hot_tub'
                  ? '#bae6fd'
                  : '#e7e5e4';
          const extStroke =
            el.category === 'landscape'
              ? '#15803d'
              : el.type === 'pergola'
                ? '#9a3412'
                : '#57534e';
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              {el.type === 'tree_canopy' ? (
                <>
                  <rect
                    x={rx + rw / 2 - 2}
                    y={ry + rh * 0.45}
                    width={4}
                    height={rh * 0.55}
                    fill="#92400e"
                  />
                  <ellipse
                    cx={rx + rw / 2}
                    cy={ry + rh * 0.34}
                    rx={rw * 0.46}
                    ry={rh * 0.32}
                    fill="#86efac"
                    fillOpacity={0.75}
                    stroke={isSelected ? '#d97706' : '#15803d'}
                    strokeWidth={0.8}
                  />
                </>
              ) : (
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={Math.max(1.5, rh)}
                  fill={extFill}
                  fillOpacity={el.type === 'pergola' ? 0.25 : 0.85}
                  stroke={isSelected ? '#d97706' : extStroke}
                  strokeWidth={isSelected ? 1.25 : 0.75}
                />
              )}
              <text
                x={rx + rw / 2}
                y={ry + rh / 2 + 1.2}
                textAnchor="middle"
                fontSize={3.2}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill={isSelected ? '#b45309' : '#1e293b'}
              >
                {el.code}
              </text>
            </g>
          );
        }

        // Custom 3D Appliance silhouette
        if (el.type === 'custom_appliance') {
          const preset = el.customModel?.preset ?? 'generic_box';
          const hasMesh = Boolean(el.customModel?.url || el.customModel?.dataUrl);
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                rx={1}
                fill="#ede9fe"
                stroke={isSelected ? '#d97706' : '#4f46e5'}
                strokeWidth={isSelected ? 1.2 : 0.75}
              />
              {(preset === 'toaster_oven' || preset === 'steam_oven' || preset === 'builtin_coffee') && (
                <rect
                  x={rx + rw * 0.12}
                  y={ry + rh * 0.22}
                  width={rw * 0.76}
                  height={rh * 0.56}
                  rx={0.8}
                  fill="#cbd5e1"
                  stroke="#475569"
                  strokeWidth={0.45}
                />
              )}
              {preset === 'espresso_machine' && (
                <>
                  <rect
                    x={rx + rw * 0.12}
                    y={ry + rh * 0.78}
                    width={rw * 0.76}
                    height={rh * 0.22}
                    fill="#cbd5e1"
                    stroke="#64748b"
                    strokeWidth={0.4}
                  />
                  <line
                    x1={rx + rw * 0.25}
                    y1={ry + rh * 0.36}
                    x2={rx + rw * 0.75}
                    y2={ry + rh * 0.36}
                    stroke="#4f46e5"
                    strokeWidth={0.55}
                  />
                </>
              )}
              <text
                x={rx + rw / 2}
                y={ry + rh / 2 + 1.2}
                textAnchor="middle"
                fontSize={Math.min(3.8, Math.max(2.4, rw * 0.2))}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill={isSelected ? '#b45309' : '#3730a3'}
              >
                {el.code}
              </text>
              {hasMesh && (
                <text
                  x={rx + rw - 1.2}
                  y={ry + 3.4}
                  textAnchor="end"
                  fontSize={2.4}
                  fontFamily="ui-monospace, monospace"
                  fontWeight={700}
                  fill="#4f46e5"
                >
                  3D
                </text>
              )}
            </g>
          );
        }

        // Dining Tables (Rectangular 4-leg or Round Pedestal silhouette)
        if (el.category === 'furniture') {
          const topH = 1.8;
          const apronH = 2.6;
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              {/* Tabletop slab */}
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={topH}
                rx={0.5}
                fill="#e7d7bf"
                stroke={isSelected ? '#d97706' : '#44403c'}
                strokeWidth={isSelected ? 1.15 : 0.8}
              />
              {el.type === 'round_table' ? (
                <>
                  {/* Central pedestal column & plinth */}
                  <rect
                    x={rx + rw / 2 - Math.min(3.5, rw * 0.1)}
                    y={ry + topH}
                    width={Math.min(7, rw * 0.2)}
                    height={Math.max(4, rh - topH - 2)}
                    fill="#dfd0ba"
                    stroke={isSelected ? '#d97706' : '#57534e'}
                    strokeWidth={0.7}
                  />
                  <rect
                    x={rx + rw / 2 - Math.min(10, rw * 0.28)}
                    y={ry + rh - 2}
                    width={Math.min(20, rw * 0.56)}
                    height={2}
                    fill="#d6c5ad"
                    stroke={isSelected ? '#d97706' : '#44403c'}
                    strokeWidth={0.7}
                  />
                </>
              ) : (
                <>
                  {/* Apron rail */}
                  <rect
                    x={rx + 3.5}
                    y={ry + topH}
                    width={Math.max(4, rw - 7)}
                    height={apronH}
                    fill="#f5efe6"
                    stroke={isSelected ? '#d97706' : '#57534e'}
                    strokeWidth={0.55}
                  />
                  {/* Left & right tapered legs */}
                  <rect
                    x={rx + 3}
                    y={ry + topH}
                    width={2.2}
                    height={Math.max(4, rh - topH)}
                    fill="#dfd0ba"
                    stroke={isSelected ? '#d97706' : '#44403c'}
                    strokeWidth={0.65}
                  />
                  <rect
                    x={rx + rw - 5.2}
                    y={ry + topH}
                    width={2.2}
                    height={Math.max(4, rh - topH)}
                    fill="#dfd0ba"
                    stroke={isSelected ? '#d97706' : '#44403c'}
                    strokeWidth={0.65}
                  />
                </>
              )}
            </g>
          );
        }

        // Blank filler / fascia / end panel (clean finished surface, no doors/pulls/toe-kick)
        if (isBlankPanelElement(el)) {
          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={Math.max(1.2, rh)}
                fill="#f8fafc"
                stroke={isSelected ? '#d97706' : '#1e293b'}
                strokeWidth={isSelected ? 1.2 : 0.7}
              />
              {rw >= 10 && rh >= 4 && (
                <text
                  x={rx + rw / 2}
                  y={ry + rh / 2 + 1.2}
                  textAnchor="middle"
                  fontSize={Math.min(3.2, rh * 0.55)}
                  fontFamily="ui-monospace, monospace"
                  fill="#64748b"
                  pointerEvents="none"
                >
                  {el.code}
                </text>
              )}
            </g>
          );
        }

        const faceCfg = pe.faceConfig;
        const isBackFace = pe.face === 'back';
        const hasBuiltInFronts =
          isCabinet ||
          (el.countertop && (faceCfg.doors > 0 || faceCfg.drawers > 0));
        const showCabinets = hasBuiltInFronts && faceCfg.style === 'cabinets';
        const showPlainPanel = isCabinet && faceCfg.style === 'plain_panel';
        const showWainscoting = isCabinet && faceCfg.style === 'wainscoting';
        const showOpenShelving = isCabinet && faceCfg.style === 'open_shelving';

        const hasToeKick =
          (el.category === 'base_cabinet' ||
            el.category === 'tall_cabinet' ||
            el.category === 'corner_cabinet' ||
            el.category === 'island' ||
            el.type === 'cooktop' ||
            el.type === 'microwave_drawer') &&
          pe.bottom === 0;
        const toeH = hasToeKick ? 4 : 0;
        const ctH = el.countertop ? 1.5 : 0;
        const cooktopApronH = el.type === 'cooktop' ? 4 : 0;
        const bodyY = ry + ctH + cooktopApronH;
        const bodyH = Math.max(4, rh - ctH - cooktopApronH - toeH);

        // Countertop spans left/right overhangs on islands
        const ctLeft =
          el.category === 'island'
            ? rx - (isBackFace ? (el.overhang?.right ?? 0) : (el.overhang?.left ?? 0))
            : rx - 0.5;
        const ctWidth =
          el.category === 'island'
            ? rw + (el.overhang?.left ?? 0) + (el.overhang?.right ?? 0)
            : rw + 1;
        const backOverhangDepth = isBackFace ? (el.overhang?.back ?? 0) : 0;

        // Retractable Pocket-Door Cabinet Elevation (shows open interior coffee-bar/pantry or closed pocket doors)
        if (el.doorMechanism === 'pocket' && !isBackFace && el.doors > 0) {
          const ic = el.interiorConfig;
          const isTallCab = el.category === 'tall_cabinet' || rh >= 60;
          const rawBridgeH = ic?.upperBridgeHeight ?? 0;
          const bridgeH = rawBridgeH >= 4 ? Math.min(bodyH * 0.42, rawBridgeH) : 0;
          const bayY = bodyY + bridgeH;
          const bayH = Math.max(8, bodyH - bridgeH);
          const slotW = Math.min(2.6, rw * 0.085);
          const innerX = rx + slotW + 0.7;
          const innerW = Math.max(6, rw - (slotW + 0.7) * 2);
          const defaultCounterIn = isTallCab && pe.bottom === 0 ? 34 : 0;
          const counterIn = ic?.counterHeight !== undefined ? ic.counterHeight : defaultCounterIn;
          const shelfCount = ic?.shelves !== undefined ? ic.shelves : isTallCab ? 2 : 1;
          const rolloutCount =
            ic?.rolloutDrawers !== undefined ? ic.rolloutDrawers : isTallCab && counterIn > 0 ? 4 : 0;
          const rolloutCols = ic?.rolloutColumns ?? 1;

          return (
            <g
              key={el.id}
              onClick={(e) => {
                if (pinMode) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              className="cursor-pointer"
            >
              {/* Outer carcass */}
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                fill="#f8fafc"
                stroke={isSelected ? '#d97706' : '#1e293b'}
                strokeWidth={isSelected ? 1.3 : 0.75}
              />
              {/* Toe-kick */}
              {toeH > 0 && (
                <rect
                  x={rx}
                  y={ry + rh - toeH}
                  width={rw}
                  height={toeH}
                  fill="#cbd5e1"
                  stroke="#64748b"
                  strokeWidth={0.45}
                />
              )}
              {/* Optional closed upper bridge section */}
              {bridgeH > 0 && (
                <g>
                  <rect
                    x={rx + 0.8}
                    y={bodyY + 0.8}
                    width={Math.max(4, rw / 2 - 1.2)}
                    height={Math.max(3, bridgeH - 1.6)}
                    fill="#ffffff"
                    stroke="#475569"
                    strokeWidth={0.5}
                  />
                  <rect
                    x={rx + rw / 2 + 0.4}
                    y={bodyY + 0.8}
                    width={Math.max(4, rw / 2 - 1.2)}
                    height={Math.max(3, bridgeH - 1.6)}
                    fill="#ffffff"
                    stroke="#475569"
                    strokeWidth={0.5}
                  />
                </g>
              )}

              {el.doorsOpen ? (
                /* Open Pocket-Door Cutaway Interior */
                <g>
                  {/* Warm wood interior back */}
                  <rect
                    x={innerX}
                    y={bayY + 0.8}
                    width={innerW}
                    height={Math.max(4, bayH - 1.6)}
                    fill="#f5ebd8"
                    stroke="#a88b67"
                    strokeWidth={0.5}
                  />
                  {/* Left & right retracted pocket doors */}
                  <rect
                    x={rx + 0.6}
                    y={bayY + 0.8}
                    width={slotW}
                    height={Math.max(4, bayH - 1.6)}
                    fill="#cbd5e1"
                    stroke="#334155"
                    strokeWidth={0.55}
                  />
                  <rect
                    x={rx + rw - slotW - 0.6}
                    y={bayY + 0.8}
                    width={slotW}
                    height={Math.max(4, bayH - 1.6)}
                    fill="#cbd5e1"
                    stroke="#334155"
                    strokeWidth={0.55}
                  />
                  {/* Interior counter shelf + lower roll-out drawers + upper shelves */}
                  {(() => {
                    const bayBotSvgY = bayY + bayH - 0.8;
                    const bayTopSvgY = bayY + 0.8;
                    const counterSvgY =
                      counterIn > 0
                        ? Math.max(
                            bayTopSvgY + 12,
                            Math.min(bayBotSvgY - 6, ry + rh - counterIn)
                          )
                        : null;
                    const rolloutEls: React.ReactNode[] = [];
                    if (counterSvgY !== null && rolloutCount > 0) {
                      const zTop = counterSvgY + 1.5;
                      const zBot = bayBotSvgY - 0.8;
                      const zH = zBot - zTop;
                      if (zH > 5) {
                        const colW = (innerW - (rolloutCols === 2 ? 1.2 : 0)) / rolloutCols;
                        const rowGap = 0.8;
                        const rowH = Math.max(2, (zH - rowGap * rolloutCount) / rolloutCount);
                        for (let col = 0; col < rolloutCols; col++) {
                          const cx = innerX + col * (colW + 1.2) + 0.5;
                          const tw = Math.max(2, colW - 1);
                          for (let r = 0; r < rolloutCount; r++) {
                            const rTop = zTop + rowGap + r * (rowH + rowGap);
                            rolloutEls.push(
                              <g key={`ro-${col}-${r}`}>
                                <rect
                                  x={cx}
                                  y={rTop}
                                  width={tw}
                                  height={rowH}
                                  fill="#e7d7bf"
                                  stroke="#785a38"
                                  strokeWidth={0.45}
                                />
                                <rect
                                  x={cx + tw / 2 - Math.min(2.2, tw * 0.14)}
                                  y={rTop}
                                  width={Math.min(4.4, tw * 0.28)}
                                  height={Math.min(1.2, rowH * 0.35)}
                                  fill="#475569"
                                />
                              </g>
                            );
                          }
                        }
                      }
                    }
                    const shelfEls: React.ReactNode[] = [];
                    const upperBotY =
                      counterSvgY !== null
                        ? counterSvgY - Math.min(18, (counterSvgY - bayTopSvgY) * 0.44)
                        : bayBotSvgY - Math.min(16, bayH * 0.42);
                    const availH = upperBotY - bayTopSvgY;
                    if (shelfCount > 0 && availH > 4) {
                      for (let s = 0; s < shelfCount; s++) {
                        const frac = shelfCount === 1 ? 0.55 : (s + 0.6) / (shelfCount + 0.4);
                        const sy = bayTopSvgY + availH * frac;
                        shelfEls.push(
                          <rect
                            key={`sh-${s}`}
                            x={innerX}
                            y={sy}
                            width={innerW}
                            height={0.9}
                            fill="#d6bfa0"
                            stroke="#785a38"
                            strokeWidth={0.35}
                          />
                        );
                      }
                    }
                    return (
                      <>
                        {counterSvgY !== null && (
                          <rect
                            x={innerX}
                            y={counterSvgY}
                            width={innerW}
                            height={1.4}
                            fill="#d6bfa0"
                            stroke="#57534e"
                            strokeWidth={0.5}
                          />
                        )}
                        {rolloutEls}
                        {shelfEls}
                      </>
                    );
                  })()}
                </g>
              ) : (
                /* Closed Pocket Doors */
                <g>
                  {Array.from({ length: Math.min(2, el.doors) }).map((_, di) => {
                    const count = Math.min(2, el.doors);
                    const dw = (rw - 1.6) / count;
                    const dx = rx + 0.8 + di * dw;
                    return (
                      <rect
                        key={`pdc-${di}`}
                        x={dx + 0.3}
                        y={bayY + 0.8}
                        width={Math.max(4, dw - 0.6)}
                        height={Math.max(4, bayH - 1.6)}
                        fill="#ffffff"
                        stroke="#334155"
                        strokeWidth={0.55}
                      />
                    );
                  })}
                  {/* Dashed vertical pocket channel indicator lines */}
                  <line
                    x1={rx + slotW}
                    y1={bayY + 1}
                    x2={rx + slotW}
                    y2={bayY + bayH - 1}
                    stroke="#64748b"
                    strokeWidth={0.4}
                    strokeDasharray="2 1.5"
                  />
                  <line
                    x1={rx + rw - slotW}
                    y1={bayY + 1}
                    x2={rx + rw - slotW}
                    y2={bayY + bayH - 1}
                    stroke="#64748b"
                    strokeWidth={0.4}
                    strokeDasharray="2 1.5"
                  />
                </g>
              )}

              <text
                x={rx + rw / 2}
                y={ry + rh - toeH - 2}
                textAnchor="middle"
                fontSize={3}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill={isSelected ? '#b45309' : '#334155'}
              >
                {el.code} · PKT
              </text>
            </g>
          );
        }

        const fill =
          el.category === 'appliance'
            ? '#e2e8f0'
            : el.category === 'upper_cabinet'
              ? '#fffbeb'
              : el.category === 'island'
                ? '#fef3c7'
                : el.category === 'fixture'
                  ? '#bae6fd'
                  : '#f8fafc';

        return (
          <g
            key={el.id}
            onClick={(e) => {
              if (pinMode) return;
              e.stopPropagation();
              onSelect({ kind: 'element', id: el.id });
            }}
            className="cursor-pointer"
          >
            {/* Main Carcass */}
            <rect
              x={rx}
              y={ry}
              width={rw}
              height={rh}
              fill={fill}
              stroke={isSelected ? '#d97706' : '#1e293b'}
              strokeWidth={isSelected ? 1.3 : 0.75}
            />

            {/* Subtle overhang shadow band under seating-side countertop */}
            {backOverhangDepth >= 6 && (
              <rect
                x={rx + 0.5}
                y={bodyY}
                width={Math.max(2, rw - 1)}
                height={3.2}
                fill="#0f172a"
                fillOpacity={0.07}
                pointerEvents="none"
              />
            )}

            {/* Countertop Slab Profile */}
            {ctH > 0 && (
              <rect
                x={ctLeft}
                y={ry}
                width={ctWidth}
                height={ctH}
                fill="#78716c"
                stroke="#1e293b"
                strokeWidth={0.45}
              />
            )}

            {/* Cooktop Induction / Ventilation Clearance Apron */}
            {cooktopApronH > 0 && (
              <g pointerEvents="none">
                <rect
                  x={rx + 0.5}
                  y={ry + ctH}
                  width={Math.max(2, rw - 1)}
                  height={cooktopApronH}
                  fill="#cbd5e1"
                  stroke="#475569"
                  strokeWidth={0.45}
                />
                <line
                  x1={rx + 4}
                  y1={ry + ctH + cooktopApronH / 2}
                  x2={rx + rw - 4}
                  y2={ry + ctH + cooktopApronH / 2}
                  stroke="#64748b"
                  strokeWidth={0.5}
                  strokeDasharray="2 1.5"
                />
              </g>
            )}

            {/* Recessed Toe Kick */}
            {toeH > 0 && (
              <rect
                x={rx}
                y={ry + rh - toeH}
                width={rw}
                height={toeH}
                fill="#cbd5e1"
                stroke="#475569"
                strokeWidth={0.45}
              />
            )}

            {/* Plain Finished Back Panel (no doors, drawers, or pulls) */}
            {showPlainPanel && (
              <rect
                x={rx + 1}
                y={bodyY + 0.8}
                width={Math.max(2, rw - 2)}
                height={Math.max(2, bodyH - 1.6)}
                fill="none"
                stroke="#cbd5e1"
                strokeWidth={0.35}
                pointerEvents="none"
              />
            )}

            {/* Decorative Wainscoting / Shaker Back Panels (no pulls or swings) */}
            {showWainscoting &&
              Array.from({ length: Math.max(1, Math.min(faceCfg.panels ?? 3, 6)) }).map(
                (_, i, arr) => {
                  const pad = 2;
                  const gap = 2;
                  const panelW = (rw - pad * 2 - gap * (arr.length - 1)) / arr.length;
                  const px = rx + pad + i * (panelW + gap);
                  return (
                    <g key={i} pointerEvents="none">
                      <rect
                        x={px}
                        y={bodyY + 2.5}
                        width={Math.max(2, panelW)}
                        height={Math.max(4, bodyH - 5)}
                        fill="none"
                        stroke="#64748b"
                        strokeWidth={0.5}
                      />
                      <rect
                        x={px + 1.5}
                        y={bodyY + 4}
                        width={Math.max(1, panelW - 3)}
                        height={Math.max(2, bodyH - 8)}
                        fill="none"
                        stroke="#94a3b8"
                        strokeWidth={0.35}
                      />
                    </g>
                  );
                }
              )}

            {/* Open Shelving / Bookcase Back Face */}
            {showOpenShelving &&
              Array.from({ length: Math.max(1, Math.min(faceCfg.panels ?? 3, 6)) }).map(
                (_, i, arr) => {
                  const bayW = (rw - 2.4) / arr.length;
                  const bx = rx + 1.2 + i * bayW;
                  return (
                    <g key={i} pointerEvents="none">
                      <rect
                        x={bx + 0.4}
                        y={bodyY + 1.2}
                        width={Math.max(2, bayW - 0.8)}
                        height={Math.max(4, bodyH - 2.4)}
                        fill="#ffffff"
                        fillOpacity={0.65}
                        stroke="#64748b"
                        strokeWidth={0.5}
                      />
                      <line
                        x1={bx + 0.6}
                        y1={bodyY + bodyH * 0.36}
                        x2={bx + bayW - 0.6}
                        y2={bodyY + bodyH * 0.36}
                        stroke="#64748b"
                        strokeWidth={0.55}
                      />
                      <line
                        x1={bx + 0.6}
                        y1={bodyY + bodyH * 0.68}
                        x2={bx + bayW - 0.6}
                        y2={bodyY + bodyH * 0.68}
                        stroke="#64748b"
                        strokeWidth={0.55}
                      />
                    </g>
                  );
                }
              )}

            {/* Cabinet Drawers & Shaker Door Swing Lines (supports unequal drawerHeights & doorWidths) */}
            {showCabinets && faceCfg.drawers > 0 && faceCfg.doors === 0 && (() => {
              const drawerSpans = computeFrontSegments(
                bodyH,
                Math.min(faceCfg.drawers, 6),
                faceCfg.drawerHeights
              );
              let cursorY = bodyY;
              return drawerSpans.map((dh, i) => {
                const dy = cursorY;
                cursorY += dh;
                return (
                  <g key={i}>
                    <rect
                      x={rx + 1.2}
                      y={dy + 0.8}
                      width={Math.max(2, rw - 2.4)}
                      height={Math.max(2, dh - 1.6)}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={0.45}
                    />
                    {/* Drawer Pull */}
                    <line
                      x1={rx + rw / 2 - 2.5}
                      y1={dy + dh / 2}
                      x2={rx + rw / 2 + 2.5}
                      y2={dy + dh / 2}
                      stroke="#334155"
                      strokeWidth={0.8}
                    />
                  </g>
                );
              });
            })()}

            {showCabinets && faceCfg.doors > 0 && (() => {
              const topDrawerCount = faceCfg.drawers > 0 ? Math.min(faceCfg.drawers, 2) : 0;
              const customTopHeights =
                topDrawerCount > 0 && faceCfg.drawerHeights?.length
                  ? faceCfg.drawerHeights.slice(0, topDrawerCount)
                  : null;
              const topDrawerHeights = customTopHeights
                ? customTopHeights.map((h) => Math.max(3.5, Math.min(h, bodyH * 0.45)))
                : topDrawerCount > 0
                  ? Array.from({ length: topDrawerCount }, () => Math.min(5.5, (bodyH * 0.35) / topDrawerCount))
                  : [];
              const totalTopDrawerH = topDrawerHeights.reduce((a, b) => a + b, 0);
              const topOff = totalTopDrawerH > 0 ? totalTopDrawerH + 1.6 : 1.2;

              const doorSpans = computeFrontSegments(
                Math.max(4, rw - 2.4),
                Math.min(faceCfg.doors, 6),
                faceCfg.doorWidths
              );
              let drawerCursorY = bodyY + 0.8;
              let doorCursorX = rx + 1.2;

              return (
                <>
                  {/* Optional top drawer(s) above doors */}
                  {topDrawerHeights.map((dh, i) => {
                    const dy = drawerCursorY;
                    drawerCursorY += dh;
                    return (
                      <g key={`td-${i}`}>
                        <rect
                          x={rx + 1.2}
                          y={dy}
                          width={Math.max(2, rw - 2.4)}
                          height={Math.max(2, dh - 0.8)}
                          fill="none"
                          stroke="#64748b"
                          strokeWidth={0.45}
                        />
                        <line
                          x1={rx + rw / 2 - 2.5}
                          y1={dy + (dh - 0.8) / 2}
                          x2={rx + rw / 2 + 2.5}
                          y2={dy + (dh - 0.8) / 2}
                          stroke="#334155"
                          strokeWidth={0.75}
                        />
                      </g>
                    );
                  })}

                  {/* Doors (equal or custom unequal doorWidths + glass/reeded/mullion/open styles) */}
                  {doorSpans.map((doorW, i, arr) => {
                    const dx = doorCursorX;
                    doorCursorX += doorW;
                    const dy = bodyY + topOff;
                    const dh = Math.max(4, bodyH - topOff - 1.2);
                    const dStyle = faceCfg.doorStyle ?? 'shaker';
                    const hingeLeft =
                      arr.length >= 2 ? i % 2 === 0 : faceCfg.hingeSide !== 'right';
                    const apexX = hingeLeft ? dx + doorW : dx;
                    const hingeX = hingeLeft ? dx : dx + doorW;
                    const innerX = dx + 1.8;
                    const innerY = dy + 1.6;
                    const innerW = Math.max(1, doorW - 3.6);
                    const innerH = Math.max(2, dh - 3.2);
                    return (
                      <g key={`dr-${i}`}>
                        <rect
                          x={dx + 0.5}
                          y={dy}
                          width={Math.max(2, doorW - 1)}
                          height={dh}
                          fill={
                            dStyle === 'glass' || dStyle === 'mullion_glass'
                              ? '#e0f2fe'
                              : dStyle === 'reeded_glass'
                                ? '#eef6fa'
                                : 'none'
                          }
                          fillOpacity={dStyle === 'solid' || dStyle === 'shaker' ? 0 : 0.55}
                          stroke="#64748b"
                          strokeWidth={0.45}
                        />
                        {/* Glass / Reeded-glass / Mullion-glass interior detail */}
                        {(dStyle === 'glass' || dStyle === 'mullion_glass') && (
                          <>
                            <rect
                              x={innerX}
                              y={innerY}
                              width={innerW}
                              height={innerH}
                              fill="none"
                              stroke="#0284c7"
                              strokeWidth={0.35}
                            />
                            <line
                              x1={innerX + innerW * 0.2}
                              y1={innerY + innerH * 0.35}
                              x2={innerX + innerW * 0.45}
                              y2={innerY + innerH * 0.15}
                              stroke="#38bdf8"
                              strokeWidth={0.35}
                            />
                          </>
                        )}
                        {dStyle === 'mullion_glass' && (
                          <>
                            <line
                              x1={innerX + innerW / 2}
                              y1={innerY}
                              x2={innerX + innerW / 2}
                              y2={innerY + innerH}
                              stroke="#64748b"
                              strokeWidth={0.4}
                            />
                            <line
                              x1={innerX}
                              y1={innerY + innerH / 2}
                              x2={innerX + innerW}
                              y2={innerY + innerH / 2}
                              stroke="#64748b"
                              strokeWidth={0.4}
                            />
                          </>
                        )}
                        {dStyle === 'reeded_glass' && (
                          <>
                            <rect
                              x={innerX}
                              y={innerY}
                              width={innerW}
                              height={innerH}
                              fill="none"
                              stroke="#64748b"
                              strokeWidth={0.35}
                            />
                            {Array.from({ length: Math.max(3, Math.min(8, Math.floor(innerW / 1.8))) }).map(
                              (_, fi, farr) => {
                                const fx = innerX + ((fi + 1) / (farr.length + 1)) * innerW;
                                return (
                                  <line
                                    key={fi}
                                    x1={fx}
                                    y1={innerY}
                                    x2={fx}
                                    y2={innerY + innerH}
                                    stroke="#94a3b8"
                                    strokeWidth={0.3}
                                  />
                                );
                              }
                            )}
                          </>
                        )}
                        {dStyle === 'open' && (
                          <>
                            <line
                              x1={dx + 1}
                              y1={dy + dh * 0.34}
                              x2={dx + doorW - 1}
                              y2={dy + dh * 0.34}
                              stroke="#64748b"
                              strokeWidth={0.45}
                            />
                            <line
                              x1={dx + 1}
                              y1={dy + dh * 0.67}
                              x2={dx + doorW - 1}
                              y2={dy + dh * 0.67}
                              stroke="#64748b"
                              strokeWidth={0.45}
                            />
                          </>
                        )}
                        {dStyle !== 'open' && (
                          <polyline
                            points={`${hingeX},${dy} ${apexX},${dy + dh / 2} ${hingeX},${dy + dh}`}
                            fill="none"
                            stroke="#94a3b8"
                            strokeWidth={0.35}
                            strokeDasharray="1.5 1.5"
                          />
                        )}
                      </g>
                    );
                  })}
                </>
              );
            })()}

            {/* Range Oven Front Details */}
            {el.type === 'range' && (
              <>
                <rect x={rx + 2} y={ry + 1.5} width={rw - 4} height={4} fill="#334155" />
                <rect
                  x={rx + 3}
                  y={ry + 9}
                  width={rw - 6}
                  height={rh - 15}
                  rx={1}
                  fill="#cbd5e1"
                  stroke="#334155"
                  strokeWidth={0.6}
                />
                <line
                  x1={rx + 5}
                  y1={ry + 11.5}
                  x2={rx + rw - 5}
                  y2={ry + 11.5}
                  stroke="#0f172a"
                  strokeWidth={1.1}
                />
              </>
            )}

            {/* Chimney Range Hood Taper */}
            {el.type === 'range_hood' && (
              <polygon
                points={`${rx},${ry + rh} ${rx + rw},${ry + rh} ${rx + rw * 0.72},${ry + rh * 0.6} ${rx + rw * 0.72},${ry} ${rx + rw * 0.28},${ry} ${rx + rw * 0.28},${ry + rh * 0.6}`}
                fill="#cbd5e1"
                stroke="#334155"
                strokeWidth={0.75}
              />
            )}

            {/* Refrigerator French Doors + Bottom Freezer */}
            {el.type === 'refrigerator' && (
              <>
                <line
                  x1={rx + rw / 2}
                  y1={ry + 1}
                  x2={rx + rw / 2}
                  y2={ry + rh * 0.65}
                  stroke="#475569"
                  strokeWidth={0.6}
                />
                <line
                  x1={rx + 1}
                  y1={ry + rh * 0.65}
                  x2={rx + rw - 1}
                  y2={ry + rh * 0.65}
                  stroke="#475569"
                  strokeWidth={0.7}
                />
              </>
            )}

            {/* Code Label (+ subtle face finish label on island back elevation) */}
            <text
              x={rx + rw / 2}
              y={ry + rh / 2 + (isBackFace ? -0.5 : 1.5)}
              textAnchor="middle"
              fontSize={3.6}
              fontFamily="ui-monospace, monospace"
              fontWeight={700}
              fill={isSelected ? '#b45309' : '#0f172a'}
              pointerEvents="none"
            >
              {el.code}
            </text>
            {isBackFace && (
              <text
                x={rx + rw / 2}
                y={ry + rh / 2 + 4}
                textAnchor="middle"
                fontSize={2.6}
                fontFamily="ui-monospace, monospace"
                fill="#64748b"
                pointerEvents="none"
              >
                {faceCfg.style === 'plain_panel'
                  ? 'PLAIN FINISHED PANEL'
                  : faceCfg.style === 'wainscoting'
                    ? 'WAINSCOT PANEL'
                    : faceCfg.style === 'open_shelving'
                      ? 'OPEN SHELVING'
                      : `${faceCfg.doors}D / ${faceCfg.drawers}DRW BACK`}
              </text>
            )}
          </g>
        );
      })}

      {/* Projected MEP Items at exact AFF height */}
      {showMep &&
        data.mep.map((pm) => {
          const cx = padLeft + pm.x;
          const cy = toSvgY(pm.y);
          const color =
            pm.item.category === 'electrical'
              ? '#d97706'
              : pm.item.category === 'lighting'
                ? '#7c3aed'
                : pm.item.category === 'plumbing'
                  ? '#0284c7'
                  : '#dc2626';
          return (
            <g
              key={pm.item.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ kind: 'mep', id: pm.item.id });
              }}
              className="cursor-pointer"
            >
              <circle cx={cx} cy={cy} r={2.4} fill="#ffffff" stroke={color} strokeWidth={0.75} />
              <text
                x={cx}
                y={cy - 3.5}
                textAnchor="middle"
                fontSize={2.8}
                fontFamily="ui-monospace, monospace"
                fontWeight={700}
                fill={color}
              >
                {pm.item.label} (+{formatShortDim(pm.y, units)})
              </text>
            </g>
          );
        })}

      {/* Ground / Finished Floor Line */}
      <line
        x1={padLeft - 10}
        y1={toSvgY(0)}
        x2={padLeft + wallW + 10}
        y2={toSvgY(0)}
        stroke="#0f172a"
        strokeWidth={1.8}
      />

      {/* Compass Left / Right Orientation Callouts */}
      {!compact && data.target.orientation && (
        <g pointerEvents="none">
          <text
            x={padLeft}
            y={padTop - 6}
            textAnchor="start"
            fontSize={3.6}
            fontFamily="ui-monospace, monospace"
            fontWeight={700}
            fill="#64748b"
          >
            ← {data.target.orientation.left.toUpperCase()}
          </text>
          <text
            x={padLeft + wallW / 2}
            y={padTop - 6}
            textAnchor="middle"
            fontSize={3.4}
            fontFamily="ui-monospace, monospace"
            fill="#94a3b8"
          >
            LOOKING {data.target.orientation.looking.toUpperCase()}
          </text>
          <text
            x={padLeft + wallW}
            y={padTop - 6}
            textAnchor="end"
            fontSize={3.6}
            fontFamily="ui-monospace, monospace"
            fontWeight={700}
            fill="#64748b"
          >
            {data.target.orientation.right.toUpperCase()} →
          </text>
        </g>
      )}

      {/* Horizontal Dimension Chains */}
      {!compact && (
        <g pointerEvents="none">
          {/* Tier 1: Individual base cabinet widths */}
          {data.horizontalDimensions
            .filter((d) => d.tier === 1)
            .map((d, idx) => {
              const y = toSvgY(0) + 12;
              return (
                <g key={idx}>
                  <line
                    x1={padLeft + d.x1}
                    y1={y}
                    x2={padLeft + d.x2}
                    y2={y}
                    stroke="#64748b"
                    strokeWidth={0.45}
                  />
                  <line
                    x1={padLeft + d.x1}
                    y1={toSvgY(0) + 2}
                    x2={padLeft + d.x1}
                    y2={y + 3}
                    stroke="#94a3b8"
                    strokeWidth={0.35}
                  />
                  <line
                    x1={padLeft + d.x2}
                    y1={toSvgY(0) + 2}
                    x2={padLeft + d.x2}
                    y2={y + 3}
                    stroke="#94a3b8"
                    strokeWidth={0.35}
                  />
                  <text
                    x={padLeft + (d.x1 + d.x2) / 2}
                    y={y - 2}
                    textAnchor="middle"
                    fontSize={3.4}
                    fontFamily="ui-monospace, monospace"
                    fill="#334155"
                  >
                    {formatShortDim(d.x2 - d.x1, units)}
                  </text>
                </g>
              );
            })}

          {/* Tier 2: Overall Wall Length */}
          <line
            x1={padLeft}
            y1={toSvgY(0) + 24}
            x2={padLeft + wallW}
            y2={toSvgY(0) + 24}
            stroke="#0f172a"
            strokeWidth={0.6}
          />
          <rect
            x={padLeft + wallW / 2 - 16}
            y={toSvgY(0) + 20}
            width={32}
            height={8}
            fill="#faf9f6"
          />
          <text
            x={padLeft + wallW / 2}
            y={toSvgY(0) + 25.5}
            textAnchor="middle"
            fontSize={4.6}
            fontFamily="ui-monospace, monospace"
            fontWeight={700}
            fill="#0f172a"
          >
            {formatArchDim(wallW, units)}
          </text>
        </g>
      )}

      {/* Review Pins on this Elevation */}
      {pins.map((pin) => {
        const isSelected = selection?.kind === 'annotation' && selection.id === pin.id;
        return (
          <g
            key={pin.id}
            transform={`translate(${padLeft + pin.x}, ${toSvgY(pin.y)})`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ kind: 'annotation', id: pin.id });
            }}
            className="cursor-pointer"
          >
            <circle
              cx={0}
              cy={0}
              r={isSelected ? 5.2 : 4.2}
              fill={pin.status === 'resolved' ? '#10b981' : '#f97316'}
              stroke="#ffffff"
              strokeWidth={0.9}
            />
            <text
              x={0}
              y={1.5}
              textAnchor="middle"
              fontSize={3.8}
              fontFamily="ui-monospace, monospace"
              fontWeight={800}
              fill="#ffffff"
            >
              {pin.number}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const ElevationCanvas: React.FC<ElevationCanvasProps> = ({
  project,
  option,
  activeWallId,
  onSelectWall,
  selection,
  onSelect,
  onDropElevationPin,
  showMep,
  readOnly = false,
  compact = false,
}) => {
  const [gridMode, setGridMode] = useState(false);
  const [pinMode, setPinMode] = useState(false);

  const targets = useMemo(
    () => listElevationTargets(project.room, option),
    [project.room, option]
  );

  const activeData = useMemo(
    () => projectWallElevation(project.room, option, activeWallId),
    [project.room, option, activeWallId]
  );

  const allFourData = useMemo(
    () =>
      targets
        .slice(0, 4)
        .map((t) => projectWallElevation(project.room, option, t.id))
        .filter((d): d is WallElevationData => Boolean(d)),
    [project.room, option, targets]
  );

  return (
    <div className="flex-1 h-full flex flex-col bg-[#faf9f6] overflow-hidden">
      {/* Elevation Target Strip */}
      {!compact && (
        <div className="no-print h-11 px-3 bg-[#151b24] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {targets.map((t) => {
              const active = !gridMode && t.id === activeData?.target.id;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    setGridMode(false);
                    onSelectWall(t.id);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  <span className="font-mono-arch font-bold">{t.code}</span>
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!readOnly && !gridMode && (
              <button
                onClick={() => setPinMode((p) => !p)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                  pinMode
                    ? 'bg-orange-500 text-slate-950 border-orange-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-orange-400/60'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{pinMode ? 'Click Elevation...' : 'Drop Pin'}</span>
              </button>
            )}

            <button
              onClick={() => setGridMode((g) => !g)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                gridMode
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              {gridMode ? <Square className="w-3.5 h-3.5" /> : <Grid2X2 className="w-3.5 h-3.5" />}
              <span>{gridMode ? 'Single Wall' : '2×2 All Walls'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Elevation Viewport */}
      {gridMode && !compact ? (
        <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-3 p-3 overflow-auto bg-slate-200/70">
          {allFourData.map((d) => (
            <div
              key={d.target.id}
              onClick={() => {
                onSelectWall(d.target.id);
                setGridMode(false);
              }}
              className="bg-[#faf9f6] border border-slate-300 rounded-lg overflow-hidden flex flex-col cursor-pointer hover:border-amber-500 transition shadow-sm"
            >
              <div className="px-3 py-1.5 bg-slate-900 text-slate-100 flex items-center justify-between text-xs font-mono-arch">
                <span>
                  ELEV {d.target.code} — {d.target.label.toUpperCase()}
                </span>
                <span className="text-slate-400">
                  {formatArchDim(d.target.length, project.meta.units)}
                </span>
              </div>
              <div className="flex-1 p-1 min-h-0">
                <SingleElevationSvg
                  project={project}
                  option={option}
                  data={d}
                  selection={selection}
                  onSelect={onSelect}
                  pinMode={false}
                  onDropPin={onDropElevationPin}
                  showMep={showMep}
                  compact
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex-1 flex flex-col p-3 overflow-hidden">
          {activeData && (
            <>
              <div className="flex items-center justify-between px-2 pb-1.5 text-xs text-slate-600 font-mono-arch">
                <span className="font-bold text-slate-900">
                  INTERIOR ELEVATION {activeData.target.code} —{' '}
                  {activeData.target.label.toUpperCase()}
                  {activeData.target.orientation
                    ? ` · LOOKING ${activeData.target.orientation.looking.toUpperCase()} (${activeData.target.orientation.left.toUpperCase()} ← → ${activeData.target.orientation.right.toUpperCase()})`
                    : ''}
                </span>
                <span>
                  {formatArchDim(activeData.target.length, project.meta.units)} W ×{' '}
                  {formatArchDim(activeData.target.ceilingHeight, project.meta.units)} CLG ·{' '}
                  {activeData.elements.filter((e) => !e.isReturnProfile).length} units
                </span>
              </div>
              <div className="flex-1 min-h-0 border border-slate-300/90 rounded-lg overflow-hidden shadow-inner">
                <SingleElevationSvg
                  project={project}
                  option={option}
                  data={activeData}
                  selection={selection}
                  onSelect={onSelect}
                  pinMode={pinMode}
                  onDropPin={(wid, x, y) => {
                    onDropElevationPin(wid, x, y);
                    setPinMode(false);
                  }}
                  showMep={showMep}
                  compact={compact}
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
