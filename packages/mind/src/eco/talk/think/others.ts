import type { Moment, MomentKind, PersonKnown } from '@qh/contracts';
import { QUARREL_CAUSES, thingText } from '@qh/contracts';
import { wordsOf } from '../../nlu/intent.js';
import { comparativeIn, gradeAnyway, superlativeIn, type Grade } from '../picks.js';
import type { Thought, Understood } from '../types.js';
import { causeOf, craftDoing, deedText, doingWords, isTrue, listOf, momentText, natureText, numberWord, sightWords, thingWord, traitIn } from '../words.js';
import { always, daysAgo, happened, heShe, moments, other, say, whoIs, when, type Answerer, type Knowing } from './core.js';

/** C-MATTERS: the people around them, the village, and what happened. */

// ---- one person -----------------------------------------------------------------------------------------------------

const KIN = new Set<PersonKnown['tie']>(['partner', 'child', 'parent', 'sibling']);
/** "my mother", "my son", "my friend" */
export function tieWords(p: PersonKnown): string {
  const f = p.sex === 'F';
  switch (p.tie) {
    case 'parent': return f ? 'my mother' : 'my father';
    case 'child': return f ? 'my daughter' : 'my son';
    case 'sibling': return f ? 'my sister' : 'my brother';
    case 'partner': return 'my partner';
    case 'friend': return 'my friend';
    default: return 'one of us';
  }
}
type Stand = 'kin' | 'friend' | 'known' | 'rival' | 'stranger' | 'dead';
const standOf = (p: PersonKnown): Stand => (p.tie === 'stranger' ? 'stranger' : !p.alive ? 'dead' : KIN.has(p.tie) ? 'kin' : p.tie === 'rival' || p.liking <= -20 ? 'rival' : p.tie === 'friend' ? 'friend' : 'known');
const feeling = (p: PersonKnown): string =>
  p.tie === 'stranger' ? 'stranger' : !p.alive ? 'dead' : p.tie === 'partner' || p.tie === 'child' || (p.tie === 'parent' && p.liking > -10) || p.liking >= 60 ? 'love' : p.liking <= -15 || p.tie === 'rival' ? 'dislike' : p.liking >= 12 || KIN.has(p.tie) ? 'like' : 'plain';

const FRIENDLY = /\b(?:friends?|partner|wife|husband|mother|father|sister|brother|son|daughter|child|family|related|enemy|rival)\b/;
const HERE = /\b(?:here|there|near|nearby|around|with you|close by)\b/;
const HEALTH = /\b(?:alive|dead|ill|sick|well|ok|okay|hurt|fine|healthy|safe|hungry|alright)\b/;

/** Somebody they were asked about and do not have. */
const nobody: Answerer = (u) => {
  const tie = u.word && u.word !== 'any' ? u.word : 'friend';
  return u.facet === 'why' ? [say(u, tie), say(u)] : u.facet === 'what' || u.facet === 'who' || u.facet === 'is' || u.facet === 'where' ? [say({ ...u, facet: 'what' }, tie)] : [say(u), say({ ...u, facet: 'what' }, tie)];
};

