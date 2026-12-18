import { DEFAULT_WORLD_CONFIG, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { ensureWeatherThrough, WARMUP_START } from '../weather/table.js';
import {
  forecastHintFor, latestAchievementFor, latestUnansweredPrayerFor, murmurPlanPayload, whisperSituationFor,
} from '../index.js';

function makeSim(): Sim {
  return Sim.create({
    worldId: 'w_p65facts',
    config: { ...DEFAULT_WORLD_CONFIG, seed: 23, size: 'S', murmur: { ...DEFAULT_WORLD_CONFIG.murmur, enabled: true } },
  });
}

function spawn(sim: Sim, name: string, k: number): Human {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[y * map.size + x]!))) continue;
        if (seen === k) {
          const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        }
        seen += 1;
      }
    }
  }
  throw new Error('no land near the meadow');
}

describe('P6.5 target facts', () => {
  it('reads the target\'s latest achievement from the public record', () => {
    const sim = makeSim();
    const ash = spawn(sim, 'Ash', 0);
    const cedar = spawn(sim, 'Cedar', 1);
    expect(latestAchievementFor(sim.state, ash)).toBeNull();
    sim.state.publicLog.push({ tick: 10, text: 'Ash learned FARMING.', people: [ash.id] });
    sim.state.publicLog.push({ tick: 12, text: 'Cedar made a hut.', people: [cedar.id] });
    expect(latestAchievementFor(sim.state, ash)).toBe('learned FARMING');
    sim.state.publicLog.push({ tick: 20, text: 'Ash wrote an inscription.', people: [ash.id] });
    expect(latestAchievementFor(sim.state, ash)).toBe('wrote an inscription');
    // Non-achievements are skipped.
    sim.state.publicLog.push({ tick: 21, text: 'Ash rested in the shade.', people: [ash.id] });
    expect(latestAchievementFor(sim.state, ash)).toBe('wrote an inscription');
    expect(latestAchievementFor(sim.state, cedar)).toBe('made a hut');
  });

  it('reads the target\'s latest unanswered prayer, and ignores answered ones', () => {
    const sim = makeSim();
    const ash = spawn(sim, 'Ash', 0);
    expect(latestUnansweredPrayerFor(sim.state, ash)).toBeNull();
    sim.state.prayers.push({ id: 1, humanId: ash.id, tick: 5, text: 'Give us water.', status: 'answered', chargedThroughDay: 0 });
    expect(latestUnansweredPrayerFor(sim.state, ash)).toBeNull();
    sim.state.prayers.push({ id: 2, humanId: ash.id, tick: 8, text: 'Please send rain.', status: 'open', chargedThroughDay: 0 });
    sim.state.prayers.push({ id: 3, humanId: ash.id, tick: 9, text: 'Hear me tonight.', status: 'open', chargedThroughDay: 0 });
    expect(latestUnansweredPrayerFor(sim.state, ash)).toBe('Hear me tonight.');
  });

  it('derives the four whisper situations from real state', () => {
    const sim = makeSim();
    const ash = spawn(sim, 'Ash', 0);
    ash.needs = { satiety: 80, hydration: 80, energy: 80, warmth: 80, health: 90, social: 80, safety: 80 };
    ash.belief.heardVoice = false;
    expect(whisperSituationFor(sim.state, ash)).toBe('doubt');
    ash.belief.heardVoice = true;
    ash.belief.faith = 60;
    ash.belief.doubts = [];
    expect(whisperSituationFor(sim.state, ash)).toBe('calm');
    ash.needs.satiety = 20;
    expect(whisperSituationFor(sim.state, ash)).toBe('want');
    ash.needs.satiety = 80;
    ash.needs.safety = 20;
    expect(whisperSituationFor(sim.state, ash)).toBe('crisis');
    ash.needs.safety = 80;
    ash.kinDeathTick = sim.state.tick - 144;
    expect(whisperSituationFor(sim.state, ash)).toBe('crisis');
  });

  it('reads a real forecast hint and carries the facts in the MURMUR_PLAN payload', () => {
    const sim = makeSim();
    const ash = spawn(sim, 'Ash', 0);
    sim.state.tick = tickAt(3, 0) + 10;
    ensureWeatherThrough(sim.state, 12);
    for (let d = 0; d <= 11; d++) {
      const row = sim.state.weatherTable[d - WARMUP_START]!;
      row.precipMm = 0;
      row.regime = 'normal';
      row.sky = 'clear';
    }
    expect(forecastHintFor(sim.state)).toBeNull();
    // The forecast window starts at the current day (3): rain on day 5 is "in 2 days".
    const day5 = sim.state.weatherTable[5 - WARMUP_START]!;
    day5.precipMm = 3;
    day5.sky = 'rain';
    day5.regime = 'wet';
    expect(forecastHintFor(sim.state)).toBe('rain in 2 days');
    sim.state.weatherTable[3 - WARMUP_START]!.precipMm = 4;
    expect(forecastHintFor(sim.state)).toBe('rain today');

    ash.belief.heardVoice = true;
    ash.belief.faith = 32;
    sim.state.publicLog.push({ tick: sim.state.tick, text: 'Ash learned WRITING.', people: [ash.id] });
    sim.state.prayers.push({ id: 7, humanId: ash.id, tick: sim.state.tick, text: 'Let the rain come.', status: 'open', chargedThroughDay: 0 });
    const payload = murmurPlanPayload(sim.state);
    const entry = payload.people.find((p) => p.name === 'Ash')!;
    expect(entry.latestAchievement).toBe('learned WRITING');
    expect(entry.unansweredPrayer).toBe('Let the rain come.');
    expect(entry.situation).toBeDefined();
    expect(payload.forecastHint).toBe('rain today');
  });
});
