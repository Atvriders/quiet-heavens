import { DEFAULT_WORLD_CONFIG, Rng } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import type { StoryState } from '../core/state.js';
import { biomeNameOf } from '../humans/path.js';
import { kill } from '../humans/life.js';
import { applyRetellText } from '../story/stories.js';
import { burnArtifactsAt } from './relics.js';

const LONG_TEXT =
  'The stone remembers the day the river rose and the people carried the words of the Maker across the water to the far shore where the fires were lit and the children listened until morning came. '.repeat(
    4,
  );

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p105s20', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function spawn(sim: Sim, name: string, x: number, y: number): Human {
  const map = sim.state.map!;
  const ok = (px: number, py: number) =>
    px >= 0 && py >= 0 && px < map.size && py < map.size &&
    !['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[py * map.size + px]!));
  let tx = x;
  let ty = y;
  if (!ok(tx, ty)) {
    let best = Infinity;
    for (let py = 0; py < map.size; py++) {
      for (let px = 0; px < map.size; px++) {
        if (!ok(px, py)) continue;
        const d = Math.max(Math.abs(px - x), Math.abs(py - y));
        if (d < best) {
          best = d;
          tx = px;
          ty = py;
        }
      }
    }
  }
  const id = sim.createHuman({ name, sex: 'F', x: tx, y: ty, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function seedWithRng(preds: Array<(v: number) => boolean>, stream: string): [number, number, number, number] {
  for (let seed = 1; seed < 50000; seed++) {
    const rng = Rng.fromSeed(seed, stream);
    let ok = true;
    for (const p of preds) if (!p(rng.next())) ok = false;
    if (ok) return Rng.fromSeed(seed, stream).s;
  }
  throw new Error('no seed');
}

describe('S20 Keepsake', () => {
  it('a stele burned beside a follower leaves a chip; the holder retells without loss and the relic passes to kin', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const leader = spawn(sim, 'Ash', mx, my);
    sim.state.messengerId = leader.id;
    const holder = spawn(sim, 'Cedar', mx + 1, my);
    holder.belief.messenger = { messengerId: leader.id, status: 'follower' };
    const kin = spawn(sim, 'Birch', mx + 2, my);
    holder.partnerId = kin.id;
    kin.partnerId = holder.id;
    const story: StoryState = {
      id: 100,
      originKind: 'event',
      originalText: LONG_TEXT,
      originTick: sim.state.tick,
      importance: 9,
      versions: [
        {
          holderId: holder.id, text: LONG_TEXT, fidelity: 1, generation: holder.generation,
          learnedTick: sim.state.tick, fromId: null, written: true,
        },
      ],
    };
    sim.state.stories.push(story);
    const stele = {
      id: ++sim.state.counters.artifact!,
      kind: 'stele' as const,
      makerId: leader.id,
      x: holder.x,
      y: holder.y,
      createdTick: sim.state.tick,
      deityId: null,
      text: LONG_TEXT.slice(0, 120),
      storyId: story.id,
    };
    sim.state.artifacts.push(stele);
    sim.state.rng.life = seedWithRng([(v) => v < 0.9], 's20-chip');
    sim.state.eventBuffer.splice(0);
    const chips = burnArtifactsAt(sim.state, stele.x, stele.y, 1);
    expect(chips).toHaveLength(1);
    const events = sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
    expect(events.some((e) => e.type === 'relic.made' && e.holderId === holder.id)).toBe(true);
    expect(sim.state.artifacts.some((a) => a.id === stele.id)).toBe(false);
    // Three retellings with no fidelity loss.
    const listeners = ['Dara', 'Enid', 'Fira'].map((n, i) => spawn(sim, n, mx + 3 + i, my));
    for (let round = 0; round < 3; round++) {
      const listener = listeners[round]!;
      applyRetellText(sim.state, holder, story, [listener.id], LONG_TEXT);
      const v = story.versions.find((x) => x.holderId === listener.id)!;
      expect(v.fidelity).toBe(1);
      expect(v.text).toBe(LONG_TEXT);
    }
    // At the holder's death the chip passes to the closest kin.
    const chip = holder.inventory.find((i) => i.relic)!;
    expect(chip.relic!.storyId).toBe(story.id);
    kill(sim.state, holder, 'illness');
    const passed = kin.inventory.find((i) => i.relic);
    expect(passed).toBeDefined();
    expect(passed!.relic!.storyId).toBe(story.id);
    expect(passed!.relic!.holders).toEqual([holder.id, kin.id]);
  });
});
