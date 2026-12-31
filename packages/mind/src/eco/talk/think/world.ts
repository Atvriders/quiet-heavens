import { FORETOLD, type Moment, type MomentKind } from '@qh/contracts';
import { wordsOf } from '../../nlu/intent.js';
import { AROUND, TOO_HARD, asksTheWay, landIn } from '../picks.js';
import type { Thought, Understood } from '../types.js';
import { numberWord, sumIn, thingWord } from '../words.js';
import { always, belief, daysAgo, happened, hurting, is, moments, mood, oneOf, outlook, say, taste, thisDay, when, type Answerer, type Knowing, type Taste } from './core.js';
import { favourites } from './own.js';

/** C-MATTERS: the world, the voice, the big questions, and things said for the fun of it. */

// ---- the world ------------------------------------------------------------------------------------------------------

/** What makes somebody fear a thing, or be fond of it, whatever they are like. */
const LEARNED: ReadonlyArray<readonly [matters: string, kinds: readonly MomentKind[], thing: string | null, taste: Taste]> = [
  ['world.sea world.river world.water', ['death'], 'drowning', 'fear'], ['world.sea world.water', ['flood', 'lost_home'], null, 'fear'], ['world.storm world.wind', ['storm', 'lost_home'], null, 'fear'],
  ['world.winter world.night', ['death'], 'exposure', 'fear'], ['world.winter', ['cold'], null, 'fear'], ['world.quake world.earth', ['wonder'], 'quake', 'fear'], ['world.drought', ['wonder'], 'dry_spell', 'fear'],
  ['world.sky world.sun world.stars', ['wonder'], 'dark_noon', 'fear'], ['world.sky world.stars', ['sign'], null, 'like'], ['world.stars world.night', ['wonder'], 'guiding_light', 'like'],
  ['world.rain', ['wonder'], 'rain', 'like'], ['world.rainbow world.sky', ['wonder'], 'rainbow', 'like'], ['world.water world.earth', ['wonder'], 'spring', 'like'],
  ['world.forest world.fruit', ['wonder'], 'wonder_tree', 'like'], ['world.wolves', ['wonder'], 'turn_wolves', 'like'], ['world.deer world.goats world.animals', ['wonder'], 'call_herd', 'like'],
  ['world.mountain', ['climbed'], null, 'like'], ['world.fish world.river', ['fished'], null, 'like'], ['world.fire', ['learned'], 'FIRE', 'like'], ['world.deer', ['hunted'], 'deer', 'like'],
];
export function learned(k: Knowing, matter: string): { taste: Taste; moment: Moment } | null {
  for (const [matters, kinds, thing, to] of LEARNED) {
    if (!matters.split(' ').includes(matter)) continue;
    const m = k.talk.life.find((x) => kinds.includes(x.kind) && (thing === null || x.thing === thing) && (x.kind !== 'death' || x.part === 'got'));
    if (m) return { taste: to, moment: m };
  }
  return null;
}

