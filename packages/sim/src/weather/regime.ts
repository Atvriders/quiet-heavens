import type { Regime } from '@qh/contracts';

export const REGIMES: Regime[] = ['normal', 'wet', 'dry', 'drought'];

/** Base daily transition rows: from normal, wet, dry, drought → [normal, wet, dry, drought]. */
const BASE: number[][] = [
  [0.9908, 0.006, 0.003, 0.0002],
  [0.03, 0.97, 0, 0],
  [0.03, 0, 0.967, 0.003],
  [0, 0, 0.03, 0.97],
];

export const DROUGHT_MIN_DAYS = 20;
export const DROUGHT_MAX_DAYS = 60;

export function cycleYears(seed: number): number {
  // A pure function of the seed: no state to snapshot.
  let h = (seed ^ 0x5f3759df) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return 7 + ((h % 5) - 2);
}

export function phiFor(dayIndex: number, years: number): number {
  return Math.sin((2 * Math.PI * dayIndex) / (years * 120));
}

/** The row for `from`, modulated by the slow cycle, renormalised. */
export function rowFor(from: Regime, dayIndex: number, years: number): number[] {
  const row = [...BASE[REGIMES.indexOf(from)]!];
  const phi = phiFor(dayIndex, years);
  if (phi > 0.6) {
    row[2]! *= 3; // normal → dry
    row[3]! *= 3; // dry → drought
  } else if (phi < -0.6) {
    row[1]! *= 3; // normal → wet
  }
  const sum = row.reduce((s, v) => s + v, 0);
  return row.map((v) => v / sum);
}

export function nextRegime(
  from: Regime,
  dayIndex: number,
  years: number,
  draw: number,
  droughtAge: number,
): Regime {
  if (from === 'drought') {
    if (droughtAge < DROUGHT_MIN_DAYS) return 'drought';
    if (droughtAge >= DROUGHT_MAX_DAYS) return 'dry';
  }
  const row = rowFor(from, dayIndex, years);
  let r = draw;
  for (let i = 0; i < row.length; i++) {
    r -= row[i]!;
    if (r < 0) {
      const pick = REGIMES[i]!;
      if (from === 'drought' && pick === 'drought' && droughtAge >= DROUGHT_MAX_DAYS) return 'dry';
      return pick;
    }
  }
  return REGIMES[row.length - 1]!;
}

/** Daily rain probability by season and regime (C-WEATHER §3). */
export function pRain(season: string, regime: Regime): number {
  const base: Record<string, number> = { spring: 0.35, summer: 0.2, autumn: 0.4, winter: 0.3 };
  const factor: Record<Regime, number> = { normal: 1, wet: 1.6, dry: 0.4, drought: 0.05 };
  return (base[season] ?? 0.3) * factor[regime];
}