const person: Answerer = (u, k) => {
  const p = other(u, k);
  if (!p) return nobody({ ...u, matter: 'person.none' }, k);
  const base = heShe(p);
  const nature = natureText(p.nature) ?? 'like most of us';
  const at = { who: u.who };
  const t = (state: string, slots: Record<string, string> = {}, more: Partial<Thought> = {}): Thought => say(u, state, { ...base, ...slots }, { ...at, ...more });
  const stand = standOf(p);
  switch (u.facet) {
    case 'who': return [t(stand === 'rival' ? 'known' : stand, { tie: tieWords(p) })];
    case 'what': return [t(stand, { nature, tie: tieWords(p) })];
    case 'feel': return [t(feeling(p))];
    case 'why': {
      const feels = feeling(p);
      const because = p.because ? [t('because', { because: happened(k, p.because) }, { moment: p.because })] : [];
      return [...because, t(KIN.has(p.tie) && feels !== 'dislike' ? 'kin' : feels === 'dislike' ? 'dislike' : feels === 'plain' || feels === 'stranger' ? 'plain' : 'like')];
    }
    case 'where':
      if (!p.alive) return [t('dead')];
      if (p.near && p.doing) return [t('here', { doing: doingWords(p.doing) })];
      return [p.where ? t('near', { where: p.where }) : t('unknown')];
    case 'when': return [p.latest ? t('latest', { event: happened(k, p.latest), when: when(k, p.latest.tick) }, { moment: p.latest }) : t('none')];
    case 'how': return [t(!p.alive && p.tie !== 'stranger' ? 'dead' : p.ill ? 'ill' : p.near || KIN.has(p.tie) ? 'well' : 'unknown')];
    case 'much': return [p.tie === 'stranger' ? t('unknown') : t('age', { count: numberWord(p.age) })];
    case 'is': {
      const text = u.text.toLowerCase();
      if (HERE.test(text)) return person({ ...u, facet: 'where' }, k);
      if (HEALTH.test(text)) return person({ ...u, facet: 'how' }, k);
      if (FRIENDLY.test(text)) return person({ ...u, facet: 'who' }, k);
      const asked = traitIn(wordsOf(u.text).words);
      if (p.tie === 'stranger') return [t('unknown')];
      if (!asked) return person({ ...u, facet: 'what' }, k);
      // Whoever cannot stand somebody does not call them kind.
      const true_ = isTrue(p.nature, asked.trait);
      return [t(true_ === 'middle' && asked.trait === 'empathy' ? (p.liking >= 25 ? 'yes' : p.liking <= -25 ? 'no' : 'middle') : true_, { trait: asked.word })];
    }
    case 'more': return [
      ...(p.work && always(k, `more|${p.id}`) < 0.6 ? [t('work', { work: p.work })] : []), ...(p.children.length ? [t('family', { names: listOf(p.children) })] : []), ...(p.work ? [t('work', { work: p.work })] : []), t('plain'),
    ];
    default: return [t('any')];
  }
};