const NOW: Readonly<Record<string, (k: Knowing) => string | null>> = {
  'world.wolves': (k) => ({ near: 'near', far: 'far', none: 'none' })[k.talk.world.animals.wolf ?? 'none'],
  'world.weather': (k) => (k.talk.world.sky === 'storm' ? 'storm' : k.talk.world.sky === 'rain' ? 'rain' : k.talk.world.dryDays >= 12 ? 'dry' : k.talk.world.cold ? 'cold' : 'fine'),
};
/** What can be seen up there at this hour. */
function above(k: Knowing, matter: string): 'up' | 'later' | null {
  const { sky, timeOfDay } = k.talk.world;
  const wet = sky === 'rain' || sky === 'storm';
  const dark = timeOfDay === 'night' || timeOfDay === 'evening';
  switch (matter) {
    case 'world.sun': return !dark && !wet ? 'up' : 'later';
    case 'world.moon': case 'world.stars': return dark && !wet ? 'up' : 'later';
    case 'world.rain': return wet ? 'up' : 'later';
    case 'world.storm': return sky === 'storm' ? 'up' : 'later';
    case 'world.rainbow': return 'later';
    case 'world.sky': case 'world.birds': return 'up';
    default: return null;
  }
}
const WAYS_OFF = ['here', 'near', 'far'] as const;
/** Where it is: "You will find the sea south of home." */
function whereIs(u: Understood, k: Knowing): Thought[] {
  const w = { ...u, facet: 'where' as const };
  const named = landIn(u.text) ?? (k.talk.state?.matter === u.matter && k.talk.state.thing ? landIn(k.talk.state.thing) : null);
  const subject = named?.said ?? k.data.matters.get(u.matter)?.title ?? 'it';
  const things = named ? [named.thing] : AROUND[u.matter];
  if (!things) { const at = above(k, u.matter); return at ? [say(w, at, { subject })] : []; }
  const spot = k.talk.world.around.filter((a) => things.includes(a.thing)).sort((a, b) => WAYS_OFF.indexOf(a.far) - WAYS_OFF.indexOf(b.far))[0];
  return [spot ? say(w, spot.far, { subject, way: spot.way }, { thing: named?.said ?? null }) : say(w, 'none', { subject }, { thing: named?.said ?? null })];
}
const world: Answerer = (u, k) => {
  if (u.facet === 'where' || asksTheWay(u)) return whereIs(u, k);
  const by = learned(k, u.matter);
  const feels = by?.taste ?? taste(k, u.matter);
  if (u.facet === 'feel') return [say(u, feels, {}, { moment: by?.moment ?? null })];
  if (u.facet === 'why') return [...(by ? [say(u, 'because', { event: happened(k, by.moment), when: when(k, by.moment.tick) }, { moment: by.moment, who: by.moment.who.map((w) => w.id) })] : []), say(u, feels)];
  if (u.facet === 'is') { const now = NOW[u.matter]?.(k); if (now) return [say(u, now)]; }
  return [say(u)];
};
export const placeNamed = (k: Knowing): Knowing['talk']['world']['places'][number] | null => {
  const text = k.message.toLowerCase();
  return [...k.talk.world.places].sort((a, b) => b.name.length - a.name.length).find((p) => text.includes(p.name.toLowerCase().replace(/^the /, ''))) ?? null;
};
export const WORLD: Record<string, Answerer> = {
  world,
  // Things of the land that have no lines of their own: all that is known of them is where they are.
  'world.any': (u, k) => {
    const named = landIn(u.text) ?? landIn(k.talk.state?.thing ?? '');
    return ['where', 'much', 'is', 'how'].includes(u.facet) ? whereIs(u, k) : named ? [{ matter: 'any', facet: u.facet, state: 'any', slots: { subject: named.said }, thing: named.said }] : [];
  },
  'world.place': (u, k) => {
    const p = placeNamed(k) ?? (k.talk.state?.matter === 'world.place' ? k.talk.world.places.find((x) => x.name === k.talk.state!.thing) : null) ?? k.talk.world.places.find((x) => x.been) ?? k.talk.world.places[0];
    if (!p) return [];
    const slots = { place: p.name, way: p.way };
    return [say(u, ['is', 'what', 'feel'].includes(u.facet) ? (p.been ? 'been' : 'not') : 'any', slots, { thing: p.name })];
  },
};

// ---- the voice ------------------------------------------------------------------------------------------------------

/** Of several sentences the first one that says something: "Listen. Keep the old paths." -> "Keep the old paths" */
const inOne = (text: string): string => {
  const all = text.split(/(?<=[.!…])\s+/).map((s) => s.replace(/[.!…]+$/, '').trim()).filter(Boolean);
  return all.find((s) => s.split(/\s+/).length >= 3) ?? all[0] ?? text;
};
/** After this many days a prayer counts as unheard, as in the simulation. */
const PATIENCE_DAYS = 3;
const HARSH = new Set(['storm', 'dry_spell', 'high_water', 'quake', 'lightning', 'dark_noon']);
const byBelief: Answerer = (u, k) => [say(u, belief(k)), say(u)];

