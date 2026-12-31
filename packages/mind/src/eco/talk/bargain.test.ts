// P15.5 C-DEAL: agreeing, refusing, doubting and a second offer in the mind.
import type { MindRequest, TalkFacts } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];

function at(): ReturnType<typeof talkWith> {
  const p = talkWith(parent);
  const talk: TalkFacts = factsOf(p.req);
  talk.lacks = [];
  talk.state = null;
  talk.deal = null;
  talk.voice.wonders = [];
  talk.world.timeOfDay = 'day';
  talk.nature = [];
  const facts = p.req.payload.facts as { belief?: Record<string, unknown> } | undefined;
  if (facts?.belief) Object.assign(facts.belief, { heardVoice: true, trust: 0.8, faith: 70, stance: 0.6 });
  p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: 0.6, faith: 70, trust: 0.8 };
  return p;
}

const dealText = 'If you gather wood today, I will send rain.';

describe('R7 C-DEAL: bargains in the mind', () => {
  it('they agree, refuse, doubt, or cannot', () => {
    const yes = at().say(dealText, 10);
    expect(yes.ids.join()).toContain('deal/what/first');
    expect(yes.left.errand).toBeNull();
    expect(yes.left.deal).toMatchObject({ act: 'GATHER_WOOD', wonder: 'rain', first: 'they' });
    expect(yes.left.deal!.done).toMatch(/\S/);
    expect(yes.left.deal!.failed).toMatch(/\S/);
    expect(yes.left.deal!.lacking).toMatch(/\S/);
    expect(yes.left.deal!.late).toMatch(/\S/);
    expect(yes.left.deal!.kept).toMatch(/\S/);

    let refused: ReturnType<typeof at>['say'] extends (...a: never[]) => infer R ? R : never;
    for (let seed = 1; seed <= 80; seed++) {
      const p = talkWith(parent, seed);
      const talk = factsOf(p.req);
      talk.lacks = [];
      talk.state = null;
      talk.deal = null;
      talk.voice.wonders = [];
      talk.world.timeOfDay = 'day';
      talk.nature = ['pride', '-empathy'];
      const facts = p.req.payload.facts as { belief?: Record<string, unknown> } | undefined;
      if (facts?.belief) Object.assign(facts.belief, { heardVoice: true, trust: 0.1, faith: 20, stance: -0.1 });
      p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: -0.1, faith: 20, trust: 0.1 };
      const answer = p.say(dealText, 10);
      if (answer.ids.join().includes('deal/what/no')) { refused = answer; break; }
    }
    expect(refused!.ids.join()).toContain('deal/what/no');
    expect(refused!.left.deal).toBeNull();

    let doubted: ReturnType<typeof at>['say'] extends (...a: never[]) => infer R ? R : never;
    for (let seed = 1; seed <= 80; seed++) {
      const p = talkWith(parent, seed);
      const talk = factsOf(p.req);
      talk.lacks = [];
      talk.state = null;
      talk.deal = null;
      talk.voice.wonders = [];
      talk.world.timeOfDay = 'day';
      talk.nature = [];
      const facts = p.req.payload.facts as { belief?: Record<string, unknown> } | undefined;
      if (facts?.belief) Object.assign(facts.belief, { heardVoice: true, trust: 0.1, faith: 0, stance: -0.6 });
      p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: -0.6, faith: 0, trust: 0.1 };
      const answer = p.say(dealText, 10);
      if (answer.ids.join().includes('deal/what/doubt')) { doubted = answer; break; }
    }
    expect(doubted!.ids.join()).toContain('deal/what/doubt');
    expect(doubted!.left.deal).toMatchObject({ first: 'voice' });

    const noSkill = at();
    factsOf(noSkill.req).lacks = [{ act: 'GATHER_WOOD', lack: 'how' }];
    const cannot = noSkill.say(dealText, 10);
    expect(cannot.ids.join()).toContain('deal/what/cannot');
    expect(cannot.left.deal).toBeNull();
  });

  it('whoever doubts the voice wants to see its part first', () => {
    let answered: ReturnType<typeof at>['say'] extends (...a: never[]) => infer R ? R : never;
    for (let seed = 1; seed <= 80; seed++) {
      const p = talkWith(parent, seed);
      const talk = factsOf(p.req);
      talk.lacks = [];
      talk.state = null;
      talk.deal = null;
      talk.voice.wonders = [];
      talk.world.timeOfDay = 'day';
      talk.nature = [];
      const facts = p.req.payload.facts as { belief?: Record<string, unknown> } | undefined;
      if (facts?.belief) Object.assign(facts.belief, { heardVoice: true, trust: 0.1, faith: 0, stance: -0.6 });
      p.req.payload.belief = { ...(p.req.payload.belief as object | undefined), stance: -0.6, faith: 0, trust: 0.1 };
      const answer = p.say(dealText, 10);
      if (answer.left.deal) { answered = answer; break; }
    }
    expect(answered!.ids.join()).toContain('deal/what/doubt');
    expect(answered!.left.deal).toMatchObject({ first: 'voice', wonder: 'rain', act: 'GATHER_WOOD' });
    expect(answered!.left.deal!.late).toBe('');
    expect(answered!.left.deal!.kept).toBe('');
  });

  it('"Do we have a deal?" is answered, and a second offer waits for the first', () => {
    const p = at();
    const none = p.say('Do we have a deal?', 10);
    expect(none.ids.join()).toContain('deal/is/none');

    const first = p.say(dealText, 10);
    expect(first.left.deal).not.toBeNull();
    const talk = factsOf(p.req);
    const d = first.left.deal!;
    talk.deal = { act: d.act, who: d.target, wonder: d.wonder, first: d.first, done: false, tick: talk.tick };
    const open = p.say('Do we have a deal?', 10);
    expect(open.ids.join()).toContain('deal/is/open');
    expect(open.text).toMatch(/deal|rain|wood/i);
    const second = p.say(dealText, 10);
    expect(second.ids.join()).toContain('deal/is/open');
    expect(second.left.deal).toBeNull();
  });

  it('a deal that is over is not forgotten: they know how it ended', () => {
    const asked = (ended: 'kept' | 'broken' | 'failed', days: number, text = 'What about our deal?') => {
      const p = at();
      const talk = factsOf(p.req);
      talk.lastDeal = { act: 'GATHER_WOOD', who: null, wonder: 'rain', ended, tick: talk.tick - days * 144 };
      return p.say(text, 10);
    };
    expect(asked('kept', 1).ids.join()).toContain('deal/next/kept');
    expect(asked('kept', 1).text).toMatch(/rain/i);
    expect(asked('kept', 1, 'Do we have a deal?').ids.join()).toContain('deal/next/kept');
    expect(asked('broken', 2).ids.join()).toContain('deal/next/late');
    expect(asked('failed', 0).ids.join()).toContain('deal/next/failed');
    // After a month nobody counts it any more.
    expect(asked('kept', 40).ids.join()).toContain('deal/is/none');
  });

  it('a threat is no deal', () => {
    const p = at();
    const threat = p.say('If you do not gather wood, I will send rain.', 10);
    expect(threat.left.deal).toBeNull();
    expect(threat.ids.join()).not.toContain('deal/what/');
    const harm = at().say('Gather wood or I will send wolves.', 10);
    expect(harm.left.deal).toBeNull();
    expect(harm.ids.join()).not.toContain('deal/what/');
  });
});