/** Quarrels, what they learned, how they met: one side of two people. */
const between = (states: (p: PersonKnown, u: Understood, k: Knowing) => Array<readonly [state: string, slots?: Record<string, string>, moment?: Moment | null]>): Answerer => (u, k) => {
  const p = other(u, k);
  if (!p) return nobody({ ...u, matter: 'person.none', facet: 'what' }, k);
  return states(p, u, k).map(([state, slots, moment]) => say(u, state, { ...heShe(p), ...slots }, { who: u.who, moment: moment ?? null }));
};
/** What was compared, kept for the next question: "Why?" */
const keepGrade = (g: Grade): string => `${g.what ?? ''}|${g.words}`;
const gradeOf = (u: Understood, k: Knowing, read: (text: string) => Grade | null): Grade | null => {
  const now = read(u.text);
  if (now) return now;
  const [what, words] = (k.talk.state?.matter === u.matter ? k.talk.state.thing ?? '' : '').split('|');
  return words ? { what: what || null, words } : null;
};
/** How much of it somebody has, as far as the one who is asked can tell; null when they cannot. */
function howMuch(k: Knowing, p: PersonKnown | null, what: string): number | null {
  const skill = what.replace(/^-/, '');
  const sign = what.startsWith('-') ? -1 : 1;
  const nature = p ? p.nature : k.talk.nature;
  if (skill === 'age') return sign * (p ? p.age : k.me.ageYears);
  if (p?.tie === 'stranger') return null;
  if (nature.includes(what)) return 1;
  if (nature.includes(sign > 0 ? `-${what}` : skill)) return -1;
  if (k.talk.village.best.some((b) => b.what === what && b.who.id === (p?.id ?? k.me.id))) return 2;
  if (!p) return sign * ((k.talk.skills.find((s) => s.skill === skill)?.level ?? 0) >= 12 ? 1 : 0);
  return p.work === skill ? sign : 0;
}
const compare: Answerer = (u, k) => {
  const a = whoIs(k, u.who[0]);
  const b = whoIs(k, u.who[1]);
  if (!a) return nobody({ ...u, matter: 'person.none', facet: 'what' }, k);
  if (u.facet === 'why' || u.facet === 'more') return [say(u, 'any', heShe(a), { thing: k.talk.state?.thing ?? null })];
  if (u.facet === 'feel' && b) {
    // Nobody chooses between their children, or between their mother and their father.
    const [more, less] = a.liking >= b.liking ? [a, b] : [b, a];
    const near = more.liking - less.liking < 12 || (KIN.has(a.tie) && KIN.has(b.tie));
    return [say(u, near ? 'same' : 'one', { who: more.name, other: less.name }, { who: near ? u.who : [more.id, less.id], thing: null })];
  }
  const grade = gradeOf(u, k, comparativeIn);
  const w = { ...u, facet: 'who' as const };
  if (!grade) return [];
  const more = { thing: keepGrade(grade) };
  const [x, y] = grade.what === null ? [null, null] : [howMuch(k, a, grade.what), howMuch(k, b, grade.what)];
  if (x === null || y === null || x === y) return [say(w, 'same', { braver: grade.words }, more)];
  const [first, last] = x > y ? [a, b] : [b, a];
  if (!first) return [say(w, 'self', { other: last!.name, braver: grade.words }, { ...more, who: [last!.id] })];
  return [say(w, 'one', { who: first.name, other: last?.name ?? 'me', braver: grade.words }, { ...more, who: [first.id, ...(last ? [last.id] : [])] })];
};
const HOW_THEY_DIED = new Set(['starvation', 'dehydration', 'exposure', 'injury', 'illness', 'old_age', 'violence', 'drowning']);

export const PERSON: Record<string, Answerer> = {
  person,
  'person.none': nobody,
  'person.quarrel': (u, k) => {
    const q = other(u, k)?.quarrel ?? null;
    const slots = { when: q ? when(k, q.tick) : '' };
    // Without a quarrel there is no reason, no beginning and no end to it either.
    if (!q) return between(() => [['none']])({ ...u, facet: 'what' }, k);
    const cause = u.facet === 'why' ? causeCell(q) : null;
    return between(() => [...(cause ? [[cause, slots, q] as const] : []), [u.facet === 'what' || u.facet === 'is' ? 'did' : 'any', slots, q]])(u, k);
  },
  'person.compare': compare,
  'person.taught': between((p, u, k) => {
    const m = k.talk.life.find((x) => x.kind === 'taught_me' && x.who.some((w) => w.id === p.id));
    if (u.facet === 'what' || u.facet === 'is' || u.facet === 'who') return [...(m ? [['some', { thing: craftDoing(m.thing ?? '') }, m] as const] : []), [KIN.has(p.tie) || p.liking > 20 ? 'life' : 'none']];
    return u.facet === 'when' ? (m ? [['any', { when: when(k, m.tick) }, m]] : []) : [['any', {}, m ?? null]];
  }),
  'person.miss': between((p, u) => (u.facet === 'feel' || u.facet === 'is' || u.facet === 'what' ? [[!p.alive ? 'dead' : p.near ? 'near' : 'away']] : [['any']])),
  'person.met': between((p, u) => (u.facet === 'how' || u.facet === 'what' || u.facet === 'where' ? [[KIN.has(p.tie) && p.tie !== 'partner' ? 'kin' : p.tie === 'partner' ? 'partner' : 'other']] : [['any']])),
  'person.died': between((p, u, k) => {
    if (p.alive) return [['alive']];
    const slots = { when: when(k, p.death?.tick ?? k.talk.tick) };
    const m = k.talk.life.find((x) => x.kind === 'death' && x.who.some((w) => w.id === p.id)) ?? null;
    return u.facet === 'how' || u.facet === 'what' || u.facet === 'is' ? [[HOW_THEY_DIED.has(p.death?.cause ?? '') ? p.death!.cause : 'illness', slots, m]] : [['any', slots, m]];
  }),
  'person.love': between((p, u) => (u.facet === 'feel' || u.facet === 'is' ? [[!p.alive ? 'dead' : p.tie === 'partner' ? 'partner' : KIN.has(p.tie) ? 'family' : p.liking >= 45 && !p.partner ? 'maybe' : 'no']] : [['any']])),
  'person.gift': between((p, u, k) => {
    const m = k.talk.life.find((x) => (x.kind === 'fed' || x.kind === 'fed_me') && x.who.some((w) => w.id === p.id));
    return u.facet === 'what' || u.facet === 'is' ? [m ? [m.kind, { thing: thingText(m.thing ?? 'food', m.count ?? 1), when: when(k, m.tick) }, m] : ['none']] : [['any', {}, m ?? null]];
  }),
  'person.talk': between(() => [['any']]),
  'person.voice': between((p) => [[p.alive ? 'any' : 'dead']]),
};

