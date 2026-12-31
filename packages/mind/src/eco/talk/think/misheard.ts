import { FORETOLD } from '@qh/contracts';
import type { TalkFacts } from '@qh/contracts';
import { askedWonder, namesOf, thingWord } from '../words.js';
import { belief, daysAgo, heShe, other, say, thisDay, when, type Answerer, type Knowing } from './core.js';
import { DAY, SELF, deedOf } from './own.js';
import { VOICE } from './world.js';
import { DEAL, dealDo } from './deal.js';

/** The clearest thing the voice has done for them, or null when it has done nothing yet. */
interface Help { state: string; slots: Record<string, string>; deed: string }
function helped(k: Knowing): Help | null {
  const voice = k.talk.voice;
  const wonder = voice.wonders[0];
  if (wonder) return { state: 'seen', slots: { thing: thingWord(wonder.thing), when: when(k, wonder.tick) }, deed: `you sent ${thingWord(wonder.thing)}` };
  const promise = voice.promises.find((p) => p.status === 'kept');
  if (promise) return { state: 'promise', slots: { promise: promise.text.replace(/[.!…]+$/, '') }, deed: `you kept your promise: ${promise.text}` };
  const deal: TalkFacts['deal'] = k.talk.deal;
  if (deal) {
    const thing = askedWonder(deal.wonder);
    return { state: 'deal', slots: { thing }, deed: `you kept our deal: ${thing}` };
  }
  const told = voice.foretold.find((f) => f.status === 'came');
  if (told) {
    const thing = FORETOLD[told.what].thing;
    return { state: 'foretold', slots: { thing }, deed: `you said ${thing} would come, and it did` };
  }
  const prayer = voice.prayers.find((p) => !p.open);
  if (prayer) return { state: 'prayer', slots: { prayer: prayer.text.replace(/[.!…]+$/, '') }, deed: `you answered my prayer: ${prayer.text.replace(/[.!…]+$/, '')}` };
  if (k.talk.life.some((m) => m.kind === 'answered')) return { state: 'prayer', slots: { prayer: 'my prayer' }, deed: 'you answered my prayer' };
  return null;
}

const talk: Answerer = (u, k) => {
  const p = other(u, k);
  if (!p) return [say(u, 'none')];
  return [say(u, 'any', heShe(p), { who: u.who })];
};

const help: Answerer = (u, k) => {
  if (u.facet === 'why' || u.facet === 'feel' || u.facet === 'more') return [say(u)];
  const h = helped(k);
  if (!h) return [say({ ...u, facet: 'what' }, 'none')];
  return [say({ ...u, facet: 'what' }, 'some', { deed: h.deed })];
};

const wonders: Answerer = (u, k) => {
  if (u.facet !== 'what') return VOICE['voice.wonders']!(u, k);
  const h = helped(k);
  if (!h) return [say({ ...u, facet: 'what' }, 'none')];
  return [say({ ...u, facet: 'what' }, h.state, h.slots)];
};

const trust: Answerer = (u, k) => {
  if (u.facet === 'why' && /\bstop(?:ped)?\s+praying\b/i.test(u.text)) {
    const days = k.talk.days.filter((d) => d.did.some((x) => x.act === 'PRAY' || x.act === 'WORSHIP' || x.act === 'OFFER')).map((d) => d.ago);
    const stopped = days.some((ago) => ago > 2) && !days.some((ago) => ago <= 2);
    return [say({ ...u, facet: 'why' }, stopped ? 'stopped' : 'still')];
  }
  return VOICE['voice.trust']!(u, k);
};

const oneSentence = (text: string): string => {
  const all = text.split(/(?<=[.!…])\s+/).map((s) => s.replace(/[.!…]+$/, '').trim()).filter(Boolean);
  return all.find((s) => s.split(/\s+/).length >= 3) ?? all[0] ?? text;
};

