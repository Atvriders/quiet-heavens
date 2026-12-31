import type { ActionKind, DayKnown, Deed, Discovery, Moment, MomentKind } from '@qh/contracts';
import { thingText } from '@qh/contracts';
import { wordsOf } from '../../nlu/intent.js';
import type { Thought, Understood } from '../types.js';
import { craftDoing, didText, doText, doingWords, isTrue, listOf, moodIn, natureText, thingWord, thingsText, traitIn } from '../words.js';
import {
  always, belief, daysAgo, goesOn, grown, happened, is, living, moments, mood, needs, oneOf, say, strongest, taste, thisDay, when, type Answerer, type Knowing,
} from './core.js';
import { EVENT, matterOf } from './others.js';

/** C-MATTERS: themselves, their days and their work. */

// ---- what they lack and how they feel -------------------------------------------------------------------------------

const LACK: ReadonlyArray<readonly [need: 'hydration' | 'satiety' | 'warmth' | 'energy' | 'social' | 'safety', cause: string, below: number]> = [
  ['hydration', 'thirsty', 30], ['satiety', 'hungry', 35], ['warmth', 'cold', 30], ['energy', 'tired', 28], ['safety', 'afraid', 40], ['social', 'lonely', 28],
];
/** What weighs on them most, or null. */
export function lacking(k: Knowing): string | null {
  if (k.facts?.ill) return 'ill';
  const n = needs(k);
  return n ? (LACK.filter(([need, , below]) => n[need] < below).sort((a, b) => n[a[0]] - n[b[0]])[0]?.[1] ?? null) : null;
}
const GLAD: readonly MomentKind[] = ['birth', 'bond', 'made_up', 'friends', 'answered', 'kept', 'came_true', 'learned', 'built', 'made', 'hunted', 'well_again', 'rescued', 'fed_me', 'taught_me', 'courted'];
const LOW: readonly MomentKind[] = ['argued', 'fought', 'rivals'];

/** "You look sad", "Why are you angry?": what it takes them for. */
const TAKEN_FOR: Readonly<Record<string, (k: Knowing) => boolean>> = {
  sad: (k) => mood(k) !== 'good' || lacking(k) !== null || moments(k, ['death']).some((m) => m.part === 'got' && daysAgo(k, m.tick) <= 60),
  happy: (k) => mood(k) !== 'low',
  angry: (k) => mood(k) === 'low' || k.view.stance < -0.2 || moments(k, LOW).some((m) => daysAgo(k, m.tick) <= 4),
  tired: (k) => (needs(k)?.energy ?? 50) < 55, hungry: (k) => (needs(k)?.satiety ?? 60) < 50, thirsty: (k) => (needs(k)?.hydration ?? 60) < 45, cold: (k) => (needs(k)?.warmth ?? 60) < 45,
  ill: (k) => Boolean(k.facts?.ill), afraid: (k) => (needs(k)?.safety ?? 60) < 50, lonely: (k) => (needs(k)?.social ?? 60) < 45,
};
const moodAnswer: Answerer = (u, k) => {
  const lack = lacking(k);
  const low = mood(k) === 'low';
  const taken = u.facet === 'why' ? wordsOf(u.text).words.map(moodIn).find((m) => m !== null) ?? null : null;
  if (taken && !TAKEN_FOR[taken]!(k)) return [say({ ...u, facet: 'is' }, 'wrong')];
  const cross = u.facet === 'why' && k.view.stance < -0.2 && /\b(?:angry|mad|furious|cross|annoyed|upset)\b/.test(u.text.toLowerCase()) ? [say(u, 'cross')] : [];
  if (u.facet === 'next') return [say(u, low || lack ? 'low' : 'good')];
  if (u.facet !== 'why') return [];
  const death = moments(k, ['death']).find((m) => m.part === 'got' && daysAgo(k, m.tick) <= 25);
  const quarrel = moments(k, LOW).find((m) => daysAgo(k, m.tick) <= 3);
  const good = moments(k, GLAD).find((m) => daysAgo(k, m.tick) <= 5);
  const out: Thought[] = [...cross];
  if (death && mood(k) !== 'good') out.push(say(u, 'grief', { who: death.who[0]?.name ?? 'somebody', when: when(k, death.tick) }, { who: death.who.map((w) => w.id), moment: death, mood: 'sad' }));
  if (taken && taken !== lack && LACK.some(([, cause]) => cause === taken)) out.unshift(say(u, taken));
  if (lack) out.push(say(u, lack));
  if (quarrel?.who[0] && mood(k) !== 'good') out.push(say(u, 'quarrel', { who: quarrel.who[0].name, when: when(k, quarrel.tick) }, { who: [quarrel.who[0].id], moment: quarrel }));
  if (good && !low) out.push(say(u, 'glad', { event: happened(k, good) }, { who: good.who.map((w) => w.id), moment: good }));
  return [...out, say(u, low ? 'low' : 'good')];
};