// ---- the village ----------------------------------------------------------------------------------------------------

const withId = (k: Knowing, who: { id: number; name: string } | null): { slots: { who: string }; more: { who: number[] } } => ({ slots: { who: who?.name ?? '' }, more: { who: who && who.id !== k.me.id ? [who.id] : [] } });
/** News, best told first: heavy and new. */
const newsOf = (k: Knowing): Moment[] => k.talk.village.news.filter((m) => daysAgo(k, m.tick) <= 60 && m.who[0]?.id !== k.me.id).sort((a, b) => b.weight - daysAgo(k, b.tick) / 4 - (a.weight - daysAgo(k, a.tick) / 4));

export const VILLAGE: Record<string, Answerer> = {
  'village.life': (u, k) => [say(u, 'any', { people: k.talk.village.people })],
  'village.leader': (u, k) => {
    const l = k.talk.village.leader;
    const self = l?.who.id === k.me.id;
    const { slots, more } = withId(k, l?.who ?? null);
    const liking = whoIs(k, l?.who.id)?.liking ?? 0;
    if (u.facet === 'who' || (self && u.facet !== 'more')) return [!l ? say({ ...u, facet: 'who' }, 'none') : self ? say({ ...u, facet: 'who' }, 'self') : say(u, 'some', { ...slots, as: l.as }, more)];
    if (u.facet === 'feel' || u.facet === 'is') return [say({ ...u, facet: 'feel' }, !l ? 'none' : liking < -5 ? 'bad' : 'good', slots, more)];
    return [say(u, l ? 'some' : 'none', slots, more), say(u)];
  },
  'village.rules': (u, k) => {
    const { rules } = k.talk.village;
    if (u.facet !== 'what' && u.facet !== 'much') return [say(u)];
    const rule = rules.length ? rules[(k.talk.state?.matter === u.matter ? 1 : 0) % rules.length]! : '';
    return [rule ? say({ ...u, facet: 'what' }, 'some', { rule: rule.replace(/[.!…]+$/, '') }) : say({ ...u, facet: 'what' }, 'none')];
  },
  'village.food': (u, k) => {
    const days = k.talk.village.storeDays ?? 0;
    const state = days >= 9 ? 'plenty' : days >= 1 ? 'thin' : 'none';
    const slots = { days: days === 1 ? 'one day' : `${numberWord(Math.min(days, 999))} days` };
    if (u.facet === 'why' || u.facet === 'next') return [say(u, state === 'plenty' ? 'plenty' : 'thin', slots)];
    return u.facet === 'what' || u.facet === 'much' || u.facet === 'is' ? [say({ ...u, facet: u.facet === 'is' ? 'what' : u.facet }, state, slots)] : [say(u)];
  },
  'village.houses': (u, k) => { const n = k.talk.village.houses; return u.facet === 'what' || u.facet === 'much' ? [n ? say({ ...u, facet: 'what' }, 'any', { count: numberWord(n) }) : say({ ...u, facet: 'what' }, 'none')] : [say(u)]; },
  'village.healer': (u, k) => { const h = k.talk.village.healer; const { slots, more } = withId(k, h); return u.facet === 'who' || u.facet === 'is' ? [say({ ...u, facet: 'who' }, h ? 'some' : 'none', slots, more)] : [say(u)]; },
  'village.messenger': (u, k) => {
    const m = k.talk.village.messenger;
    const { slots, more } = withId(k, m);
    if (u.facet === 'who' || u.facet === 'is') return [say({ ...u, facet: 'who' }, !m ? 'none' : m.id === k.me.id ? 'self' : 'some', slots, more)];
    return u.facet === 'feel' ? [say(u, !m ? 'none' : (whoIs(k, m.id)?.liking ?? 0) < -5 ? 'bad' : 'good', slots, more)] : [say(u)];
  },
  'village.gods': (u, k) => {
    const god = k.talk.village.gods[0];
    const state = god ? 'some' : 'none';
    return u.facet === 'who' || u.facet === 'what' || u.facet === 'is' ? [say(u, state, { god: god ?? '' })] : [say(u)];
  },
  'village.temple': (u, k) => {
    if (u.facet === 'where' || /\bhow far\b/i.test(u.text)) {
      const building = k.talk.errand?.act === 'BUILD' && k.talk.errand.thing
        ? k.talk.errand.thing
        : k.talk.village.building ?? null;
      if (building && ['temple', 'shrine', 'ship', 'raft'].includes(building)) {
        const matter = building === 'temple' || building === 'shrine' ? 'ask.temple' : 'ask.boat';
        return [{ matter, facet: 'is', state: 'going', slots: { thing: thingText(building) } }];
      }
    }
    return u.facet === 'is' || u.facet === 'where' ? [say({ ...u, facet: 'is' }, k.talk.village.temple ? 'yes' : 'no')] : [say(u)];
  },
  'village.others': (u, k) => {
    const met = k.talk.village.others.filter((o) => o.met).map((o) => o.name);
    const heard = k.talk.village.others.map((o) => o.name);
    const state = met.length ? 'met' : heard.length ? 'heard' : 'none';
    return u.facet === 'who' || u.facet === 'feel' || u.facet === 'what' || u.facet === 'is' ? [say({ ...u, facet: u.facet === 'feel' ? 'feel' : 'who' }, state, { names: listOf(met.length ? met : heard) })] : [say(u)];
  },
  'village.news': (u, k) => {
    const list = newsOf(k);
    const m = u.facet === 'more' ? list[1] : list[0];
    const about = m ? { who: m.who.map((w) => w.id), moment: m } : {};
    if (u.facet === 'what' || u.facet === 'is' || u.facet === 'more') return [m ? say({ ...u, facet: u.facet === 'more' ? 'more' : 'what' }, 'event', { event: momentText({ ...m, part: 'saw' }, ''), when: when(k, m.tick) }, about) : say({ ...u, facet: u.facet === 'more' ? 'more' : 'what' }, 'none')];
    return u.facet === 'who' ? [m?.who[0] ? say(u, 'any', { who: m.who[0].name }, about) : say({ ...u, facet: 'what' }, 'none')] : [say(u, 'any', {}, about)];
  },
  'village.begin': (u, k) => { const w = k.talk.village.winters; return [say(u, 'any', { winters: w < 1 ? 'not even one winter' : w === 1 ? 'one winter' : `${numberWord(w)} winters` })]; },
  'village.children': (u, k) => {
    const v = k.talk.village;
    if (u.facet === 'much' || u.facet === 'is') return [say({ ...u, facet: 'much' }, v.children ? 'some' : 'none', { count: v.children === 1 ? 'one' : numberWord(v.children) })];
    if (u.facet !== 'who') return [say(u)];
    return v.newest ? [say(u, 'newest', { who: v.newest.who.name, when: when(k, v.newest.tick) }, { who: [v.newest.who.id] })] : [say({ ...u, facet: 'much' }, 'none')];
  },
  'village.oldest': (u, k) => {
    const o = k.talk.village.oldest;
    const { slots, more } = withId(k, o);
    return u.facet === 'who' ? [say(u, o && o.id !== k.me.id ? 'other' : 'self', slots, more)] : [say(u, 'any', slots, more)];
  },
  'village.best': (u, k) => {
    const grade = gradeOf(u, k, (text) => superlativeIn(text) ?? gradeAnyway(text));
    if (!grade) return [];
    const first = k.talk.village.best.find((b) => b.what === grade.what);
    const best = first?.who;
    const more = { thing: keepGrade(grade), who: best && best.id !== k.me.id ? [best.id] : [] };
    if (!first || !best) return [say({ ...u, facet: 'who' }, 'none', { best: grade.words }, more)];
    const slots = { ...heShe({ name: best.name, sex: first.sex }), who: best.name, best: grade.words };
    const self = best.id === k.me.id;
    if (u.facet === 'is') return [(u.who[0] ?? k.me.id) !== best.id && !self ? say(u, 'no', slots, more) : self ? say({ ...u, facet: 'who' }, 'self', slots, more) : say(u, 'yes', slots, more)];
    if (u.facet === 'more') return [say(u, 'any', slots, more)];
    return [say({ ...u, facet: u.facet === 'why' || (u.facet === 'feel' && self) ? u.facet : 'who' }, self ? 'self' : 'one', slots, more)];
  },
  'village.known': (u, k) => { const last = k.talk.village.known.at(-1); return [say(u, 'any', { thing: last ? craftDoing(last) : 'finding food' })]; },
  /** The one they like least (C-LIKING): most of the time nothing has happened between them. Family only after a quarrel. */
  'village.cold': (u, k) => {
    const fell = (p: PersonKnown): boolean => standOf(p) === 'rival';
    const [least] = k.talk.people.filter((p) => p.alive && p.tie !== 'stranger' && (fell(p) || (p.liking <= -8 && !KIN.has(p.tie)))).sort((a, b) => Number(fell(b)) - Number(fell(a)) || a.liking - b.liking || a.id - b.id);
    if (u.facet === 'more') return [say(u)];
    if (!least) return [say({ ...u, facet: 'who' }, 'none')];
    const them = { ...u, who: [least.id] };
    return u.facet === 'why' ? person({ ...them, matter: 'person' }, k) : [say({ ...u, facet: 'who' }, fell(least) ? 'rival' : 'some', { ...heShe(least), who: least.name }, { who: them.who })];
  },
  'village.trouble': (u, k) => {
    const worst = [...k.talk.people].filter((p) => p.alive && p.liking <= -20).sort((a, b) => a.liking - b.liking)[0];
    return u.facet === 'who' || u.facet === 'is' ? [worst ? say({ ...u, facet: 'who' }, 'some', { who: worst.name }, { who: [worst.id] }) : say({ ...u, facet: 'who' }, 'none')] : [say(u)];
  },
};