const told: Answerer = (u, k) => {
  const current = k.message.trim().toLowerCase().replace(/[.!?…]+$/, '');
  const list = k.talk.voice.told.filter((t) => {
    const s = t.text.trim().toLowerCase().replace(/[.!?…]+$/, '');
    return s !== current && !s.endsWith('?');
  });
  if (u.facet === 'what' || u.facet === 'is') {
    const last = list[0];
    return last ? [say({ ...u, facet: 'what' }, 'some', { told: oneSentence(last.text), when: when(k, last.tick) })] : [say({ ...u, facet: 'what' }, 'none')];
  }
  if (u.facet === 'when') {
    const last = list[0];
    return last ? [say(u, 'any', { when: when(k, last.tick) })] : [say({ ...u, facet: 'what' }, 'none')];
  }
  if (u.facet === 'more') {
    const second = list[1];
    return second ? [say(u, 'some', { told: oneSentence(second.text), when: when(k, second.tick) })] : [say({ ...u, facet: 'what' }, 'none')];
  }
  return VOICE['voice.told']!(u, k);
};

const deal: Answerer = (u, k) => {
  if (/^(?:and\s+)?if i (?:do not|don't|did not|didn't)\b/i.test(k.message.trim())) {
    const d = k.talk.deal;
    const fromState = k.talk.state?.matter === 'deal' && k.talk.state.thing ? askedWonder(k.talk.state.thing) : null;
    const thing = d ? askedWonder(d.wonder) : fromState;
    if (thing) {
      const doWord = d ? dealDo(d.act, d.act === 'BUILD' ? null : d.who, d.who ? { name: d.who } : null) : 'do my part';
      return [say({ ...u, facet: 'what' }, 'not', { do: doWord, thing })];
    }
  }
  return DEAL.deal!(u, k);
};

const selfTrust: Answerer = (u, k) => {
  if (u.facet === 'is') return [say(u, belief(k) === 'doubting' || thisDay(k, 'self trust') < 0.2 ? 'no' : 'yes')];
  if (u.facet === 'more') return [say(u)];
  return [say({ ...u, facet: 'what' })];
};

const gone: Answerer = (u, k) => {
  if (u.facet === 'who') return [say(u, 'alone')];
  return (SELF_GONE as Answerer)(u, k);
};
// The old answerer for leaving the island, kept for every other side.
const SELF_GONE = SELF['self.gone']!;

const aloneDay = (ago: number, base: Answerer): Answerer => (u, k) => {
  // No place, companion or reason can predate the world. Keep the day for follow-ups.
  const before = u.day ?? k.talk.state?.day ?? ago;
  if (ago > 0 && before > daysAgo(k, 0)) {
    return [say({ ...u, facet: 'why' }, 'none', {}, { day: before })];
  }
  if (/^\s*(?:all\s+)?alone\s*[.!?]*\s*$/i.test(k.message) || /^\s*were you alone\s*[.!?]*\s*$/i.test(k.message)) {
    const day = ago > 0 ? before : 0;
    const deed = deedOf(k.talk.days.find((d) => d.ago === day), { ...u, facet: 'who' }, k);
    const withThem = deed?.with ?? [];
    const at = { day, who: withThem.map((p) => p.id) };
    return withThem.length ? [say(u, 'some', { names: namesOf(withThem) }, at)] : [say(u, 'alone', {}, at)];
  }
  return base(u, k);
};

const proud: Answerer = (u, k) => {
  if (u.facet === 'what' && k.talk.state?.matter === 'person.none' && /\bproud\b.*\b(?:them|child|children|kids?|son|daughter|him|her)\b/i.test(k.message)) {
    return [say(u, 'none')];
  }
  return SELF['self.proud']!(u, k);
};

export const MISHEARD: Readonly<Record<string, Answerer>> = {
  'day.before': aloneDay(1, DAY['day.before']!),
  'day.today': aloneDay(0, DAY['day.today']!),
  'self.proud': proud,
  'person.talk': talk,
  'voice.help': help,
  'voice.wonders': wonders,
  'voice.trust': trust,
  'voice.told': told,
  deal,
  'self.trust': selfTrust,
  'self.gone': gone,
};
