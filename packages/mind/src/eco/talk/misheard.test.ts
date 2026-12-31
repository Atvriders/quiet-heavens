// P15.8: what they still mishear.
import type { MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];
type Talk = ReturnType<typeof talkWith>;

const ready = (start = parent): Talk => {
  const p = talkWith(start);
  const talk = factsOf(p.req);
  talk.lacks = [];
  talk.state = null;
  talk.deal = null;
  talk.voice.wonders = [];
  talk.world.timeOfDay = 'day';
  talk.village.known = ['MASONRY', 'CARVING'];
  const facts = p.req.payload.facts as { belief?: Record<string, unknown> } | undefined;
  if (facts?.belief) Object.assign(facts.belief, { heardVoice: true, trust: 0.8, faith: 70, stance: 0.6 });
  p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: 0.6, faith: 70, trust: 0.8 };
  return p;
};

describe('R7 what they still mishear', () => {
  it('nobody talks with a friend they do not have, or is proud of children they do not have', () => {
    const noFriend = structuredClone(parent);
    const talk = factsOf(noFriend);
    talk.people = talk.people.filter((p) => p.tie !== 'friend');
    const p = talkWith(noFriend);
    p.say('I have no friend.');
    const a = p.say('What do you talk about?');
    expect(a.ids.join(), a.text).toContain('person.talk');
    expect(a.ids.join(), a.text).not.toContain('person.talk/what/any');
    expect(a.text).not.toMatch(/\b(?:Asha|Bay|Cedar|Rowan|Heron|Briar|Crane)\b/);

    const noChild = structuredClone(parent);
    const talk2 = factsOf(noChild);
    talk2.people = talk2.people.filter((p) => p.tie !== 'child');
    const q = talkWith(noChild);
    q.say('I have no children.');
    const b = q.say('Are you proud of them?');
    expect(b.ids.join(), b.text).not.toContain('self.proud/what/child');
    expect(b.ids.join(), b.text).toMatch(/self\.proud\/what\/none/);
    expect(b.text).not.toMatch(/\b(?:son|daughter|child|children)\b/i);
  });

  it('"Alone?" asks about the way they went', () => {
    const p = talkWith(parent);
    const q = p.say('What did you do yesterday?');
    expect(q.left.state.matter, q.text).toBe('day.before');
    const a = p.say('Alone?');
    expect(a.left.state.matter, a.text).toBe('day.before');
    expect(a.left.state.facet, a.text).toBe('who');
    expect(a.ids.join(), a.text).toMatch(/day\.before\/who\/(?:alone|some):/);
  });

  it('"Have I helped you?" is answered from what the voice has done, and honestly when it was nothing', () => {
    const p = ready();
    const talk = factsOf(p.req);
    talk.voice.wonders = [];
    talk.voice.promises = [];
    talk.voice.prayers = [];
    talk.voice.foretold = [];
    talk.deal = null;
    talk.life = talk.life.filter((m) => !['wonder', 'kept', 'came_true', 'answered'].includes(m.kind));
    const nothing = p.say('Have I helped you?');
    expect(nothing.ids.join(), nothing.text).toMatch(/voice\.(?:help|wonders|good)\/.*\/none:/);
    expect(nothing.text.toLowerCase()).toMatch(/not yet|nothing|never|no\b/);

    const wonder = ready();
    const tw = factsOf(wonder.req);
    tw.voice.wonders = [{ kind: 'wonder', tick: tw.tick - 100, part: 'saw', who: [], where: null, thing: 'rain', count: null, weight: 8 }];
    const w = wonder.say('What have I done for you?');
    expect(w.ids.join(), w.text).toMatch(/voice\.(?:help|wonders)\/what\//);
    expect(w.text.toLowerCase(), w.text).toContain('rain');

    const promise = ready();
    const tp = factsOf(promise.req);
    tp.voice.promises = [{ text: 'I will send rain.', status: 'kept', tick: tp.tick - 100 }];
    const pr = promise.say('Have I helped you?');
    expect(pr.ids.join(), pr.text).toMatch(/voice\.(?:help|wonders)\/what\//);
    expect(pr.text.toLowerCase(), pr.text).toContain('rain');

    const deal = ready();
    const td = factsOf(deal.req);
    td.deal = { act: 'BUILD', who: null, wonder: 'rain', first: 'they', done: true, tick: td.tick - 100 };
    const de = deal.say('Have I helped you?');
    expect(de.ids.join(), de.text).toMatch(/voice\.(?:help|wonders)\/what\//);
    expect(de.text.toLowerCase(), de.text).toContain('rain');

    const foretold = ready();
    const tf = factsOf(foretold.req);
    tf.voice.foretold = [{ what: 'rain', who: null, tick: tf.tick - 100, dueTick: tf.tick, status: 'came' }];
    const fo = foretold.say('Have I helped you?');
    expect(fo.ids.join(), fo.text).toMatch(/voice\.(?:help|wonders)\/what\//);
    expect(fo.text.toLowerCase(), fo.text).toContain('rain');

    const prayer = ready();
    const tq = factsOf(prayer.req);
    tq.voice.prayers = [{ text: 'Let the fever leave my son.', tick: tq.tick - 100, open: false }];
    const pa = prayer.say('Have I helped you?');
    expect(pa.ids.join(), pa.text).toMatch(/voice\.(?:help|wonders)\/what\//);
    expect(pa.text.toLowerCase(), pa.text).toMatch(/fever|prayer|heard/);
  });

  it('a nod changes nothing', () => {
    const p = talkWith(parent);
    p.say('What did you do yesterday?');
    const before = { ...factsOf(p.req).state! };
    for (const nod of ['Hm.', 'I see.', 'Really?']) {
      const a = p.say(nod);
      expect(a.ids.join(), `${nod} ${a.text}`).toMatch(/act\.(?:ok|silence|meaning)|lost\//);
      expect(a.ids.join(), `${nod} ${a.text}`).not.toContain('turn.');
      expect(factsOf(p.req).state).toMatchObject({ matter: before.matter, facet: before.facet, state: before.state, who: before.who, day: before.day });
    }
  });

  it('"And if I do not?" is about the deal that was offered', () => {
    const p = ready();
    const offered = p.say('If I send rain, will you build me a temple?');
    expect(offered.left.deal, offered.text).not.toBeNull();
    expect(offered.left.deal!.act).toBe('BUILD');
    const next = p.say("And if I don't?");
    expect(next.ids.join(), next.text).toContain('deal/');
    expect(next.left.state.matter, next.text).toBe('deal');
    expect(next.text.toLowerCase(), next.text).toMatch(/deal|rain|temple/);
  });

  it('why they stopped praying is only answered by somebody who did', () => {
    const still = talkWith(parent);
    const ts = factsOf(still.req);
    ts.days = [
      { ago: 0, did: [{ act: 'PRAY', times: 1, where: 'at home', why: 'voice', with: [], got: null }], told: null },
      { ago: 1, did: [{ act: 'PRAY', times: 1, where: 'at home', why: 'voice', with: [], got: null }], told: null },
    ];
    const no = still.say('Why did you stop praying?');
    expect(no.ids.join(), no.text).toContain('voice.trust/why/still');

    const stopped = talkWith(parent);
    const tp = factsOf(stopped.req);
    tp.days = [
      { ago: 0, did: [], told: null },
      { ago: 1, did: [], told: null },
      { ago: 4, did: [{ act: 'PRAY', times: 2, where: 'at home', why: 'voice', with: [], got: null }], told: null },
    ];
    const yes = stopped.say('Why did you stop praying?');
    expect(yes.ids.join(), yes.text).toContain('voice.trust/why/stopped');
    expect(yes.text.toLowerCase(), yes.text).not.toContain('still pray');
  });

  it('what the voice has told them is not what it said just now', () => {
    const p = talkWith(parent);
    const talk = factsOf(p.req);
    talk.voice.told = [
      { text: 'What have I told you?', tick: talk.tick - 1 },
      { text: 'Be kind to one another.', tick: talk.tick - 300 },
    ];
    const a = p.say('What have I told you?');
    expect(a.ids.join(), a.text).toContain('voice.told/what/some');
    expect(a.text.toLowerCase(), a.text).not.toContain('what have i told you');
    expect(a.text.toLowerCase(), a.text).toContain('kind');
  });

  it('asked whether they trust themselves they notice it', () => {
    const p = talkWith(parent);
    const name = parent.persons[0]!.name;
    const a = p.say(`Do you trust ${name}?`);
    expect(a.left.state.matter, a.text).toMatch(/^self\./);
    expect(a.left.state.matter, a.text).not.toBe('voice.trust');
    expect(a.ids.join(), a.text).toContain('self.trust');
    expect(a.text.toLowerCase(), a.text).toMatch(/myself|self|own|me\b/);
  });

  // Found in the review of 2.2.0: with nobody to make up with, they went off to make peace with nobody.
  it('"You should forgive them" is about whoever they are at odds with, and nobody sets out when there is nobody', () => {
    const calm = ready();
    for (const x of factsOf(calm.req).people) Object.assign(x, { open: undefined, liking: Math.max(x.liking, 15), tie: x.tie === 'rival' ? 'friend' : x.tie });
    const a = calm.say('You should forgive them.');
    expect(a.left.errand, a.text).toBeNull();
    expect(a.ids.join(), a.text).toContain('village.cold/who/none');

    const cross = ready();
    const people_ = factsOf(cross.req).people;
    for (const x of people_) Object.assign(x, { open: undefined, liking: Math.max(x.liking, 15), tie: x.tie === 'rival' ? 'friend' : x.tie });
    const foe = people_.find((x) => x.alive && !['partner', 'child', 'parent', 'sibling'].includes(x.tie))!;
    Object.assign(foe, { open: true, liking: -45, tie: 'rival' });
    const b = cross.say('You should forgive them.');
    expect(b.left.errand, b.text).toMatchObject({ act: 'TALK', target: foe.name, then: 'peace' });
    const c = cross.say('Make up with ' + foe.name + '.');
    expect(c.left.errand, c.text).toMatchObject({ act: 'TALK', target: foe.name, then: 'peace' });

    const none = calm.say('If you make up with them, I will send rain.');
    expect(none.left.deal, none.text).toBeNull();
    const some = cross.say('If you make up with them, I will send rain.');
    if (some.left.deal) expect(some.left.deal, some.text).toMatchObject({ act: 'TALK', target: foe.name, then: 'peace' });
  });
});