// ---- what happened --------------------------------------------------------------------------------------------------

const EVENTS: Readonly<Record<string, readonly MomentKind[]>> = {
  'event.birth': ['birth'], 'event.death': ['death', 'buried'], 'event.bond': ['bond', 'courted'], 'event.argued': ['argued', 'rivals'], 'event.fought': ['fought'], 'event.friends': ['friends'],
  'event.made_up': ['made_up'], 'event.fed': ['fed', 'fed_me'], 'event.taught': ['taught', 'taught_me'], 'event.learned': ['learned'], 'event.built': ['built'], 'event.made': ['made', 'wrote'],
  'event.hunted': ['hunted'], 'event.moved': ['moved', 'split'], 'event.lost_home': ['lost_home'], 'event.ill': ['ill'], 'event.hunger': ['hunger'], 'event.storm': ['storm'], 'event.flood': ['flood', 'aboard'],
  'event.wonder': ['wonder'], 'event.voice': ['voice'], 'event.sign': ['sign'], 'event.mob': ['mob'], 'event.rescued': ['rescued'],
};
/** the matter that a moment belongs to */
export const matterOf = (m: Moment): string => Object.entries(EVENTS).find(([, kinds]) => kinds.includes(m.kind))?.[0] ?? 'day.lately';

/** C-QUARREL: what they fell out about, from their side: whoever was angry at first says it differently from the other one. */
function causeCell(m: Moment): string | null {
  const cause = QUARREL_CAUSES.find((c) => c === m.thing);
  return cause ? (m.part === 'got' && (cause === 'food' || cause === 'work') ? `${cause}_got` : cause) : null;
}

