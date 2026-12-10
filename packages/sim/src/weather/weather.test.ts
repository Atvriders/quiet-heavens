import { DEFAULT_WORLD_CONFIG, type WeatherDay, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { ensureWeatherThrough, weatherDay, WARMUP_START } from './table.js';

function cfg(seed: number): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: `wx-${seed}` };
}

function tableFor(seed: number, throughDay: number): WeatherDay[] {
  const sim = Sim.create({ worldId: 'w_wx0000000000', config: cfg(seed) });
  ensureWeatherThrough(sim.state, throughDay);
  return sim.state.weatherTable.filter((d) => d.dayIndex >= 0);
}

function droughtRuns(days: WeatherDay[]): number[] {
  const runs: number[] = [];
  let run = 0;
  for (const d of days) {
    if (d.regime === 'drought') run++;
    else if (run > 0) {
      runs.push(run);
      run = 0;
    }
  }
  if (run > 0) runs.push(run);
  return runs;
}

describe('weather', () => {
  it('seasonal mean temperatures sit within ±2 °C of the baselines', () => {
    const days = tableFor(1, 50 * 120);
    const target: Record<string, number> = { spring: 13, summer: 23, autumn: 14, winter: 4 };
    for (const season of ['spring', 'summer', 'autumn', 'winter']) {
      const seasonDays = days.filter((d) => {
        const dayOfYear = ((d.dayIndex % 120) + 120) % 120;
        return ['spring', 'summer', 'autumn', 'winter'][Math.floor(dayOfYear / 30)] === season;
      });
      const mean = seasonDays.reduce((s, d) => s + (d.tMinC + d.tMaxC) / 2, 0) / seasonDays.length;
      expect(Math.abs(mean - target[season]!), `${season} mean ${mean.toFixed(2)}`).toBeLessThanOrEqual(2);
    }
  }, 120_000);

  it('drought counts and lengths match the calibration', () => {
    const seed1 = droughtRuns(tableFor(1, 150 * 120));
    expect(seed1.length, 'seed 1 droughts in 150 years').toBeGreaterThanOrEqual(5);
    expect(seed1.length).toBeLessThanOrEqual(25);
    for (const len of seed1) {
      expect(len).toBeGreaterThanOrEqual(20);
      expect(len).toBeLessThanOrEqual(60);
    }
    const counts: number[] = [];
    for (let seed = 1; seed <= 20; seed++) counts.push(droughtRuns(tableFor(seed, 150 * 120)).length);
    const mean = counts.reduce((s, c) => s + c, 0) / counts.length;
    expect(mean, `mean droughts over 20 seeds: ${mean.toFixed(2)}`).toBeGreaterThanOrEqual(9);
    expect(mean).toBeLessThanOrEqual(20);
  }, 300_000);

  it('fronts are announced by a west wind, and other days are not mostly west', () => {
    const days = tableFor(1, 100 * 120);
    const fronts: number[] = [];
    for (let i = 0; i < days.length; i++) {
      const d = days[i]!;
      if (d.sky === 'rain' || d.sky === 'storm' || d.sky === 'snow') {
        const prevRain = i > 0 && ['rain', 'storm', 'snow'].includes(days[i - 1]!.sky);
        if (!prevRain) fronts.push(i);
      }
    }
    expect(fronts.length).toBeGreaterThan(50);
    let west = 0;
    const preFront = new Set<number>();
    for (const i of fronts) {
      for (let k = 1; k <= 3; k++) preFront.add(i - k);
      if ([1, 2, 3].every((k) => i - k >= 0 && days[i - k]!.wind === 'W')) west++;
    }
    const ratio = west / fronts.length;
    expect(ratio, `fronts preceded by W on all three days: ${(ratio * 100).toFixed(1)}%`).toBeGreaterThanOrEqual(0.75);
    const other = days.filter((_, i) => !preFront.has(i) && !fronts.includes(i));
    const otherWest = other.filter((d) => d.wind === 'W').length / other.length;
    expect(otherWest, `W on other days: ${(otherWest * 100).toFixed(1)}%`).toBeLessThanOrEqual(0.4);
  }, 120_000);

  it('river level: rarely low in normal weather, rare floods, and safe in the first week', () => {
    const days = tableFor(1, 150 * 120);
    const normal = days.filter((d) => d.regime === 'normal');
    const lowNormal = normal.filter((d) => d.riverLevel < 0.25).length / normal.length;
    expect(lowNormal, `low on ${(lowNormal * 100).toFixed(1)}% of normal days`).toBeLessThanOrEqual(0.06);
    const floods = days.filter((d) => d.riverLevel > 0.85).length / days.length;
    expect(floods, `floods on ${(floods * 100).toFixed(1)}% of days`).toBeLessThanOrEqual(0.05);

    let safe = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const first = tableFor(seed, 6).filter((d) => d.dayIndex <= 6);
      if (first.every((d) => d.riverLevel >= 0.25)) safe++;
    }
    expect(safe, `seeds with L >= 0.25 through days 0..6: ${safe}`).toBeGreaterThanOrEqual(17);
  }, 120_000);

  it('lazy extension is order-independent and deterministic', () => {
    const a = Sim.create({ worldId: 'w_lazy00000000', config: cfg(3) });
    ensureWeatherThrough(a.state, 300);
    const a300 = { ...weatherDay(a.state, 300) };
    const a100 = { ...weatherDay(a.state, 100) };
    const b = Sim.create({ worldId: 'w_lazy00000000', config: cfg(3) });
    ensureWeatherThrough(b.state, 100);
    const b100 = { ...weatherDay(b.state, 100) };
    ensureWeatherThrough(b.state, 300);
    const b300 = { ...weatherDay(b.state, 300) };
    expect(b100).toEqual(a100);
    expect(b300).toEqual(a300);
  });

  it('two generations of years 1..10 give equal JSON', () => {
    const a = tableFor(9, 10 * 120);
    const b = tableFor(9, 10 * 120);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('frontInDays matches the actual next front start for 200 days', () => {
    const sim = Sim.create({ worldId: 'w_front0000000', config: cfg(4) });
    ensureWeatherThrough(sim.state, 500);
    const days = sim.state.weatherTable;
    const startOf = (i: number) =>
      (days[i]!.sky === 'rain' || days[i]!.sky === 'storm' || days[i]!.sky === 'snow') &&
      !(i > 0 && ['rain', 'storm', 'snow'].includes(days[i - 1]!.sky));
    let checked = 0;
    for (let day = 1; day < 400 && checked < 200; day += 2) {
      const d = weatherDay(sim.state, day);
      let actual: number | null = null;
      for (let k = 0; k <= 7; k++) {
        const idx = day + k - WARMUP_START;
        if (idx >= days.length) break;
        if (startOf(idx)) {
          actual = k;
          break;
        }
      }
      expect(d.frontInDays, `day ${day}`).toBe(actual);
      checked++;
    }
    expect(checked).toBe(200);
  });
});

describe('forced drought', () => {
  it('a drought from day 0 brings the river below 0.25 by day 35 with almost no rain', async () => {
    const { forceWeatherRegime } = await import('./hooks.js');
    const sim = Sim.create({ worldId: 'w_drought00000', config: cfg(1) });
    forceWeatherRegime(sim, 'drought', 40);
    sim.step(36 * 144);
    const day35 = weatherDay(sim.state, 35);
    expect(day35.riverLevel).toBeLessThan(0.25);
    const days = sim.state.weatherTable.filter((d) => d.dayIndex >= 0 && d.dayIndex <= 35);
    const rain = days.reduce((s, d) => s + d.precipMm, 0);
    expect(rain).toBeLessThan(2);
  });
});