// ---- their life -----------------------------------------------------------------------------------------------------

/** The day they tell about when somebody asks for the best or the worst one. */
const BEST: Partial<Record<MomentKind, string>> = { birth: 'birth', bond: 'bond', kept: 'kept', answered: 'kept', wonder: 'wonder', learned: 'learned', built: 'built', friends: 'friends' };
const WORST: Partial<Record<MomentKind, string>> = { death: 'death', mob: 'mob', lost_home: 'lost_home', fought: 'fought', hunger: 'hunger', ill: 'ill', broken: 'broken' };
const dayOfLife = (states: typeof BEST): Answerer => (u, k) => {
  const kinds = Object.keys(states) as MomentKind[];
  const m = (goesOn(u, k) ? moments(k, kinds)[0] : null) ?? strongest({ ...k, talk: { ...k.talk, life: k.talk.life.filter((x) => x.kind !== 'death' || x.part === 'got') } }, kinds);
  if (!m || (m.kind === 'mob' && m.part !== 'got')) return [say(u, u.facet === 'why' || u.facet === 'next' || u.facet === 'more' ? 'any' : 'none')];
  const more = { who: m.who.map((w) => w.id), moment: m, mood: states === WORST ? 'sad' : 'glad' };
  const slots = { who: m.who[0]?.name ?? '', thing: thingWord(m.thing), when: when(k, m.tick) };
  if (u.facet === 'what') return [say(u, states[m.kind], slots, more), say(u, 'none')];
  if (u.facet === 'who') return m.who.length > 0 ? [say(u, 'any', slots, more), say(u, 'some', slots, more)] : [say(u, 'none')];
  return [say(u, 'any', slots, more)];
};

const wishAnswer: Answerer = (u, k) => {
  if (u.facet !== 'what') return [];
  const n = needs(k);
  const partner = living(k, 'partner')[0];
  const children = living(k, 'child');
  const gone = k.talk.people.find((p) => !p.alive && ['partner', 'child', 'parent'].includes(p.tie));
  const out: Array<readonly [number, Thought]> = [];
  const add = (weight: number, state: string, slots: Record<string, string> = {}, who: number[] = []): void => void out.push([weight * (0.35 + always(k, `wish|${state}`)), say(u, state, slots, { who })]);
  if ((n && n.satiety < 35) || (k.talk.village.storeDays ?? 9) < 2) add(1.5, 'food');
  if (grown(k) && !partner && k.me.ageYears < 55) add(1.1, 'love');
  if (partner && children.length === 0 && k.me.ageYears < 42) add(1.3, 'child');
  if (children.length > 0) add(1, 'children', { who: children[0]!.name }, [children[0]!.id]);
  if (gone) add(0.9, 'again', { who: gone.name }, [gone.id]);
  if (k.talk.people.some((p) => p.liking < -25)) add(0.7, 'peace');
  if (is(k, 'curiosity')) add(1.2, 'sea');
  if (is(k, '-diligence') || k.me.stage === 'elder' || (n && n.energy < 30)) add(0.8, 'rest');
  if (k.talk.skills[0]) add(is(k, 'pride') ? 1.1 : 0.6, 'skill', { thing: k.talk.skills[0].skill });
  if (belief(k) === 'devoted') add(0.7, 'voice');
  if (out.length === 0) add(1, 'rest');
  return out.sort((a, b) => b[0] - a[0]).map(([, t]) => t);
};