const event: Answerer = (u, k) => {
  const kinds = EVENTS[u.matter] ?? [];
  const m = u.matter === 'event.voice' ? k.talk.life.filter((x) => x.kind === 'voice').sort((a, b) => a.tick - b.tick)[0] : moments(k, kinds, u.who)[0] ?? (u.who.length ? undefined : strongestOf(k, kinds));
  if (!m) return [say({ ...u, facet: 'what' }, 'none')];
  const about = { who: m.who.map((w) => w.id), moment: m };
  const state = m.part === 'did' ? 'did' : 'got';
  const slots = {
    who: m.who[0]?.name ?? 'somebody', when: when(k, m.tick), where: m.kind === 'sign' ? sightWords(m.thing) : m.where ?? 'not far from here',
    thing: m.kind === 'wrote' ? 'a tablet' : m.kind === 'hunted' ? thingWord(m.thing) : thingWord(m.thing, m.count), cause: causeOf(m.thing),
  };
  // An event that is always one or the other has only that state in its cells.
  const own = [state, state === 'did' ? 'got' : 'did'].map((s) => say(u, s, slots, about)).filter((t) => k.data.cells.has(`${t.matter}/${t.facet}/${t.state}`));
  // C-QUARREL: what it was about.
  const cause = u.facet === 'why' && m.kind === 'argued' ? causeCell(m) : null;
  return [...(cause ? [say({ ...u, matter: 'person.quarrel' }, cause, { ...slots, other: slots.who }, about)] : []), ...own, say(u, 'any', slots, about)];
};
const strongestOf = (k: Knowing, kinds: readonly MomentKind[]): Moment | undefined => k.talk.life.filter((m) => kinds.includes(m.kind)).sort((a, b) => b.weight - a.weight || b.tick - a.tick)[0];

