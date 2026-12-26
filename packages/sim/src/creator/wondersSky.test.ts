import { BIOMES, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { createStructure, STRUCTURE_DEFS } from '../build/basic.js';
import { weatherDay } from '../weather/table.js';
import { play, village } from '../../test/village.js';
import { Sim } from '../sim.js';

function skySim(): Sim {
  return Sim.create({
    worldId: 'w_wonders_sky',
    config: { ...DEFAULT_WORLD_CONFIG, seed: 3, size: 'S', vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false } },
  });
}

function addRoofs(sim: Sim): { lean: ReturnType<typeof createStructure>; hut: ReturnType<typeof createStructure> } {
  const [mx, my] = sim.state.map!.meadow;
  const size = sim.state.map!.size;
  let leanAt: [number, number] = [mx, my];
  let hutAt: [number, number] = [mx + 1, my];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (sim.state.map!.biome[y * size + x] === undefined) continue;
      if (Math.max(Math.abs(x - mx), Math.abs(y - my)) > 8) continue;
      if (x + 1 >= size) continue;
      if (sim.state.structures.some((s) => (s.x === x && s.y === y) || (s.x === x + 1 && s.y === y))) continue;
      leanAt = [x, y];
      hutAt = [x + 1, y];
      y = size;
      break;
    }
  }
  const lean = createStructure(sim.state, 'lean_to', leanAt[0], leanAt[1], null);
  lean.builtTick = 0;
  lean.progress = 100;
  const hut = createStructure(sim.state, 'hut', hutAt[0], hutAt[1], null);
  hut.builtTick = 0;
  hut.progress = 100;
  return { lean, hut };
}

describe('r6 C-WONDERS: the sky', () => {
  it('a called storm takes 25 condition a day from a lean-to and 10 from a hut', () => {
    const sim = skySim();
    const { lean, hut } = addRoofs(sim);
    sim.performWonder({ kind: 'storm' });
    sim.step(TICKS_PER_DAY);
    const leanLoss = 100 - lean.condition;
    const hutLoss = 100 - hut.condition;
    expect(Math.abs(leanLoss - (25 + STRUCTURE_DEFS.lean_to.decayPerDay))).toBeLessThanOrEqual(1.5);
    expect(Math.abs(hutLoss - (10 + STRUCTURE_DEFS.hut.decayPerDay))).toBeLessThanOrEqual(1.5);
  });

  it('a storm of the weather itself wears nothing down, and calm ends the wear in the same hour', () => {
    const sim = skySim();
    const { lean, hut } = addRoofs(sim);
    const today = weatherDay(sim.state, sim.state.tick === 0 ? 0 : Math.floor((sim.state.tick + 36) / TICKS_PER_DAY));
    today.sky = 'storm';
    today.precipMm = 30;
    today.windStrength = 3;
    delete today.override;
    sim.step(TICKS_PER_DAY);
    const naturalLeanLoss = 100 - lean.condition;
    const naturalHutLoss = 100 - hut.condition;
    expect(Math.abs(naturalLeanLoss - STRUCTURE_DEFS.lean_to.decayPerDay)).toBeLessThan(0.1);
    expect(Math.abs(naturalHutLoss - STRUCTURE_DEFS.hut.decayPerDay)).toBeLessThan(0.1);

    sim.performWonder({ kind: 'storm' });
    sim.step(6);
    const stormLeanLoss = 100 - lean.condition;
    const stormHutLoss = 100 - hut.condition;
    expect(Math.abs(stormLeanLoss - naturalLeanLoss - 25 / 24)).toBeLessThan(0.1);
    expect(Math.abs(stormHutLoss - naturalHutLoss - 10 / 24)).toBeLessThan(0.1);

    sim.performWonder({ kind: 'calm' });
    const beforeCalm = lean.condition;
    const beforeCalmHut = hut.condition;
    sim.step(6);
    expect(lean.condition).toBeCloseTo(beforeCalm, 5);
    expect(hut.condition).toBeCloseTo(beforeCalmHut, 5);
  });

  it('whoever walks to the light inspects what lies there', () => {
    const sim = village({ adults: 12, children: 0, seed: 3, size: 'S' });
    for (const h of sim.state.humans) h.traits.curiosity = 0.9;
    const map = sim.state.map!;
    const water = new Set(['ocean', 'shallows', 'lake', 'river', 'ford']);
    const land = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x < map.size && y < map.size && !water.has(BIOMES[map.biome[y * map.size + x]!]!);
    const [mx, my] = map.meadow;
    let light: [number, number] | null = null;
    let marker: { x: number; y: number } | null = null;
    for (let r = 0; r <= 8 && !light; r++) {
      for (let dy = -r; dy <= r && !light; dy++) {
        for (let dx = -r; dx <= r && !light; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = mx + dx;
          const y = my + dy;
          if (!land(x, y)) continue;
          for (const [ox, oy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
            const tx = x + ox;
            const ty = y + oy;
            if (!land(tx, ty)) continue;
            if (sim.state.structures.some((s) => (s.x === tx && s.y === ty) || (s.x === x && s.y === y))) continue;
            light = [x, y];
            marker = { x: tx, y: ty };
            break;
          }
        }
      }
    }
    expect(light).not.toBeNull();
    const landmarkId = 'light_test_landmark';
    map.landmarks.push({ id: landmarkId, kind: 'white_stone', displayName: 'the White Stone', x: marker!.x, y: marker!.y });
    sim.performWonder({ kind: 'guiding_light', x: light![0], y: light![1] });
    const { events } = play(sim, 5 * TICKS_PER_DAY + 6);
    const inspected = events.filter(
      (event) => event.type === 'human.inspected' && event.targetKind === 'landmark' && event.targetId === landmarkId,
    );
    expect(inspected.length).toBeGreaterThan(0);
  }, 60_000);
});
