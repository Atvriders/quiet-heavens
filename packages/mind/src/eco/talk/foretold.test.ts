// P15.3 C-FORETOLD: what the voice announced, in the mind.
import type { ForetoldKnown, MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { ECO_SCHEMAS } from '../../schemas.js';
import { EcoEngine } from '../engine.js';
import { extractFeatures } from '../features.js';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];

function ask(foretold: ForetoldKnown[], message = 'Was I right?', start = parent) {
  const p = talkWith(start);
  factsOf(p.req).voice.foretold = foretold;
  return p.say(message, 10);
}

describe('R7 C-FORETOLD: what the voice announced, in the mind', () => {
  it('the words for later are written lines, and the answer is the same as without them', () => {
    const withIt = talkWith(parent);
    const talk = factsOf(withIt.req);
    talk.voice.foretold = [{ what: 'rain', who: null, tick: talk.tick + 1, dueTick: talk.tick + 200, status: 'open' }];
    const spoken = withIt.say('It will rain tomorrow.', 10);
    const without = talkWith(parent).say('It will rain tomorrow.', 10);
    expect(spoken.text).toBe(without.text);
    expect(spoken.left.foretold).not.toBeNull();
    expect(spoken.left.foretold!.came).toMatch(/rained/i);
    expect(spoken.left.foretold!.not).toMatch(/rain/i);
    expect(spoken.left.foretold!.came).not.toBe(spoken.left.foretold!.not);
    expect(without.left.foretold).toBeNull();

    const death = talkWith(parent);
    const dt = factsOf(death.req);
    dt.voice.foretold = [{ what: 'death', who: dt.people[0] ? { id: dt.people[0].id, name: dt.people[0].name } : null, tick: dt.tick + 1, dueTick: dt.tick + 200, status: 'open' }];
    const d = death.say('You will die tomorrow.', 10);
    expect(d.left.foretold).not.toBeNull();
    expect(d.left.foretold!.not).toContain(dt.people[0]!.name);
  });

  it('"Was I right?" is answered by what happened', () => {
    const none = ask([]);
    expect(none.ids.join()).toContain('event.foretold/is/none');

    const came = ask([{ what: 'rain', who: null, tick: 0, dueTick: 100, status: 'came' }]);
    expect(came.ids.join()).toContain('event.foretold/is/came');
    expect(came.text).toMatch(/rained/i);

    const not = ask([{ what: 'storm', who: null, tick: 0, dueTick: 100, status: 'not' }]);
    expect(not.ids.join()).toContain('event.foretold/is/not');
    expect(not.text).toMatch(/storm/i);

    const open = ask([{ what: 'storm', who: null, tick: 0, dueTick: 100, status: 'open' }]);
    expect(open.ids.join()).toContain('event.foretold/is/open');
    expect(open.text).toMatch(/storm/i);

    const peopleIn = factsOf(structuredClone(parent)).people;
    const other = peopleIn[0]!;
    const spared = ask([{ what: 'death', who: { id: other.id, name: other.name }, tick: 0, dueTick: 100, status: 'not' }]);
    expect(spared.ids.join()).toContain('event.foretold/is/spared');
    expect(spared.text).toContain(other.name);

    // The newest one that is decided counts, not a newer open one.
    const mixed = ask([
      { what: 'storm', who: null, tick: 20, dueTick: 100, status: 'open' },
      { what: 'rain', who: null, tick: 10, dueTick: 90, status: 'not' },
    ]);
    expect(mixed.ids.join()).toContain('event.foretold/is/not');
    expect(mixed.ids.join()).not.toContain('event.foretold/is/open');
  });

  it('an answer of an AI model carries no words for later', () => {
    const req = structuredClone(parent);
    const payload = req.payload as Record<string, unknown>;
    delete payload.talk;
    const raw = new EcoEngine().complete(req, [], extractFeatures(req, [], 7));
    const out = ECO_SCHEMAS.REPLY.parse(raw) as { left?: unknown };
    expect(out.left).toBeUndefined();
  });
});