const PROUD: Partial<Record<MomentKind, string>> = { built: 'built', made: 'made', wrote: 'made', taught: 'taught', rescued: 'rescued', learned: 'learned', hunted: 'hunt' };
const SORRY: Partial<Record<MomentKind, string>> = { argued: 'argued', fought: 'fought', turned_away: 'turned_away', mob: 'mob' };
const deedOfLife = (states: typeof PROUD): Answerer => (u, k) => {
  if (u.facet !== 'what') return [];
  const kinds = Object.keys(states) as MomentKind[];
  const list = k.talk.life.filter((m) => kinds.includes(m.kind) && m.part === 'did').sort((a, b) => b.weight - a.weight || b.tick - a.tick);
  const m = (goesOn(u, k) ? moments(k, kinds).find((x) => x.part === 'did') : null) ?? list[0];
  const out = m ? [say(u, states[m.kind], { who: m.who[0]?.name ?? '', thing: m.kind === 'wrote' ? 'a tablet' : thingWord(m.thing), when: when(k, m.tick) }, { who: m.who.map((w) => w.id), moment: m })] : [];
  const child = living(k, 'child')[0];
  if (states === PROUD && child && (!m || m.weight < 6)) out.push(say(u, 'child', { who: child.name }, { who: [child.id] }));
  return [...out, say(u, 'none')];
};

const FAVOURITE: Readonly<Record<string, (k: Knowing) => string>> = {
  'fav.food': (k) => {
    const can = new Set<string>(k.me.peopleKnowledge ?? k.me.knowledge);
    return oneOf(['ripe berries', 'sweet fruit', 'roots', 'eggs', ...(can.has('COOKING') ? ['roast fish', 'roast meat'] : []), ...(can.has('FARMING') ? ['porridge'] : []), ...(can.has('DOMESTICATION') ? ['warm milk'] : [])], always(k, 'fav.food'));
  },
  'fav.place': (k) => { const been = k.talk.world.places.filter((p) => p.been).map((p) => p.name); return oneOf([...been, 'the river bank', 'the beach in the morning', 'the edge of the forest', 'the hill above our home'], always(k, 'fav.place')); },
  'fav.season': (k) => oneOf(['spring', 'summer', 'summer', 'autumn', 'spring', 'winter'], always(k, 'fav.season')),
  'fav.animal': (k) => oneOf(['the deer', 'the goats', 'the gulls', 'the owl', 'the little birds', 'the wolf'], always(k, 'fav.animal')),
  'fav.colour': (k) => oneOf(['the green of new leaves', 'the red of the evening', 'the blue of deep water', 'the yellow of dry grass', 'the white of foam', 'the brown of wet earth', 'the grey of the sea before rain'], always(k, 'fav.colour')),
};
/** What they like best of every kind of thing. */
export const favourites = (k: Knowing): string[] => Object.values(FAVOURITE).map((of) => of(k));
const favourite: Answerer = (u, k) => {
  const it = FAVOURITE[u.matter]?.(k);
  if (it) return [say(u, 'any', { it })];
  const best = [...living(k, 'partner'), ...living(k, 'child'), ...living(k, 'parent'), ...living(k, 'friend')][0];
  return u.facet === 'more' ? [say(u)] : best ? [say(u, 'some', { it: best.name }, { who: [best.id] })] : [say(u, 'none')];
};

const parentsOf = (k: Knowing): string[] => [k.facts?.mother, k.facts?.father].flatMap((p) => (p ? [p.name] : []));
const idOf = (k: Knowing, name: string | undefined): number[] => k.talk.people.filter((p) => p.name === name).map((p) => p.id);

/** The thing of theirs that the message names: "your axe". */
function thingNamed(k: Knowing): string | null {
  const words = new Set(wordsOf(k.message).words.map((w) => w.replace(/s$/, '')));
  return k.talk.things.find((t) => t.thing.split('_').every((w) => words.has(w.replace(/s$/, ''))) || words.has(t.thing.split('_').at(-1)!.replace(/s$/, '')))?.thing ?? null;
}
const NOUN = /\b(?:an?|any|some|your|the)\s+([a-z][a-z-]+)\??$/;

