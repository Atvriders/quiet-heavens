// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// C-PAGE-R4 §4. "Ash has worked out how to make fire." is true of the first person alive to know it. Whoever is taught, or
// learns by watching, gets the same event, and a village has a dozen such lessons a day: they are no news.
import { DEFAULT_WORLD_CONFIG, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { grant, tryTeach } from '../tech/discoveries.js';

type Learned = Extract<SimEvent, { type: 'human.discovered' }>;

describe('C-PAGE-R4: what is a discovery and what is a lesson', () => {
  it('only the first person alive to know something has discovered it', () => {
    const sim = Sim.create({ worldId: 'w_r4news', config: { ...DEFAULT_WORLD_CONFIG, seed: 5, size: 'S' } });
    const [x, y] = sim.state.map!.meadow;
    for (const [i, name] of ['Ash', 'Birch', 'Cedar'].entries()) sim.createHuman({ name, sex: i % 2 ? 'M' : 'F', x, y, surprise: true, ageYears: 30 });
    const [ash, birch, cedar] = sim.state.humans as [(typeof sim.state.humans)[0], (typeof sim.state.humans)[0], (typeof sim.state.humans)[0]];
    for (const h of sim.state.humans) h.knowledge = [];
    const learned = (): Array<[number, string, boolean | undefined]> =>
      (sim.state.eventBuffer ?? []).filter((e): e is Learned => e.type === 'human.discovered').map((e) => [e.humanId, e.discovery, e.first]);

    grant(sim.state, ash, 'FIRE');
    expect(learned()).toEqual([[ash.id, 'FIRE', true]]);
    for (let i = 0; i < 40 && birch.knowledge.length === 0; i++) tryTeach(sim.state, ash, birch);
    expect(learned()).toEqual([[ash.id, 'FIRE', true], [birch.id, 'FIRE', false]]);

    // When everybody who knew it is dead, whoever finds it out has discovered it again.
    ash.alive = false;
    birch.alive = false;
    grant(sim.state, cedar, 'FIRE');
    expect(learned().at(-1)).toEqual([cedar.id, 'FIRE', true]);
  });
});
