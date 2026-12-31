// P15.4 C-WORKS: a temple, a shrine, a ship or a raft for the voice.
import type { MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];

function at(known: string[]): ReturnType<typeof talkWith> {
  const p = talkWith(parent);
  const talk = factsOf(p.req);
  talk.village.known = known;
  talk.village.building = null;
  talk.village.stands = [];
  return p;
}

describe('R7 C-WORKS: work for the voice, in the mind', () => {
  it('a temple, a shrine where nobody can cut stone, and an honest no', () => {
    const temple = at(['MASONRY']);
    const built = temple.say('Build me a temple.', 10);
    expect(built.ids.join()).toContain('ask.temple/what/yes');
    expect(built.text).toMatch(/temple/i);
    expect(built.left.errand).toMatchObject({ act: 'BUILD', target: 'temple' });

    const shrine = at(['CARVING']);
    const offered = shrine.say('Build me a temple.', 10);
    expect(offered.ids.join()).toContain('ask.temple/what/yes');
    expect(offered.text).toMatch(/shrine/i);
    expect(offered.left.errand).toMatchObject({ act: 'BUILD', target: 'shrine' });

    const none = at([]);
    const noSkill = none.say('Build a shrine.', 10);
    expect(noSkill.ids.join()).toContain('ask.temple/what/no_skill');
    expect(noSkill.text).toMatch(/shrine/i);
    expect(noSkill.left.errand).toBeNull();

    let refused: ReturnType<typeof at>['say'] extends (...a: never[]) => infer R ? R : never;
    for (let seed = 1; seed <= 30; seed++) {
      const p = talkWith(parent, seed);
      const talk = factsOf(p.req);
      talk.village.known = ['MASONRY'];
      talk.village.building = null;
      talk.village.stands = [];
      talk.nature = ['pride', '-empathy'];
      const facts = p.req.payload.facts as { belief?: Record<string, unknown> };
      if (facts.belief) Object.assign(facts.belief, { stance: -0.6, trust: 0.1, heardVoice: true });
      p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: -0.6 };
      const ans = p.say('Build me a temple.', 10);
      if (ans.ids.join().includes('ask.temple/what/no')) { refused = ans; break; }
    }
    expect(refused!.ids.join()).toContain('ask.temple/what/no');
    expect(refused!.left.errand).toBeNull();
  });

  it('a ship, and a raft where nobody can carve', () => {
    const ship = at(['CARVING', 'RAFT']);
    const built = ship.say('Build a ship.', 10);
    expect(built.ids.join()).toContain('ask.boat/what/yes');
    expect(built.text).toMatch(/ship/i);
    expect(built.left.errand).toMatchObject({ act: 'BUILD', target: 'ship' });

    const raft = at(['RAFT']);
    const offered = raft.say('Build a ship.', 10);
    expect(offered.ids.join()).toContain('ask.boat/what/yes');
    expect(offered.text).toMatch(/raft/i);
    expect(offered.left.errand).toMatchObject({ act: 'BUILD', target: 'raft' });
  });

  it('"How far is my temple?" is answered while they build', () => {
    const p = at(['MASONRY']);
    const talk = factsOf(p.req);
    talk.errand = { act: 'BUILD', who: null, thing: 'temple', step: 'BUILD' };
    const answer = p.say('How far is my temple?', 10);
    expect(answer.ids.join()).toContain('ask.temple/is/going');
    expect(answer.text).toMatch(/temple/i);
  });
});
