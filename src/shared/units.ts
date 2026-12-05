import type { UnitSystem } from './schema.js';

export const MM_PER_INCH = 25.4;
export const SQ_FT_PER_SQ_IN = 1 / 144;
export const SQ_M_PER_SQ_IN = (MM_PER_INCH / 1000) ** 2;
export const CU_FT_PER_CU_IN = 1 / 1728;
export const LITERS_PER_CU_IN = (MM_PER_INCH / 100) ** 3; // 1 L = 1000 cm^3 = 10cm^3

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Format canonical inches as architectural Imperial feet-inches (e.g. `12'-6 1/2"` or `36"`)
 * or Metric millimeters (e.g. `3823 mm` or `914 mm`).
 */
export function formatDimension(
  inches: number,
  units: UnitSystem,
  options?: { compact?: boolean; feetThreshold?: number; precisionSixteenths?: boolean }
): string {
  const sign = inches < 0 ? '-' : '';
  const absIn = Math.abs(inches);

  if (units === 'metric') {
    const mm = Math.round(absIn * MM_PER_INCH);
    if (options?.compact && mm >= 1000 && mm % 10 === 0) {
      return `${sign}${(mm / 1000).toFixed(mm % 100 === 0 ? 1 : 2)} m`;
    }
    return `${sign}${mm} mm`;
  }

  // Round to nearest 1/16" (or 1/8" by default for cleaner architectural strings)
  const denom = options?.precisionSixteenths ? 16 : 8;
  const totalTicks = Math.round(absIn * denom);
  const wholeInches = Math.floor(totalTicks / denom);
  const remTicks = totalTicks % denom;

  let fracStr = '';
  if (remTicks > 0) {
    const g = gcd(remTicks, denom);
    fracStr = ` ${remTicks / g}/${denom / g}`;
  }

  const threshold = options?.feetThreshold ?? 48;
  if (wholeInches >= threshold) {
    const feet = Math.floor(wholeInches / 12);
    const remInches = wholeInches % 12;
    if (remInches === 0 && !fracStr) {
      return `${sign}${feet}'-0"`;
    }
    return `${sign}${feet}'-${remInches}${fracStr}"`;
  }

  return `${sign}${wholeInches}${fracStr}"`;
}

/**
 * Format inches strictly as inches (imperial) or mm (metric) — ideal for cabinet widths/depths/heights.
 */
export function formatShortDim(inches: number, units: UnitSystem): string {
  return formatDimension(inches, units, { feetThreshold: 99999 });
}

/**
 * Format inches as feet & inches whenever >= 12" (ideal for room dimensions & dimension chains).
 */
export function formatArchDim(inches: number, units: UnitSystem): string {
  return formatDimension(inches, units, { feetThreshold: 24 });
}

/**
 * Format area from canonical square inches.
 */
export function formatArea(sqInches: number, units: UnitSystem): string {
  if (units === 'metric') {
    const sqm = sqInches * SQ_M_PER_SQ_IN;
    return `${sqm.toFixed(2)} m²`;
  }
  const sqft = sqInches * SQ_FT_PER_SQ_IN;
  return `${sqft.toFixed(1)} sq ft`;
}

/**
 * Format linear run from canonical inches.
 */
export function formatLinearRun(inches: number, units: UnitSystem): string {
  if (units === 'metric') {
    return `${((inches * MM_PER_INCH) / 1000).toFixed(2)} m`;
  }
  return `${(inches / 12).toFixed(1)} lin ft`;
}

/**
 * Format storage volume from canonical cubic inches.
 */
export function formatVolume(cuInches: number, units: UnitSystem): string {
  if (units === 'metric') {
    const liters = cuInches * LITERS_PER_CU_IN;
    return `${Math.round(liters)} L`;
  }
  const cuft = cuInches * CU_FT_PER_CU_IN;
  return `${cuft.toFixed(1)} cu ft`;
}

/**
 * Architectural drawing scale label.
 */
export function formatScaleLabel(units: UnitSystem): string {
  return units === 'metric' ? '1:25 (Metric)' : '1/2" = 1\'-0"';
}

/**
 * Parse user-entered dimension text in either Imperial or Metric into canonical inches.
 * Supports:
 *  - `12'-6 1/2"`, `12' 6"`, `10'`, `36"`, `36 1/2"`, `36.5`
 *  - `914mm`, `914 mm`, `91.4 cm`, `1.2 m`
 * Bare numbers are interpreted according to the active `units` (inches if imperial, mm if metric).
 */
export function parseDimension(input: string, units: UnitSystem): number | null {
  const raw = input.trim();
  if (!raw) return null;

  // Metric suffixes
  const mmMatch = raw.match(/^(-?\d+(?:\.\d+)?)\s*mm$/i);
  if (mmMatch) return parseFloat(mmMatch[1]) / MM_PER_INCH;

  const cmMatch = raw.match(/^(-?\d+(?:\.\d+)?)\s*cm$/i);
  if (cmMatch) return (parseFloat(cmMatch[1]) * 10) / MM_PER_INCH;

  const mMatch = raw.match(/^(-?\d+(?:\.\d+)?)\s*m$/i);
  if (mMatch) return (parseFloat(mMatch[1]) * 1000) / MM_PER_INCH;

  // Imperial feet + optional inches + optional fraction: e.g. 12'-6 1/2", 12' 6", 12'
  const ftInMatch = raw.match(
    /^(-?)(\d+(?:\.\d+)?)\s*'(?:\s*-?\s*(\d+(?:\.\d+)?)?(?:\s+(\d+)\/(\d+))?\s*"?)?$/
  );
  if (ftInMatch) {
    const sign = ftInMatch[1] === '-' ? -1 : 1;
    const feet = parseFloat(ftInMatch[2]);
    const inches = ftInMatch[3] ? parseFloat(ftInMatch[3]) : 0;
    const frac =
      ftInMatch[4] && ftInMatch[5] && parseFloat(ftInMatch[5]) !== 0
        ? parseFloat(ftInMatch[4]) / parseFloat(ftInMatch[5])
        : 0;
    return sign * (feet * 12 + inches + frac);
  }

  // Imperial inches with fraction: e.g. 36 1/2", 1/2", 36"
  const inFracMatch = raw.match(
    /^(-?)(?:(\d+)\s+)?(\d+)\/(\d+)\s*"?$/
  );
  if (inFracMatch) {
    const sign = inFracMatch[1] === '-' ? -1 : 1;
    const whole = inFracMatch[2] ? parseFloat(inFracMatch[2]) : 0;
    const num = parseFloat(inFracMatch[3]);
    const den = parseFloat(inFracMatch[4]);
    if (den === 0) return null;
    return sign * (whole + num / den);
  }

  const inExplicitMatch = raw.match(/^(-?\d+(?:\.\d+)?)\s*(?:"|in)$/i);
  if (inExplicitMatch) {
    return parseFloat(inExplicitMatch[1]);
  }

  // Bare number -> active unit system (inches for imperial, mm for metric)
  const bare = Number(raw);
  if (Number.isFinite(bare)) {
    return units === 'metric' ? bare / MM_PER_INCH : bare;
  }

  return null;
}

/**
 * Snap a value in canonical inches to the standard increment for the unit system.
 */
export function snapDimension(inches: number, units: UnitSystem, coarse = false): number {
  if (units === 'metric') {
    const stepMm = coarse ? 50 : 10;
    const mm = Math.round((inches * MM_PER_INCH) / stepMm) * stepMm;
    return mm / MM_PER_INCH;
  }
  const stepIn = coarse ? 3 : 1;
  return Math.round(inches / stepIn) * stepIn;
}
