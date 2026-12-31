// P15.6 C-ADVICE: questions of their own, and what a yes or a no does.
import { TICKS_PER_DAY, type Doubt, type MindRequest, type TalkFacts, type TalkState } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];

function at(): { p: ReturnType<typeof talkWith>; talk: TalkFacts; friend: TalkFacts['people'][number] } {
  const p = talkWith(parent);
  const talk = factsOf(p.req);
  talk.lacks = [];
  talk.state = null;
  talk.deal = null;
  talk.doubts = [];
  talk.voice.wonders = [];
  talk.voice.times = 2;
  talk.world.timeOfDay = 'day';
  talk.nature = [];
  const friend = talk.people.find((x) => x.tie === 'friend' && x.alive) ?? talk.people.find((x) => x.alive)!;
  const facts = p.req.payload.facts as { belief?: Record<string, unknown> } | undefined;
  if (facts?.belief) Object.assign(facts.belief, { heardVoice: true, trust: 0.8, faith: 70, stance: 0.6 });
  p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: 0.6, faith: 70, trust: 0.8 };
  return { p, talk, friend };
}

const stateWithWait = (talk: TalkFacts, turn: string, who: number, ageTicks = 0): TalkState => ({
  tick: talk.tick,
  matter: turn, facet: 'more', state: 'any', who: [], moment: null, day: null, thing: null,
  waits: { turn, tick: talk.tick - ageTicks, who },
  asked: [{ about: turn, tick: talk.tick - ageTicks }],
  name: null, you: [], words: [], hurt: null,
} as TalkState);

describe('R7 C-ADVICE: their own questions in the mind', () => {
  it('every second question of their own is about something real, and the same one waits ten days', () => {
    const { p, talk, friend } = at();
    const doubts: Doubt[] = [
      { what: 'makeup', who: { id: friend.id, name: friend.name }, thing: null },
      { what: 'rest', who: null, thing: null },
    ];
    talk.doubts = doubts;
    const own: Array<{ turn: string; who: number | null }> = [];
    const lines = ['It is a fine day.', 'I like your village.', 'You work hard.', 'I have thought of you.', 'I am glad that you live here.', 'The sky is clear.', 'Hello.', 'I am here with you.', 'Tell me more.'];
    for (let i = 0; i < 400 && own.length < 3; i++) {
      const ans = p.say(lines[i % lines.length]!, 10);
      const wait = ans.left.state.waits;
      if (wait && wait.turn.startsWith('turn.')) own.push({ turn: wait.turn, who: wait.who });
    }
    expect(own.length).toBeGreaterThanOrEqual(3);
    expect(own[0]).toEqual({ turn: 'turn.advice_makeup', who: friend.id });
    expect(own[1]!.turn.startsWith('turn.advice_')).toBe(false);
    expect(own[2]!.turn).toBe('turn.advice_rest');
    expect(own[2]!.who).toBeNull();

    // The same doubt waits ten days: five days ago it is skipped, eleven days ago it is asked again.
    const waited = (ageDays: number): { turn: string; who: number | null } | null => {
      const q = at();
      q.talk.doubts = [{ what: 'makeup', who: { id: q.friend.id, name: q.friend.name }, thing: null }];
      const now = q.talk.tick;
      q.talk.state = {
        tick: now, matter: 'day.now', facet: 'what', state: 'any', who: [], moment: null, day: null, thing: null,
        waits: null,
        asked: [
          { about: 'day.now/what', tick: now - 1 },
          { about: 'act.greet/what', tick: now - 1 },
          { about: 'turn.help', tick: now - ageDays * TICKS_PER_DAY },
          { about: 'turn.advice_makeup', tick: now - ageDays * TICKS_PER_DAY },
        ],
        name: null, you: [], words: [], hurt: null,
      } as TalkState;
      const lines = ['It is a fine day.', 'I like your village.', 'You work hard.', 'I have thought of you.', 'I am glad that you live here.', 'The sky is clear.', 'Hello.', 'I am here with you.', 'Tell me more.'];
      for (let i = 0; i < 60; i++) {
        const wait = q.p.say(lines[i % lines.length]!, 10).left.state.waits;
        if (wait && wait.turn.startsWith('turn.')) return { turn: wait.turn, who: wait.who };
      }
      return null;
    };
    expect(waited(5)?.turn).not.toBe('turn.advice_makeup');
    expect(waited(11)).toEqual({ turn: 'turn.advice_makeup', who: friend.id });
  });

  it('yes sends them off to that person, no does not', () => {
    const yesBase = at();
    yesBase.talk.doubts = [{ what: 'makeup', who: { id: yesBase.friend.id, name: yesBase.friend.name }, thing: null }];
    yesBase.talk.state = stateWithWait(yesBase.talk, 'turn.advice_makeup', yesBase.friend.id);
    const yes = yesBase.p.say('Yes.', 10);
    expect(yes.ids.join()).toContain('turn.advice_makeup/more/yes');
    expect(yes.left.errand).toMatchObject({ act: 'TALK', target: yesBase.friend.name, then: 'peace' });
    expect(yes.left.state.waits).toBeNull();

    const noBase = at();
    noBase.talk.doubts = [{ what: 'makeup', who: { id: noBase.friend.id, name: noBase.friend.name }, thing: null }];
    noBase.talk.state = stateWithWait(noBase.talk, 'turn.advice_makeup', noBase.friend.id);
    const no = noBase.p.say('No.', 10);
    expect(no.ids.join()).toContain('turn.advice_makeup/more/no');
    expect(no.left.errand).toBeNull();
    expect(no.left.state.waits).toBeNull();
  });

  it('after a day a yes is only a yes', () => {
    const { p, talk, friend } = at();
    talk.doubts = [{ what: 'makeup', who: { id: friend.id, name: friend.name }, thing: null }];
    talk.state = stateWithWait(talk, 'turn.advice_makeup', friend.id, TICKS_PER_DAY + 1);
    const old = p.say('Yes.', 10);
    expect(old.left.errand).toBeNull();
    expect(old.ids.join()).not.toContain('turn.advice_makeup/more/yes');
  });
});
