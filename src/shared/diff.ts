import { analyzeOption, type OptionAnalysis } from './analysis.js';
import { getElementFootprint, pointDistance } from './geometry.js';
import type { DesignOption, KitchenElement, MepItem, Project } from './schema.js';
import { formatArea, formatDimension, formatLinearRun, formatVolume } from './units.js';

export type DiffStatus = 'unchanged' | 'moved' | 'modified' | 'added' | 'removed';

export interface ElementDiffEntry {
  status: DiffStatus;
  elementA?: KitchenElement;
  elementB?: KitchenElement;
  distanceMovedIn?: number;
  changes: string[];
}

export interface MepDiffEntry {
  status: DiffStatus;
  itemA?: MepItem;
  itemB?: MepItem;
  distanceMovedIn?: number;
}

export interface OptionComparison {
  optionA: OptionAnalysis;
  optionB: OptionAnalysis;
  elementDiffs: ElementDiffEntry[];
  mepDiffs: MepDiffEntry[];
  deltas: {
    countertopAreaSqIn: number;
    storageVolumeCuIn: number;
    baseLinearIn: number;
    upperLinearIn: number;
    seatingCount: number;
    nkbaScore: number;
    estimatedCost: number;
    plumbingRelocations: number;
  };
  highlights: string[];
}

