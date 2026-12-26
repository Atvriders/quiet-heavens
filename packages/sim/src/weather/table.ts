import { Rng, SEASONS, type Regime, type Sky, type WeatherDay, type Wind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { cycleYears, nextRegime, pRain } from './regime.js';

const BLOCK_DAYS = 120;
export const WARMUP_START = -60;
const T_MEAN = { spring: 13, summer: 23, autumn: 14, winter: 4 } as const;
const AMP = { spring: 9, summer: 11, autumn: 8, winter: 6 } as const;

function seasonOf(dayIndex: number): string {
  const dayOfYear = ((dayIndex % 120) + 120) % 120;
  return SEASONS[Math.floor(dayOfYear / 30)]!;
}

function forcedAt(state: WorldState, d: number): Regime | null {
  const f = state.forcedRegime;
  if (!f) return null;
  return d >= 0 && d <= f.untilDay ? f.regime : null;
}

function generateBlock(state: WorldState): void {
  const rng = new Rng([...state.rng.weather!] as [number, number, number, number]);
  const years = cycleYears(state.worldSeed);
  const start = state.generatedThroughDay + 1;
  const end = start + BLOCK_DAYS - 1;
  const cursor = state.weatherCursor ?? { regime: 'normal' as Regime, droughtAge: 0, riverLevel: 0.6, lastFrontEnd: -999 };

  // 1. Regimes.
  const regimes: Regime[] = [];
  const haven = state.config.kind === 'haven';
  for (let d = start; d <= end; d++) {
    let forced = forcedAt(state, d);
    if (haven && forced === 'drought') forced = 'dry';
    if (forced) {
      regimes.push(forced);
      cursor.droughtAge = forced === 'drought' ? cursor.droughtAge + 1 : 0;
      cursor.regime = forced;
      continue;
    }
    let next = nextRegime(cursor.regime, d, years, rng.next(), cursor.droughtAge);
    // C-HAVEN: no droughts in a haven's weather table.
    if (haven && next === 'drought') next = 'dry';
    cursor.droughtAge = next === 'drought' ? cursor.droughtAge + 1 : 0;
    cursor.regime = next;
    regimes.push(next);
  }

  // 2. Front starts: pRain/2, and none within 2 days of the previous front ending.
  const isRainDay = new Array<boolean>(regimes.length).fill(false);
  const frontAt = new Array<boolean>(regimes.length).fill(false);
  for (let i = 0; i < regimes.length; i++) {
    const d = start + i;
    if (d - cursor.lastFrontEnd <= 2) continue;
    if (rng.chance(pRain(seasonOf(d), regimes[i]!) / 2)) {
      frontAt[i] = true;
      const len = 1 + rng.int(0, 2);
      for (let k = 0; k < len && i + k < regimes.length; k++) isRainDay[i + k] = true;
      cursor.lastFrontEnd = d + len - 1;
    }
  }

  // 3. Wind: one roll per front for the three days before it.
  const wind = new Array<Wind>(regimes.length).fill('E');
  const preFront = new Array<boolean>(regimes.length).fill(false);
  for (let i = 0; i < regimes.length; i++) {
    if (!frontAt[i]) continue;
    const west = rng.chance(0.8);
    for (let k = 1; k <= 3; k++) {
      const j = i - k;
      if (j < 0) continue;
      preFront[j] = true;
      wind[j] = west ? 'W' : rng.chance(0.5) ? 'N' : 'S';
    }
  }
  for (let i = 0; i < regimes.length; i++) {
    if (preFront[i]) continue;
    const r = regimes[i]!;
    if (r === 'dry' || r === 'drought') {
      wind[i] = rng.chance(0.7) ? 'E' : rng.weighted<Wind>(['E', 'W', 'N', 'S'], [0.3, 0.3, 0.2, 0.2]);
    } else {
      wind[i] = rng.weighted<Wind>(['E', 'W', 'N', 'S'], [0.3, 0.3, 0.2, 0.2]);
    }
  }

  // 4. Days, sequenced for river level and rain30.
  for (let i = 0; i < regimes.length; i++) {
    const d = start + i;
    const season = seasonOf(d);
    const noise = rng.normal(0, 2.5);
    const mean = T_MEAN[season as keyof typeof T_MEAN] ?? 13;
    const amp = AMP[season as keyof typeof AMP] ?? 9;
    const tMinC = Math.round((mean - amp / 2 + noise) * 10) / 10;
    const tMaxC = Math.round((mean + amp / 2 + noise) * 10) / 10;
    let sky: Sky;
    let precipMm = 0;
    let windStrength: 0 | 1 | 2 | 3 = 0;
    if (isRainDay[i]) {
      const u = rng.next();
      if (tMaxC < 2) {
        sky = 'snow';
        precipMm = Math.round((4 + 10 * u) * 10) / 10;
      } else if (season === 'summer' && rng.chance(0.15)) {
        sky = 'storm';
        precipMm = Math.round((20 + 25 * u) * 10) / 10;
        windStrength = 3;
      } else {
        sky = 'rain';
        precipMm = Math.round((4 + 16 * u) * 10) / 10;
        windStrength = 1;
      }
    } else {
      const roll = rng.next();
      if (season === 'spring' || season === 'autumn') {
        sky = roll < 0.55 ? 'clear' : roll < 0.85 ? 'cloudy' : roll < 0.95 ? 'overcast' : 'fog';
      } else {
        sky = roll < 0.55 ? 'clear' : roll < 0.85 ? 'cloudy' : 'overcast';
      }
    }
    let rain30 = precipMm;
    for (let k = 1; k < 30; k++) {
      const prev = state.weatherTable[d - k - WARMUP_START];
      rain30 += prev?.precipMm ?? 0;
    }
    const L = 0.9 * cursor.riverLevel + 0.1 * (1 - Math.exp(-rain30 / 75));
    cursor.riverLevel = Math.round(L * 1000) / 1000;
    const day: WeatherDay = {
      dayIndex: d,
      regime: regimes[i]!,
      sky,
      precipMm,
      tMinC,
      tMaxC,
      wind: wind[i]!,
      windStrength,
      frontInDays: null,
      riverLevel: cursor.riverLevel,
    };
    state.weatherTable.push(day);
  }
  state.generatedThroughDay = end;
  state.rng.weather = rng.s;
  state.weatherCursor = cursor;
}

/** Generates lazily in 120-day blocks; the table is deterministic for (seed, day). */
export function ensureWeatherThrough(state: WorldState, dayIndex: number): void {
  while (state.generatedThroughDay < dayIndex + 7) generateBlock(state);
}

/**
 * ext: r6 C-WONDERS: change the weather of some days and reckon the river again from there. A day of a called dry spell counts
 * as if it had not rained for a month.
 */
export function rewriteWeather(state: WorldState, from: number, to: number, change: (day: WeatherDay) => void): void {
  ensureWeatherThrough(state, to);
  const at = (d: number): WeatherDay | undefined => state.weatherTable[d - WARMUP_START];
  for (let d = from; d <= to; d++) change(at(d)!);
  for (let d = from; d <= state.generatedThroughDay; d++) {
    let rain30 = 0;
    if (at(d)!.override !== 'miracle_dry') for (let k = 0; k < 30; k++) rain30 += at(d - k)?.precipMm ?? 0;
    at(d)!.riverLevel = Math.round((0.9 * (at(d - 1)?.riverLevel ?? 0.6) + 0.1 * (1 - Math.exp(-rain30 / 75))) * 1000) / 1000;
  }
  for (let d = from - 7; d <= to; d++) if (at(d)) at(d)!.frontInDays = null;
  if (state.weatherCursor) state.weatherCursor.riverLevel = at(state.generatedThroughDay)!.riverLevel;
}

export function regenerateWeatherTable(state: WorldState): void {
  state.weatherTable = [];
  state.generatedThroughDay = WARMUP_START - 1;
  state.weatherCursor = null;
  state.rng.weather = Rng.fromSeed(state.worldSeed, 'weather').s;
  ensureWeatherThrough(state, 0);
}

export function weatherDay(state: WorldState, dayIndex: number): WeatherDay {
  ensureWeatherThrough(state, dayIndex);
  const day = state.weatherTable[dayIndex - WARMUP_START];
  if (!day) throw new Error(`no weather for day ${dayIndex}`);
  if (day.frontInDays === null) {
    const rainy = (i: number) => {
      const d = state.weatherTable[i - WARMUP_START];
      return d ? d.sky === 'rain' || d.sky === 'storm' || d.sky === 'snow' : false;
    };
    let next: number | null = null;
    for (let k = 0; k <= 7; k++) {
      const i = dayIndex + k;
      if (!state.weatherTable[i - WARMUP_START]) break;
      if (rainy(i) && !rainy(i - 1)) {
        next = k;
        break;
      }
    }
    day.frontInDays = next;
  }
  return day;
}