export const SELF: Record<string, Answerer> = {
  'self.name': (u, k) => (u.facet === 'who' ? (k.facts?.mother ? [say(u, 'mother', { who: k.facts.mother.name }, { who: idOf(k, k.facts.mother.name) })] : [say(u, 'none')]) : []),
  'self.age': (u, k) =>
    u.facet === 'when' ? [k.talk.origin === 'born' ? say(u, 'born', { when: when(k, k.talk.tick - Math.round(k.me.ageYears * 17280)) }) : say(u, 'made')]
      : u.facet === 'feel' ? [say(u, k.me.ageYears >= 45 ? 'old' : 'young')] : [],
  'self.nature': (u, k) => {
    const nature = natureText(k.talk.nature) ?? 'neither one thing nor the other';
    if (u.facet === 'is') {
      const asked = traitIn(wordsOf(u.text).words);
      return asked ? [say(u, isTrue(k.talk.nature, asked.trait), { trait: asked.word })] : [say({ ...u, facet: 'what' }, 'any', { nature })];
    }
    if (u.facet === 'who') return parentsOf(k)[0] ? [say(u, 'any', { who: parentsOf(k)[0]! }, { who: idOf(k, parentsOf(k)[0]) })] : [say(u, 'none')];
    return [say(u, 'any', { nature })];
  },
  'self.mood': moodAnswer,
  'self.happy': (u, k) => {
    const n = (mood(k) === 'good' ? 2 : mood(k) === 'plain' ? 1 : -1) + (lacking(k) ? -1 : 0) + (living(k, 'partner').length + living(k, 'child').length > 0 ? 0.5 : 0) + (k.facts?.home.roof ? 0.3 : -0.3);
    return u.facet === 'is' || u.facet === 'why' || u.facet === 'feel' ? [say({ ...u, facet: u.facet === 'feel' ? 'is' : u.facet }, n >= 1.2 ? 'yes' : n <= -0.6 ? 'no' : 'mixed')] : [];
  },
  'self.skill': (u, k) => {
    const best = k.talk.skills[0];
    if (u.facet === 'much' || u.facet === 'what' || u.facet === 'is') return [best ? say({ ...u, facet: 'much' }, best.level >= 25 ? 'good' : 'fair', { thing: best.skill }) : say({ ...u, facet: 'much' }, 'none')];
    if (u.facet !== 'who') return [];
    const by = moments(k, ['taught_me'])[0];
    return by?.who[0] ? [say(u, 'some', { who: by.who[0].name }, { who: [by.who[0].id], moment: by })] : [say(u, 'none')];
  },
  'self.work': (u, k) => (u.facet === 'feel' || u.facet === 'is' ? [say({ ...u, facet: 'feel' }, (needs(k)?.energy ?? 60) < 35 ? 'tired' : is(k, 'diligence') || always(k, 'work') > 0.5 ? 'like' : 'plain')] : []),
  'self.things': (u, k) => {
    const mine = k.talk.things.filter((t) => t.count > 0);
    const named = thingNamed(k);
    if (u.facet === 'is') {
      if (named) return [say(u, 'yes', { thing: thingText(named) })];
      const asked = NOUN.exec(k.message.toLowerCase().trim())?.[1];
      return asked && !/^(?:things?|anything|something)$/.test(asked) ? [say(u, 'no', { thing: `${/^[aeiou]/.test(asked) ? 'an' : 'a'} ${asked.replace(/s$/, '')}` })] : [say({ ...u, facet: 'what' }, mine.length ? 'some' : 'none', { things: thingsText(mine) })];
    }
    if (u.facet === 'what') return [mine.length ? say(u, 'some', { things: thingsText(mine) }) : say(u, 'none')];
    const best = named ?? mine.find((t) => !/^(?:berries|fruit|grain|roots|meat|fish|eggs|milk|wood|stone|flint|reeds|clay)$/.test(t.thing))?.thing ?? mine[0]?.thing;
    return best ? [say(u, 'any', { thing: thingText(best) })] : [say({ ...u, facet: 'what' }, 'none')];
  },
  'self.home': (u, k) => {
    const roof = k.facts?.home.roof ?? false;
    if (u.facet === 'who') {
      const by = k.talk.builder;
      return [!roof || !by ? say(u, 'unknown') : by.id === k.me.id ? say(u, 'self') : say(u, 'built', { who: by.name }, { who: [by.id] })];
    }
    return u.facet === 'feel' || u.facet === 'why' ? [say(u, roof ? 'roof' : 'open')] : [];
  },
  'self.family': (u, k) => {
    const all = [...living(k, 'partner'), ...living(k, 'child'), ...living(k, 'parent'), ...living(k, 'sibling')];
    if (u.facet === 'why') return [say(u, all.length ? 'any' : 'none')];
    return u.facet === 'who' || u.facet === 'what' || u.facet === 'much' ? [all.length ? say({ ...u, facet: 'who' }, 'some', { names: listOf(all.map((p) => p.name)) }, { who: all.slice(0, 3).map((p) => p.id) }) : say({ ...u, facet: 'who' }, 'none')] : [];
  },
  'self.wish': wishAnswer,
  'self.fear': (u, k) => {
    if (u.facet !== 'why' && u.facet !== 'what') return [];
    const w = { ...u, facet: 'why' as const };
    const cold = k.talk.world.cold || k.talk.world.season === 'winter';
    return [
      ...(k.talk.world.animals.wolf === 'near' ? [say(w, 'wolves')] : []), ...((needs(k)?.satiety ?? 60) < 35 || moments(k, ['hunger']).length ? [say(w, 'hunger')] : []),
      ...(k.facts?.ill || moments(k, ['ill']).length ? [say(w, 'sickness')] : []), ...(cold ? [say(w, 'cold')] : []), say(w, 'other'),
    ];
  },
  'self.proud': deedOfLife(PROUD),
  'self.regret': deedOfLife(SORRY),
  'self.best_day': dayOfLife(BEST),
  'self.worst_day': dayOfLife(WORST),
  'self.childhood': (u, k) => {
    const state = k.talk.origin === 'made' ? 'made' : 'born';
    const parent = parentsOf(k)[0];
    if (u.facet === 'what') return [...(grown(k) ? [] : [say(u, 'child')]), say(u, state, { who: parent ?? '' }, { who: idOf(k, parent) })];
    return u.facet === 'who' ? [parent ? say(u, 'born', { who: parent }, { who: idOf(k, parent) }) : say(u, 'made')] : [say(u, state)];
  },
  'self.begin': (u, k) => {
    const parent = parentsOf(k)[0];
    const age = when(k, k.talk.tick - Math.round(k.me.ageYears * 17280));
    return u.facet === 'what' ? [k.talk.origin === 'born' && parent ? say(u, 'born', { who: parent }, { who: idOf(k, parent) }) : say(u, 'made')] : u.facet === 'when' ? [say(u, 'any', { when: age })] : [];
  },
  'self.secret': (u, k) => (u.facet === 'what' ? [say(u, belief(k) === 'doubting' || (belief(k) === 'unsure' && thisDay(k, 'secret') < 0.5) ? 'keeps' : 'tells')] : []),
  'self.dream': (u, k) => {
    const { slept, dream } = k.talk.night;
    const what = u.facet === 'what' || u.facet === 'is';
    if (dream && (what || u.facet === 'why' || u.facet === 'feel')) return [say(what ? { ...u, facet: 'what' } : u, 'sent', { dream })];
    if (!what) return [];
    // Whoever they are fond of, alive or dead, and a place they know come into it now and then.
    const dear = k.talk.people.filter((p) => p.liking >= 20);
    const who = dear.length > 0 ? oneOf(dear, thisDay(k, 'dream who')) : null;
    const been = k.talk.world.places.filter((p) => p.been);
    const place = been.length > 0 ? oneOf(been, thisDay(k, 'dream place')).name : '';
    return [say({ ...u, facet: 'what' }, slept && thisDay(k, 'dream') < 0.7 ? 'dream' : 'none', { ...(who ? { who: who.name } : {}), ...(place ? { place } : {}) }, { who: who ? [who.id] : [] })];
  },
  'self.others_think': (u, k) => (u.facet === 'what' ? [say(u, k.talk.standing >= 18 ? 'liked' : k.talk.standing <= -8 ? 'disliked' : 'plain')] : []),
  'self.gone': (u, k) => (u.facet === 'feel' || u.facet === 'why' || u.facet === 'is' || u.facet === 'next' ? [say({ ...u, facet: u.facet === 'why' ? 'why' : 'feel' }, always(k, 'gone') + (is(k, 'curiosity') ? 0.3 : 0) - (mood(k) === 'low' ? -0.2 : 0) > 0.72 ? 'go' : 'stay')] : []),
  fav: favourite,
};