export const VOICE: Record<string, Answerer> = {
  voice: byBelief,
  'voice.fear': (u, k) => {
    const afraid = always(k, 'fear of the voice') < (is(k, 'courage') ? 0.15 : is(k, 'anxiety') || is(k, '-courage') ? 0.7 : 0.4) || k.talk.voice.wonders.some((m) => HARSH.has(m.thing ?? ''));
    return u.facet === 'more' ? [say(u)] : [say({ ...u, facet: u.facet === 'why' ? 'why' : 'feel' }, afraid ? 'yes' : 'no')];
  },
  'voice.trust': (u, k) => {
    const hurt = belief(k) !== 'devoted' && hurting(k) > 0 ? [say(u, 'hurt', { when: when(k, k.talk.state!.hurt!.tick) })] : [];
    if (u.facet !== 'why' || belief(k) === 'devoted') return [...hurt, ...byBelief(u, k)];
    // They have reasons, and they remember them.
    const { prayers, promises } = k.talk.voice;
    const asked = prayers.find((p) => p.open && daysAgo(k, p.tick) >= PATIENCE_DAYS);
    const broken = promises.find((p) => p.status === 'broken');
    return [
      ...hurt, ...(asked ? [say(u, 'prayer', { prayer: asked.text.replace(/[.!…]+$/, ''), when: when(k, asked.tick) })] : []),
      ...(broken ? [say(u, 'promise', { promise: broken.text.replace(/[.!…]+$/, '') })] : []), ...byBelief(u, k),
    ];
  },
  'voice.serve': (u, k) => { const b = belief(k); return [say(u, b === 'devoted' ? 'yes' : b === 'unsure' ? 'maybe' : 'no'), say(u)]; },
  'voice.others': (u, k) => {
    const m = k.talk.village.messenger;
    if (u.facet === 'who') return [m && m.id !== k.me.id ? say(u, 'any', { who: m.name }, { who: [m.id] }) : say(u, 'none')];
    return u.facet === 'what' || u.facet === 'is' ? [say({ ...u, facet: 'what' }, (m ? 0.3 : 0) + always(k, 'others') > 0.55 ? 'believe' : 'doubt')] : [say(u)];
  },
  'voice.silence': (u, k) => {
    const last = k.talk.voice.lastTick;
    return u.facet === 'feel' || u.facet === 'is' ? [say({ ...u, facet: 'feel' }, belief(k) === 'doubting' || is(k, '-empathy') ? 'plain' : 'missed')] : [say(u, 'any', { when: last === null ? 'a long time ago' : when(k, last) })];
  },
  'voice.power': (u, k) => {
    const seen = k.talk.voice.wonders[0];
    return u.facet === 'what' ? [seen ? say(u, 'seen', { thing: thingWord(seen.thing) }, { moment: seen }) : say(u, 'heard')] : [say(u)];
  },
  'voice.wonders': (u, k) => {
    const words = new Set(wordsOf(k.message).words);
    const list = k.talk.voice.wonders;
    const m = list.find((x) => (x.thing ?? '').split('_').some((w) => words.has(w))) ?? moments(k, ['wonder'])[0];
    if (!m) return [say(u, u.facet === 'is' ? 'no' : 'none'), say({ ...u, facet: 'what' }, 'none')];
    return [say(u, u.facet === 'is' ? 'yes' : 'seen', { thing: thingWord(m.thing), when: when(k, m.tick) }, { moment: m }), say(u)];
  },
  'voice.prayers': (u, k) => {
    const p = k.talk.voice.prayers.find((x) => x.open) ?? k.talk.voice.prayers[0];
    if (!p) return [say({ ...u, facet: 'what' }, 'none')];
    const slots = { prayer: p.text.replace(/[.!…]+$/, ''), when: when(k, p.tick) };
    return u.facet === 'what' || u.facet === 'is' ? [say({ ...u, facet: 'what' }, 'open', slots)] : u.facet === 'feel' ? [say(u, p.open ? 'open' : 'answered', slots)] : [say(u, 'any', slots)];
  },
  'voice.wrong': (u, k) => {
    if (u.facet !== 'what' && u.facet !== 'is' && u.facet !== 'why') return [say(u)];
    const w = { ...u, facet: 'what' as const };
    const broken = k.talk.voice.promises.find((p) => p.status === 'broken');
    const harm = k.talk.voice.wonders.find((m) => HARSH.has(m.thing ?? ''));
    const { lastTick } = k.talk.voice;
    return [
      ...(broken ? [say(w, 'promise', { promise: broken.text.replace(/[.!…]+$/, '') })] : []), ...(harm ? [say(w, 'harm', { thing: thingWord(harm.thing) }, { moment: harm })] : []),
      ...(hurting(k) > 0 ? [say({ ...u, matter: 'voice.trust', facet: 'why' }, 'hurt', { when: when(k, k.talk.state!.hurt!.tick) })] : []),
      ...(lastTick !== null && daysAgo(k, lastTick) > 40 ? [say(w, 'silence')] : []), say(w, 'none'),
    ];
  },
  'voice.known': (u, k) => {
    const told = [...(k.talk.state?.you ?? [])];
    return u.facet === 'what' || u.facet === 'is' || u.facet === 'more' ? [told.length ? say({ ...u, facet: 'what' }, 'some', { told: told[u.facet === 'more' ? 1 % told.length : 0]! }) : say({ ...u, facet: 'what' }, 'none')] : [say(u)];
  },
  'voice.told': (u, k) => {
    const last = k.talk.voice.told[u.facet === 'more' ? 1 : 0];
    if (!last) return [say({ ...u, facet: 'what' }, 'none')];
    return u.facet === 'when' ? [say(u, 'any', { when: when(k, last.tick) })] : [say({ ...u, facet: 'what' }, 'some', { told: inOne(last.text), when: when(k, last.tick) })];
  },
  // C-FORETOLD §5: the newest decided announcement, else the newest open one.
  'event.foretold': (u, k) => {
    const list = k.talk.voice.foretold;
    const f = list.find((x) => x.status !== 'open') ?? list[0];
    if (!f) return [say({ ...u, facet: 'is' }, 'none')];
    const form = FORETOLD[f.what];
    const who = f.who?.name ?? 'somebody';
    const event = form.came.replace('{who}', who);
    const slots = { event, thing: form.thing, who };
    if (u.facet === 'feel') {
      if (f.status === 'came') return [say(u, 'came', slots)];
      if (f.status === 'not') return [say(u, 'not', slots)];
      return [say({ ...u, facet: 'is' }, 'open', slots)];
    }
    if (f.status === 'came') return [say({ ...u, facet: 'is' }, 'came', slots)];
    if (f.status === 'not') {
      return f.what === 'death'
        ? [say({ ...u, facet: 'is' }, 'spared', { who })]
        : [say({ ...u, facet: 'is' }, 'not', { thing: form.thing })];
    }
    return [say({ ...u, facet: 'is' }, 'open', { thing: form.thing })];
  },
};

