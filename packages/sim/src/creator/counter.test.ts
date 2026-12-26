import { INTERVENTION_ACTS, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { recordIntervention } from './interventions.js';
import { village } from '../../test/village.js';

describe('r6 C-COUNTER: the acts and what came of them', () => {
  it('a moved sign is counted with its new place and who was near, an idea with its person', () => {
    const sim = village({ adults: 4, children: 0, seed: 3 });
    const map = sim.state.map!;
    const [mx, my] = map.meadow;
    const humans = sim.state.humans;
    humans[0]!.x = mx;
    humans[0]!.y = my;
    humans[1]!.x = mx + 5;
    humans[1]!.y = my;
    const farX = mx + 15 < map.size ? mx + 15 : mx - 15;
    humans[2]!.x = farX;
    humans[2]!.y = my;
    humans[3]!.x = farX;
    humans[3]!.y = my;

    const stone = sim.state.nodes.find((n) => n.kind === 'stone')!;
    expect(stone).toBeDefined();
    sim.state.facts.push({
      id: ++sim.state.counters.fact!,
      object: { kind: 'node', id: stone.id },
      kind: 'flaw',
      text: 'a crack runs through it',
      revealBy: 'BREAK',
      revealed: false,
      revealedTick: null,
    });
    sim.moveSign(stone.id, mx, my, 'node');
    const sign = sim.state.acts!.at(-1)!;
    expect(sign).toMatchObject({ act: 'sign', x: mx, y: my, targetId: null, witnesses: 2 });
    const signRow = sim.views.interventions().acts[0]!;
    expect(signRow).toMatchObject({
      act: 'sign',
      summary: `Moved a sign, at ${mx}, ${my}.`,
      place: { x: mx, y: my },
      witnesses: 2,
    });

    sim.createHerald();
    const herald = sim.state.acts!.at(-1)!;
    expect(herald).toMatchObject({ act: 'herald', x: null, y: null, targetId: null });
    sim.giveHeraldIdea(humans[0]!.id, 'build a house');
    for (let i = 0; i < 200 && !sim.state.acts!.some((a) => a.act === 'herald_idea'); i++) sim.step(1);
    const idea = sim.state.acts!.find((a) => a.act === 'herald_idea')!;
    expect(idea).toBeDefined();
    expect(idea.targetId).toBe(humans[0]!.id);
    const ideaRow = sim.views.interventions().acts.find((a) => a.act === 'herald_idea')!;
    expect(ideaRow).toMatchObject({
      act: 'herald_idea',
      summary: `Sent an idea, for ${humans[0]!.name}.`,
      target: { id: humans[0]!.id, name: humans[0]!.name, alive: true },
    });
  });

  it('an act from before a time skip keeps null for the faith ten days later', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, food: 30 });
    sim.performWonder({ kind: 'rain' });
    const early = sim.state.acts![0]!;
    sim.step(11 * TICKS_PER_DAY);
    expect(typeof early.faithAfter10d).toBe('number');

    sim.performWonder({ kind: 'rain' });
    const late = sim.state.acts!.at(-1)!;
    expect(late.tick).toBeGreaterThan(0);
    sim.runEra(1);
    sim.step(TICKS_PER_DAY);
    expect(late.faithAfter10d).toBeNull();
  });

  it('total is the sum of all kinds plus uncounted, after 40 acts of 12 kinds', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const kinds = INTERVENTION_ACTS.slice(0, 12);
    for (let i = 0; i < 40; i++) recordIntervention(sim.state, kinds[i % kinds.length]!, i);
    const tally = sim.views.interventions().tally;
    const counted = tally.acts.reduce((n, a) => n + a.count, 0);
    expect(tally.total).toBe(40);
    expect(counted).toBe(40);
    expect(tally.uncounted).toBe(0);
    expect(counted + tally.uncounted).toBe(tally.total);
    expect(tally.acts.filter((a) => a.count > 0)).toHaveLength(12);

    sim.state.interventions = 43;
    const withUnknown = sim.views.interventions().tally;
    expect(withUnknown.uncounted).toBe(3);
    expect(withUnknown.acts.reduce((n, a) => n + a.count, 0) + withUnknown.uncounted).toBe(withUnknown.total);
  });
});