// ---- their days -----------------------------------------------------------------------------------------------------

/** Which of the deeds of that day the talk is about: "What else?" goes on to the second one. */
export const deedOf = (day: DayKnown | undefined, u: Understood, k: Knowing): Deed | undefined => {
  // A place answer retains the people from the deed it described. A second
  // follow-up should still name them, even after "Tell me more" changed deeds.
  const last = k.talk.state;
  if (day && last?.day === day.ago && last.facet === 'where' && last.who.length && goesOn(u, k) && u.facet === 'who') {
    const same = day.did.find((d) => last.who.every((id) => d.with.some((p) => p.id === id)));
    if (same) return same;
  }
  const second = goesOn(u, k) && k.talk.state?.facet === 'more' && k.talk.state.state === 'did';
  return u.facet === 'more' ? day?.did[1] : (second ? day?.did[1] : undefined) ?? day?.did[0];
};
const ids = (d: Deed | undefined): number[] => d?.with.map((w) => w.id) ?? [];
const REASON: Partial<Record<NonNullable<Deed['why']>, string>> = {
  hunger: 'hunger', thirst: 'thirst', tired: 'tired', cold: 'cold', plan: 'plan', voice: 'voice', asked: 'voice', love: 'love', grief: 'grief', play: 'play',
};
const HARD: ReadonlySet<MomentKind> = new Set<MomentKind>(['death', 'argued', 'fought', 'rivals', 'mob', 'lost_home', 'ill', 'hunger', 'cold', 'storm', 'broken', 'turned_away', 'missed']);