// ---- the big questions ----------------------------------------------------------------------------------------------

export const BIG: Record<string, Answerer> = {
  big: (u, k) => {
    const view = outlook(k, u.matter);
    const facet = u.facet === 'more' || u.facet === 'why' || u.facet === 'is' ? u.facet : 'what';
    return [say({ ...u, facet }, view), say({ ...u, facet }), say({ ...u, facet: 'what' }, view), say({ ...u, facet: 'what' }, 'plain')];
  },
};

// ---- for the fun of it ----------------------------------------------------------------------------------------------

/** Everything a question offered, once more: "the sea|the mountains" */
const offered = (u: Understood, k: Knowing): NonNullable<Understood['pair']> =>
  u.pair ?? ((u.facet === 'why' || u.facet === 'more') && k.talk.state?.matter === u.matter ? (k.talk.state.thing ?? '').split('|').filter(Boolean).map((text) => ({ text, matter: null })) : []);
const LIKED: Record<Taste, number> = { like: 2, plain: 1, fear: 0 };
/** "The sea or the mountains?": what they are fond of comes first, and they choose the same tomorrow. */
const choice: Answerer = (u, k) => {
  const all = offered(u, k);
  const [first, second] = all;
  if (!first || !second) return [];
  const last = k.talk.state?.matter === u.matter && !u.pair ? k.talk.state.state : null;
  if (u.facet === 'why' || u.facet === 'more') return [say(u, last === 'both' || last === 'neither' ? last : 'one', { this: first.text, that: second.text }, { thing: k.talk.state?.thing ?? null }), say(u, 'any', { this: first.text, that: second.text })];
  const w = { ...u, facet: 'what' as const };
  if (all.some((o) => TOO_HARD.test(o.text))) return [say(w, 'cannot', { this: first.text, that: second.text }, { thing: null })];
  const best = favourites(k).map((f) => ` ${f.toLowerCase()} `);
  const names = all.map((o) => o.text.toLowerCase()).sort().join('|');
  const tasteOf = (o: { text: string; matter: string | null }): number => (best.some((f) => f.includes(` ${o.text.toLowerCase().split(' ').at(-1)} `)) ? 3 : o.matter ? LIKED[learned(k, o.matter)?.taste ?? taste(k, o.matter)] : 1);
  const order = all.map((o) => ({ ...o, likes: tasteOf(o), luck: always(k, `choice|${names}|${o.text.toLowerCase()}`) })).sort((a, b) => b.likes - a.likes || b.luck - a.luck);
  const [one, two] = order as [(typeof order)[number], (typeof order)[number]];
  const kept = { thing: order.map((o) => o.text).join('|') };
  const slots = { this: one.text, that: two.text };
  if (all.length === 2 && one.likes === 2 && two.likes === 2 && one.luck < 0.7) return [say(w, 'both', slots, kept)];
  if (all.length === 2 && one.likes === 0 && one.luck < 0.8) return [say(w, 'neither', slots, kept)];
  return [say(w, 'one', slots, kept)];
};