const deedWords = (m: Moment): string => deedText(m.thing as Parameters<typeof deedText>[0], m.who[0]?.name ?? null);

export const EVENT: Record<string, Answerer> = {
  event,
  'event.errand': (u, k) => {
    const now = k.talk.errand;
    const last = moments(k, ['errand'])[0];
    const talked = k.talk.state;
    const refused = talked && ((talked.matter.startsWith('ask.') && ['no', 'wrong', 'no_skill', 'need', 'child', 'busy'].includes(talked.state)) || (talked.matter === u.matter && talked.state === 'refused'));
    const state = refused ? 'refused' : now ? 'going' : last ? (last.count === 0 ? 'failed' : 'done') : 'none';
    const slots = { deed: last ? deedWords(last) : '', doing: now ? doingWords(now.act, now.who) : '' };
    const about = { moment: last ?? null, who: last?.who.map((w) => w.id) ?? [] };
    if (u.facet === 'why' || u.facet === 'how' || u.facet === 'feel' || u.facet === 'next') return [say(u, state, slots, about), ...(state === 'done' || state === 'failed' || state === 'refused' ? [] : [say({ ...u, facet: 'is' }, state, slots, about)])];
    return u.facet === 'more' ? [say(u)] : [say({ ...u, facet: 'is' }, state, slots, about)];
  },
};