export function compareOptions(
  project: Project,
  optionA: DesignOption,
  optionB: DesignOption
): OptionComparison {
  const units = project.meta.units;
  const analysisA = analyzeOption(project, optionA);
  const analysisB = analyzeOption(project, optionB);

  const elementDiffs: ElementDiffEntry[] = [];
  const matchedB = new Set<string>();

  // Pass 1: Match by exact ID, then by type+code proximity
  const bById = new Map(optionB.elements.map((e) => [e.id, e]));

  for (const elA of optionA.elements) {
    let elB = bById.get(elA.id);
    if (elB && !matchedB.has(elB.id)) {
      matchedB.add(elB.id);
    } else {
      // Try nearest unmatched same-type element
      const fpA = getElementFootprint(elA);
      let best: KitchenElement | undefined;
      let bestDist = Infinity;
      for (const cand of optionB.elements) {
        if (matchedB.has(cand.id)) continue;
        if (cand.type !== elA.type) continue;
        const fpC = getElementFootprint(cand);
        const d = pointDistance(fpA.cx, fpA.cy, fpC.cx, fpC.cy);
        if (d < bestDist && d <= 48) {
          bestDist = d;
          best = cand;
        }
      }
      if (best) {
        elB = best;
        matchedB.add(best.id);
      } else {
        elB = undefined;
      }
    }

    if (!elB) {
      elementDiffs.push({
        status: 'removed',
        elementA: elA,
        changes: [`Removed ${elA.code} (${elA.name})`],
      });
      continue;
    }

    const fpA = getElementFootprint(elA);
    const fpB = getElementFootprint(elB);
    const dist = pointDistance(fpA.cx, fpA.cy, fpB.cx, fpB.cy);
    const changes: string[] = [];

    if (dist > 0.5) {
      changes.push(`Moved ${formatDimension(dist, units)}`);
    }
    if (elA.rotation !== elB.rotation) {
      changes.push(`Rotated ${elA.rotation}° → ${elB.rotation}°`);
    }
    if (
      Math.abs(elA.width - elB.width) > 0.25 ||
      Math.abs(elA.depth - elB.depth) > 0.25 ||
      Math.abs(elA.height - elB.height) > 0.25
    ) {
      changes.push(
        `Resized ${formatDimension(elA.width, units)} → ${formatDimension(elB.width, units)}`
      );
    }
    if (elA.code !== elB.code) {
      changes.push(`Spec ${elA.code} → ${elB.code}`);
    }

    let status: DiffStatus = 'unchanged';
    if (changes.length > 0) {
      status =
        dist > 0.5 && changes.length === 1 ? 'moved' : 'modified';
    }

    elementDiffs.push({
      status,
      elementA: elA,
      elementB: elB,
      distanceMovedIn: dist,
      changes,
    });
  }

  for (const elB of optionB.elements) {
    if (!matchedB.has(elB.id)) {
      elementDiffs.push({
        status: 'added',
        elementB: elB,
        changes: [`Added ${elB.code} (${elB.name})`],
      });
    }
  }

  // MEP Diff (especially useful for plumbing & gas relocations)
  const mepDiffs: MepDiffEntry[] = [];
  const matchedMepB = new Set<string>();
  let plumbingRelocations = 0;

  for (const mA of optionA.mep) {
    let best: MepItem | undefined;
    let bestDist = Infinity;
    for (const mB of optionB.mep) {
      if (matchedMepB.has(mB.id)) continue;
      if (mB.type !== mA.type) continue;
      const d = pointDistance(mA.x, mA.y, mB.x, mB.y);
      if (d < bestDist) {
        bestDist = d;
        best = mB;
      }
    }
    if (best) {
      matchedMepB.add(best.id);
      const moved = bestDist > 6;
      if (moved && (mA.category === 'plumbing' || mA.category === 'gas')) {
        plumbingRelocations++;
      }
      mepDiffs.push({
        status: moved ? 'moved' : 'unchanged',
        itemA: mA,
        itemB: best,
        distanceMovedIn: bestDist,
      });
    } else {
      if (mA.category === 'plumbing' || mA.category === 'gas') plumbingRelocations++;
      mepDiffs.push({ status: 'removed', itemA: mA });
    }
  }
  for (const mB of optionB.mep) {
    if (!matchedMepB.has(mB.id)) {
      if (mB.category === 'plumbing' || mB.category === 'gas') plumbingRelocations++;
      mepDiffs.push({ status: 'added', itemB: mB });
    }
  }

  const deltas = {
    countertopAreaSqIn:
      analysisB.metrics.countertopAreaSqIn - analysisA.metrics.countertopAreaSqIn,
    storageVolumeCuIn:
      analysisB.metrics.storageVolumeCuIn - analysisA.metrics.storageVolumeCuIn,
    baseLinearIn: analysisB.metrics.baseLinearIn - analysisA.metrics.baseLinearIn,
    upperLinearIn: analysisB.metrics.upperLinearIn - analysisA.metrics.upperLinearIn,
    seatingCount: analysisB.metrics.seatingCount - analysisA.metrics.seatingCount,
    nkbaScore: analysisB.metrics.nkbaScore - analysisA.metrics.nkbaScore,
    estimatedCost:
      analysisB.metrics.estimatedCost.total - analysisA.metrics.estimatedCost.total,
    plumbingRelocations,
  };

  const highlights: string[] = [];
  if (Math.abs(deltas.countertopAreaSqIn) > 72) {
    const dir = deltas.countertopAreaSqIn > 0 ? 'more' : 'less';
    highlights.push(
      `${optionB.name} provides ${formatArea(Math.abs(deltas.countertopAreaSqIn), units)} ${dir} countertop area.`
    );
  }
  if (Math.abs(deltas.storageVolumeCuIn) > 1728) {
    const dir = deltas.storageVolumeCuIn > 0 ? 'more' : 'less';
    highlights.push(
      `${optionB.name} offers ${formatVolume(Math.abs(deltas.storageVolumeCuIn), units)} ${dir} total cabinet storage (${formatLinearRun(Math.abs(deltas.baseLinearIn + deltas.upperLinearIn), units)} cabinet run delta).`
    );
  }
  if (deltas.seatingCount !== 0) {
    const dir = deltas.seatingCount > 0 ? 'adds' : 'removes';
    highlights.push(
      `${optionB.name} ${dir} ${Math.abs(deltas.seatingCount)} counter seat(s).`
    );
  }
  if (Math.abs(deltas.estimatedCost) >= 250) {
    const sign = deltas.estimatedCost > 0 ? '+' : '-';
    highlights.push(
      `Estimated budget delta: ${sign}$${Math.abs(deltas.estimatedCost).toLocaleString()} (${optionB.name} vs ${optionA.name}).`
    );
  }
  if (plumbingRelocations > 0) {
    highlights.push(
      `${plumbingRelocations} plumbing/gas rough-in relocation(s) between options.`
    );
  }

  return {
    optionA: analysisA,
    optionB: analysisB,
    elementDiffs,
    mepDiffs,
    deltas,
    highlights,
  };
}
