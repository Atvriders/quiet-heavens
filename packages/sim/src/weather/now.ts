import { calendarAt, type WeatherDay, type WeatherNow } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { ensureWeatherThrough, weatherDay } from './table.js';

/** Diurnal temperature: coldest before sunrise, warmest mid-afternoon. */
export function diurnalC(tempC: number, minuteOfDay: number): number {
  const phase = Math.cos(((minuteOfDay - 900) / 1440) * 2 * Math.PI); // peak at 15:00
  const swing = 4.5;
  return Math.round((tempC + phase * swing) * 10) / 10;
}

export function tileTempC(state: WorldState, x: number, y: number, tick: number): number {
  const cal = calendarAt(tick);
  const day = weatherDay(state, cal.dayIndex);
  const mean = (day.tMinC + day.tMaxC) / 2;
  const elev01 = state.map ? (state.map.elevation[Math.round(y) * state.map.size + Math.round(x)] ?? 0) : 0;
  // Temperature is relative to the meadow: lowlands sit at the seasonal mean,
  // hills and peaks are colder (a lapse rate, not an absolute elevation penalty).
  const meadowElev = state.map ? (state.map.elevation[state.map.meadow[1] * state.map.size + state.map.meadow[0]] ?? 0.3) : 0.3;
  const atTile = mean - 10 * Math.max(0, elev01 - meadowElev) - 4 * meadowElev;
  return Math.round(diurnalC(atTile, cal.minuteOfDay) * 10) / 10;
}

const within = (hours: { from: number; until: number } | undefined, tick: number): boolean => !!hours && tick >= hours.from && tick < hours.until;

export function weatherNow(state: WorldState): WeatherNow {
  const cal = calendarAt(state.tick);
  const day = weatherDay(state, cal.dayIndex);
  const tempC = tileTempC(state, state.map?.meadow[0] ?? 0, state.map?.meadow[1] ?? 0, state.tick);
  return {
    // ext: r6 C-WONDERS `dry_way`: for that day the page draws the empty riverbed, and the bed can be read
    day: (state.dryRiverUntilTick ?? 0) > state.tick ? { ...day, riverLevel: 0 } : day,
    tempC,
    isNight: cal.isNight,
    lightning: day.sky === 'storm',
    ...(within(state.darkHours, state.tick) && { dark: true }),
    ...(within(state.rainbowHours, state.tick) && { rainbow: true }),
  };
}

export function forecast(state: WorldState, days: number): WeatherDay[] {
  const cal = calendarAt(state.tick);
  const n = Math.max(1, Math.min(240, Math.floor(days)));
  ensureWeatherThrough(state, cal.dayIndex + n - 1);
  const out: WeatherDay[] = [];
  for (let i = 0; i < n; i++) out.push(weatherDay(state, cal.dayIndex + i));
  return out;
}