/** "I nearly froze." "Why?" asks about that, and not about the day. */
function aboutIt(m: Moment, u: Understood, k: Knowing, facet: 'why' | 'who'): Thought[] {
  const matter = matterOf(m);
  return matter === 'day.lately' ? [] : (EVENT[matter] ?? EVENT.event)!({ ...u, matter, facet, who: m.who.map((w) => w.id) }, k).filter((t) => t.facet === facet);
}
/** What a day was like, seen from one side. */
function ofDay(u: Understood, k: Knowing, ago: number): Thought[] {
  const day = k.talk.days.find((d) => d.ago === ago);
  const deed = deedOf(day, u, k);
  const told = day?.told ?? null;
  const at = { day: ago, who: ids(deed) };
  const today = ago === 0;
  /** what they have just told of this day, when that was no work but something that happened */
  const last = goesOn(u, k) && k.talk.state?.state === 'event' ? told : null;
  if (today && u.facet === 'how') return ofDay({ ...u, facet: 'feel' }, k, ago);
  // Nothing of that day has stayed with them, as after a time skip: then there is no company, no place and no reason to tell of.
  if (!day?.did.length && !told && (['who', 'where', 'why', 'much', 'more'].includes(u.facet) || (!today && ['how', 'next'].includes(u.facet)))) {
    return [...(u.facet === 'why' ? [say(u, 'none', {}, { day: ago })] : []), say({ ...u, facet: 'what' }, 'none', {}, { day: ago })];
  }
  switch (u.facet) {
    case 'what': case 'is': {
      const w = { ...u, facet: 'what' as const };
      if (!day && ago > 7 && !today) return [say(w, 'unknown', {}, { day: ago })];
      const event = told && !today && told.weight >= 4 ? [say(w, 'event', { event: happened(k, told) }, { day: ago, who: told.who.map((x) => x.id), moment: told })] : [];
      return [...event, ...(deed ? [say(w, 'did', { did: didText(deed) }, at)] : []), say(w, 'none', {}, { day: ago })];
    }
    case 'who': {
      const some = deed?.with.length ? [say(u, 'some', { names: listOf(deed.with.map((x) => x.name)) }, at)] : [say(u, 'alone', {}, at)];
      return [...(last ? aboutIt(last, u, k, 'who') : []), ...some];
    }
    case 'where': return deed?.where ? [say(u, 'any', { where: deed.where }, at)] : [];
    case 'why': {
      return [...(last ? [...aboutIt(last, u, k, 'why'), say(u, 'event', {}, { day: ago, who: last.who.map((x) => x.id), moment: last })] : []), say(u, (deed?.why && REASON[deed.why]) || 'other', {}, at), say(u, 'other', {}, at)];
    }
    case 'feel': {
      if (today) return deed ? [say(u, mood(k) === 'low' || deed.got?.count === 0 ? 'plain' : 'good', { did: didText(deed) }, at)] : [say(u, 'none', {}, at)];
      const hard = (told && HARD.has(told.kind)) || deed?.got?.count === 0;
      return [say(u, hard ? 'hard' : told || (deed?.with.length ?? 0) > 0 || (deed && thisDay(k, `feel${ago}`) > 0.5) ? 'good' : 'plain', {}, { ...at, moment: told })];
    }
    case 'much': return [deed?.got && deed.got.count > 0 ? say(u, 'some', { thing: thingText(deed.got.thing, deed.got.count) }, at) : say(u, 'nothing', {}, at)];
    case 'more': return [deed ? say(u, 'did', { did: didText(deed) }, at) : say(u, 'none', {}, { day: ago })];
    case 'when': return ofDay({ ...u, facet: 'what' }, k, ago);
    default: return [say(u, 'any', {}, at)];
  }
}

const NOW_WHY: Partial<Record<ActionKind, string>> = { EAT: 'hunger', FORAGE: 'hunger', FISH: 'hunger', HUNT: 'hunger', DRINK: 'thirst', SLEEP: 'tired', REST: 'tired', WARM: 'cold', MAKE_FIRE: 'cold', TEND_FIRE: 'cold', PRAY: 'voice', PREACH: 'voice', WORSHIP: 'voice', OFFER: 'voice' };
const nextDoing = (k: Knowing): string | null => { const p = k.talk.plans[0]; return p ? doingWords(p.act, p.who) : null; };

