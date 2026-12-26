import { calendarAt, DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { pathFinderFor } from './path.js';
import { ensureWeatherThrough, weatherDay } from '../weather/table.js';

function riverWorld(today: number, last: number): Sim {
  const sim = Sim.create({
    worldId: 'w_river_today',
    config: { ...DEFAULT_WORLD_CONFIG, seed: 3, size: 'S', vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false } },
  });
  ensureWeatherThrough(sim.state, 130);
  const todayRow = weatherDay(sim.state, calendarAt(sim.state.tick).dayIndex);
  const lastRow = weatherDay(sim.state, sim.state.generatedThroughDay);
  todayRow.riverLevel = today;
  lastRow.riverLevel = last;
  if (sim.state.weatherCursor) sim.state.weatherCursor.riverLevel = last;
  return sim;
}

describe('r6 C-WORLDGEN/P14.4: fords follow today\'s river', () => {
  it('whether a ford can be crossed follows today\'s river, not the last day of the table', () => {
    const highToday = riverWorld(0.95, 0.3);
    const fordHigh = highToday.state.map!.fords[0]!;
    expect(fordHigh).toBeDefined();
    expect(pathFinderFor(highToday.state).passable(fordHigh[0], fordHigh[1])).toBe(false);

    const lowToday = riverWorld(0.3, 0.95);
    const fordLow = lowToday.state.map!.fords[0]!;
    expect(fordLow).toBeDefined();
    expect(pathFinderFor(lowToday.state).passable(fordLow[0], fordLow[1])).toBe(true);
  });
});
