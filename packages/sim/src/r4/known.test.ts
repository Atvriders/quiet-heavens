// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-ECO-R4 §7: what a mind is told about its village. A child or a newcomer who cannot make fire still lives beside
// people who can, so a request says what anybody alive in the speaker's people knows, not only what the speaker knows.
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, type Discovery } from '@qh/contracts';
import { Sim, murmurPlanPayload } from '../index.js';
import { personContext } from '../mind/context.js';
import { groupKnowledge } from '../tech/discoveries.js';

describe('C-ECO-R4 §7: what the village knows', () => {
  it('a request carries the knowledge of the living of that people, and of no other', () => {
    const sim = Sim.create({ worldId: 'w_r4known', config: { ...DEFAULT_WORLD_CONFIG, seed: 4, size: 'S' } });
    const [x, y] = sim.state.map!.meadow;
    const [ash, birch, cedar] = ['Ash', 'Birch', 'Cedar'].map((name, i) => {
      const { humanId } = sim.createHuman({ name, sex: i % 2 ? 'M' : 'F', x: x + i, y, surprise: true });
      return sim.state.humans.find((h) => h.id === humanId)!;
    }) as [(typeof sim.state.humans)[number], (typeof sim.state.humans)[number], (typeof sim.state.humans)[number]];
    expect(personContext(sim.state, ash).peopleKnowledge).toEqual([]);
    birch.knowledge.push('FIRE', 'SPEAR');
    cedar.knowledge.push('FISHING');
    expect(personContext(sim.state, ash).knowledge).toEqual([]);
    expect(personContext(sim.state, ash).peopleKnowledge!.sort()).toEqual(['FIRE', 'FISHING', 'SPEAR']);
    // The Murmur hears about everybody.
    expect(murmurPlanPayload(sim.state).known.sort()).toEqual(['FIRE', 'FISHING', 'SPEAR']);
    // Another people's skills are not theirs, and what nobody alive knows is forgotten.
    cedar.peopleId = 99;
    birch.alive = false;
    ash.knowledge.push('BASKETRY');
    expect(personContext(sim.state, ash).peopleKnowledge).toEqual(['BASKETRY']);
    expect(groupKnowledge(sim.state)).toEqual<Discovery[]>(['BASKETRY', 'FISHING']);
  });
});