export const DAY: Record<string, Answerer> = {
  'day.now': (u, k) => {
    const doing = k.facts?.doing ?? null;
    if (u.facet === 'why') {
      const n = needs(k);
      if (!doing) return [say(u, 'idle')];
      const why = NOW_WHY[doing.act];
      const fits = why === 'hunger' ? (n?.satiety ?? 0) < 65 : why === 'tired' ? (n?.energy ?? 0) < 60 : why !== undefined;
      const { errand } = k.talk;
      return [...(errand?.act === doing.act ? [say(u, 'voice')] : errand?.step === doing.act ? [say(u, 'step', { do: doText(errand.act, errand.who) }), say(u, 'voice')] : []), ...(k.talk.plans.some((p) => p.act === doing.act) ? [say(u, 'plan')] : []), ...(why && fits ? [say(u, why)] : []), say(u, 'other')];
    }
    if (u.facet === 'who') return [doing?.who ? say(u, 'some', { who: doing.who }, { who: idOf(k, doing.who) }) : say(u, 'alone')];
    if (u.facet === 'next') { const next = nextDoing(k); return [next ? say(u, 'plan', { doing: next }) : say(u, 'none')]; }
    return [];
  },
  'day.tomorrow': (u, k) => {
    // What the voice asked for comes first; then their own plan.
    const next = k.talk.errand ? doingWords(k.talk.errand.act, k.talk.errand.who) : nextDoing(k);
    return ['what', 'is', 'next', 'more'].includes(u.facet) ? [say({ ...u, facet: 'what' }, next ? 'plan' : 'none', next ? { doing: next } : {})] : [];
  },
  'day.today': (u, k) => ofDay(u, k, 0),
  'day.before': (u, k) => ofDay(u, k, u.day && u.day > 0 ? u.day : (goesOn(u, k) ? k.talk.state?.day : null) ?? 1),
  'day.lately': (u, k) => {
    const lately = (goesOn(u, k) ? moments(k, k.talk.life.map((m) => m.kind)) : k.talk.life).filter((m) => daysAgo(k, m.tick) <= 12 && m.weight >= 3 && m.kind !== 'voice');
    const m = goesOn(u, k) ? lately[0] : [...lately].sort((a, b) => b.weight - a.weight || b.tick - a.tick)[0];
    const deed = k.talk.days.flatMap((d) => d.did)[0];
    if (u.facet === 'what' || u.facet === 'is' || u.facet === 'who') {
      const w = { ...u, facet: 'what' as const };
      return [...(m ? [say(w, 'event', { event: happened(k, m), when: when(k, m.tick) }, { who: m.who.map((x) => x.id), moment: m })] : []), ...(deed ? [say(w, 'did', { did: didText(deed) }, { who: ids(deed) })] : []), say(w, 'none')];
    }
    return u.facet === 'feel' ? [say(u, m ? (HARD.has(m.kind) ? 'hard' : 'good') : 'plain', {}, { moment: m ?? null })] : [];
  },
  'day.night': (u, k) => {
    const awake = !k.talk.night.slept;
    if (u.facet === 'where') return [say(u, k.facts?.home.roof ? 'roof' : 'open')];
    return u.facet === 'what' || u.facet === 'is' || u.facet === 'how' || u.facet === 'much' ? [say({ ...u, facet: 'what' }, awake ? 'awake' : 'slept')] : u.facet === 'why' ? [awake ? say(u, 'awake') : say({ ...u, facet: 'what' }, 'slept')] : [];
  },
  'day.meal': (u, k) => {
    const food = k.talk.days.slice(0, 2).flatMap((d) => d.did).find((d) => d.got && d.got.count > 0 && /berries|fruit|grain|porridge|roots|meat|fish|eggs|milk/.test(d.got.thing))?.got;
    return u.facet === 'what' || u.facet === 'is' ? [food && (needs(k)?.satiety ?? 50) > 30 ? say({ ...u, facet: 'what' }, 'some', { thing: thingText(food.thing, food.count) }) : say({ ...u, facet: 'what' }, 'none')] : [];
  },
};

// ---- their work -----------------------------------------------------------------------------------------------------