const SMALL_NEWS = new Set<MomentKind>(['voice', 'errand', 'prayer', 'story', 'missed', 'crossed']);
export const PLAY: Record<string, Answerer> = {
  'play.sum': (u, k) => {
    const n = sumIn(k.message);
    const counts = k.me.knowledge.includes('COUNTING') || is(k, 'curiosity');
    if (u.facet !== 'what' && u.facet !== 'much' && u.facet !== 'is') return [say(u)];
    return n !== null && Number.isInteger(n) && n >= 0 && n <= (counts ? 100 : 20) ? [say({ ...u, facet: 'what' }, 'easy', { count: n === 0 ? 'nothing' : numberWord(n) })] : [say({ ...u, facet: 'what' }, 'hard')];
  },
  'play.riddle': (u, k) => {
    const answer = k.talk.state?.matter === 'play.riddle' ? k.talk.state.thing : null;
    const first = answer?.split(',')[0]?.trim() ?? '';
    if (u.word === 'right' || u.word === 'wrong') return [say({ ...u, facet: 'is' }, u.word, { answer: first }, { thing: u.word === 'wrong' ? answer : null })];
    return answer && (u.facet === 'next' || u.facet === 'who' || u.facet === 'why') ? [say({ ...u, facet: 'next' }, 'any', { answer: first })] : [say({ ...u, facet: u.facet === 'more' ? 'more' : 'what' })];
  },
  'play.story': (u, k) => {
    if (u.facet !== 'what' && u.facet !== 'more') return [say(u)];
    const own = k.talk.life.filter((m) => m.weight >= 5 && !SMALL_NEWS.has(m.kind));
    const m = own.length ? oneOf(own, thisDay(k, 'story')) : undefined;
    const old = say({ ...u, facet: 'what' }, 'old');
    return m && thisDay(k, 'which story') < 0.4 ? [say({ ...u, facet: 'what' }, 'own', { event: happened(k, m), when: when(k, m.tick) }, { moment: m, who: m.who.map((w) => w.id) }), old] : [old];
  },
  'play.strange_word': (u, k) => {
    const word = u.word ?? k.talk.state?.words[0]?.word ?? 'that word';
    const known = k.talk.state?.words.find((w) => w.word === word);
    if (u.said && u.facet === 'more') return [say(u, 'any', { word, said: u.said }, { keep: { word: { word, means: u.said } } })];
    if (known) return [say({ ...u, facet: 'is' }, 'any', { word, said: known.means })];
    return u.facet === 'is' ? [say(u, 'not', { word }), say({ ...u, facet: 'what' }, 'any', { word })] : [say(u, 'any', { word }), say({ ...u, facet: 'what' }, 'any', { word })];
  },
  'play.language': (u, k) => {
    const words = new Set(wordsOf(k.message).words);
    const own = k.me.sharedWords.find((w) => words.has(w.concept.toLowerCase())) ?? k.me.sharedWords[0];
    return own ? [say({ ...u, facet: u.facet === 'how' ? 'what' : u.facet }, 'any', { native: own.word, thing: own.concept.toLowerCase().replace(/_/g, ' ') })] : [];
  },
  'play.say': (u, k) => {
    const said = /\b(?:say|repeat(?: after me)?)[:,]?\s+["“']?([^"”']{2,60})["”']?\s*$/i.exec(k.message)?.[1]?.replace(/[.!?]+$/, '');
    return said ? [say({ ...u, facet: 'what' }, 'any', { said })] : [];
  },
  'play.choice': choice,
  'play.game': (u, k) => [say({ ...u, facet: u.facet === 'what' ? 'what' : 'next' }, u.facet === 'what' ? 'any' : mood(k) === 'low' || !is(k, 'sociability') && thisDay(k, 'game') < 0.35 ? 'no' : 'yes')],
};