interface Craft { acts: readonly ActionKind[]; needs?: Discovery }
const CRAFTS: Readonly<Record<string, Craft>> = {
  'work.fish': { acts: ['FISH'], needs: 'FISHING' }, 'work.hunt': { acts: ['HUNT'] }, 'work.forage': { acts: ['FORAGE'] }, 'work.farm': { acts: ['PLANT', 'TEND', 'HARVEST'], needs: 'FARMING' },
  'work.herd': { acts: ['HERD'], needs: 'DOMESTICATION' }, 'work.cook': { acts: ['COOK'], needs: 'COOKING' }, 'work.build': { acts: ['BUILD', 'REPAIR'], needs: 'SHELTER' }, 'work.craft': { acts: ['CRAFT'], needs: 'STONE_TOOLS' },
  'work.carve': { acts: ['CARVE'], needs: 'CARVING' }, 'work.fire': { acts: ['MAKE_FIRE', 'TEND_FIRE'], needs: 'FIRE' }, 'work.wood': { acts: ['GATHER_WOOD'] }, 'work.stone': { acts: ['GATHER_STONE'] },
  'work.write': { acts: ['WRITE', 'READ'], needs: 'WRITING' }, 'work.teach': { acts: ['TEACH'] }, 'work.story': { acts: ['TELL_STORY'] }, 'work.play': { acts: ['PLAY'] }, 'work.heal': { acts: ['CARE'], needs: 'MEDICINE' },
  'work.explore': { acts: ['EXPLORE', 'WANDER'] }, 'work.climb': { acts: ['CLIMB'] }, 'work.swim': { acts: ['CROSS'] }, 'work.sing': { acts: [] }, 'work.dance': { acts: [] }, 'work.pray': { acts: ['PRAY', 'WORSHIP'] },
  'work.trade': { acts: [] }, 'work.rest': { acts: ['REST', 'SIT', 'SIT_BY_WATER'] },
};
/** The last time they did it, as far as their diary goes back. */
function lastTime(k: Knowing, acts: readonly ActionKind[]): { deed: Deed; ago: number } | null {
  for (const d of [...k.talk.days].sort((a, b) => a.ago - b.ago)) {
    const deed = d.did.find((x) => acts.includes(x.act));
    if (deed) return { deed, ago: d.ago };
  }
  return null;
}
const work: Answerer = (u, k) => {
  const craft = CRAFTS[u.matter];
  if (!craft) return [];
  const can = !craft.needs || k.me.knowledge.includes(craft.needs);
  const last = lastTime(k, craft.acts);
  const at = { day: last?.ago ?? null, who: ids(last?.deed) };
  switch (u.facet) {
    case 'is': return [say(u, can ? 'can' : 'cannot')];
    case 'how': return [say(u, can ? 'can' : 'cannot')];
    case 'feel': return [can ? say(u, taste(k, u.matter) === 'like' || k.talk.skills[0]?.skill === craftDoing(craft.needs ?? '') ? 'like' : 'plain') : say({ ...u, facet: 'is' }, 'cannot')];
    case 'when': return [last ? say(u, 'did', { when: when(k, k.talk.tick - last.ago * 144) }, at) : say(u, 'never')];
    case 'where': return [last?.deed.where ? say(u, 'did', { where: last.deed.where }, at) : say(u, 'never')];
    case 'who': return [last ? (last.deed.with.length ? say(u, 'did', { names: listOf(last.deed.with.map((w) => w.name)) }, at) : say(u, 'alone', {}, at)) : say({ ...u, facet: 'when' }, 'never')];
    case 'much': return [last?.deed.got && last.deed.got.count > 0 ? say(u, 'some', { thing: thingText(last.deed.got.thing, last.deed.got.count) }, at) : say(u, last ? 'nothing' : 'any', {}, at), ...(last ? [] : [say({ ...u, facet: 'when' }, 'never')])];
    case 'what': {
      const taught = u.matter === 'work.teach' ? moments(k, ['taught'])[0] : undefined;
      const traded = u.matter === 'work.trade' ? moments(k, ['traded'])[0] : undefined;
      if (taught?.who[0]) return [say(u, 'taught', { who: taught.who[0].name, thing: craftDoing(taught.thing ?? '') }, { who: [taught.who[0].id], moment: taught }), say(u)];
      if (traded?.who[0]) return [say(u, 'did', { who: traded.who[0].name, thing: thingWord(traded.thing, traded.count) }, { who: [traded.who[0].id], moment: traded }), say(u)];
      return [say(u)];
    }
    default: return [say(u)];
  }
};
export const WORK: Record<string, Answerer> = { work };
