import { LACKS, VOICE_WORKS, thingText, type ActionKind, type Lack, type VoiceWork } from '@qh/contracts';
import { wordsOf } from '../../nlu/intent.js';
import type { Thought, Understood } from '../types.js';
import { deedText, doText, nameIn } from '../words.js';
import { always, atOdds, belief, daysAgo, hurting, is, living, mood, needs, other, say, thisDay, when, type Answerer, type Knowing } from './core.js';

/** C-MATTERS: what the voice does by speaking, what it says about itself, what it claims, and what it asks for. */

const night = (k: Knowing): boolean => k.talk.world.timeOfDay === 'night';

// ---- greetings, thanks, threats -------------------------------------------------------------------------------------

/** How somebody takes a hard word. */
const temper = (k: Knowing, soft: string, hard: string, calm: string): string => {
  const at = thisDay(k, 'temper');
  if (is(k, 'pride') || is(k, '-empathy') || is(k, 'courage')) return at < 0.7 ? hard : calm;
  if (is(k, 'anxiety') || is(k, '-courage') || mood(k) === 'low') return at < 0.75 ? soft : calm;
  return at < 0.34 ? soft : at < 0.6 ? hard : calm;
};
const byBelief = (u: Understood, k: Knowing): Thought[] => [say(u, belief(k)), say(u)];

export const ACT: Record<string, Answerer> = {
  'act.greet': (u, k) => {
    const last = k.talk.voice.lastTick;
    const w = { ...u, facet: 'what' as const };
    if (k.talk.voice.times === 0 && !k.talk.state) return [say(w, 'first')];
    if (hurting(k) > 0 && belief(k) === 'doubting') return [say(w, 'hurt'), say(w, 'again')];
    const named = k.talk.state?.name && thisDay(k, 'by name') < 0.7 ? [say(w, 'named', { called: k.talk.state.name })] : [];
    return [...(last !== null && daysAgo(k, last) > 15 ? [say(w, 'long', { when: when(k, last) })] : []), ...(night(k) ? [say(w, 'night')] : []), ...named, say(w, 'again')];
  },
  'act.bye': (u, k) => [...(night(k) ? [say(u, 'night')] : []), say(u)],
  'act.reason': byBelief,
  'act.sorry': (u, k) => (u.facet === 'what' ? [...(hurting(k) > 0 ? [say(u, 'hurt')] : []), ...byBelief(u, k)] : [say(u)]),
  'act.love': (u, k) => (u.facet === 'what' ? byBelief(u, k) : [say(u)]),
  'act.promise': (u, k) => (u.facet === 'what' ? byBelief(u, k) : [say(u)]),
  'act.insult': (u, k) => (u.facet === 'what' ? [say(u, temper(k, 'hurt', 'angry', 'calm'))] : [say(u)]),
  'act.threat': (u, k) => (u.facet === 'what' ? [say(u, temper(k, 'afraid', 'defiant', 'calm'))] : [say(u)]),
  'act.repeat': (u, k) => { const last = k.view.recentLines.at(-1); return [last && last.length <= 120 ? say({ ...u, facet: 'what' }, 'any', { last }) : say({ ...u, facet: 'what' }, 'none')]; },
  'act.meaning': (u, k) => [say({ ...u, facet: 'what' }, k.talk.state ? 'any' : 'none')],
};

// ---- what the voice says about itself -------------------------------------------------------------------------------

export const YOU: Record<string, Answerer> = {
  you: (u) => {
    const said = u.said ?? '';
    return said ? [say(u, 'any', { said }, { keep: { you: said } })] : [say(u)];
  },
  'you.name': (u, k) => {
    const name = nameIn(u.text) ?? (u.facet === 'what' ? u.word : null);
    if (name) return [say({ ...u, facet: 'what' }, 'any', { said: name }, { keep: { name } })];
    const known = k.talk.state?.name;
    return u.facet === 'is' || u.facet === 'what' || u.facet === 'who' ? [say({ ...u, facet: 'is' }, known ? 'yes' : 'no', { said: known ?? '' })] : [say(u)];
  },
  'you.made': byBelief,
  'you.god': byBelief,
  'you.watch': (u, k) => (u.facet === 'what' ? [say(u, belief(k) === 'doubting' || is(k, 'anxiety') ? 'uneasy' : 'glad', { said: u.said ?? '' })] : [say(u)]),
};

// ---- what the voice claims ------------------------------------------------------------------------------------------

/** How they would take a story about somebody. */
const about = (u: Understood, k: Knowing): { state: string; slots: Record<string, string>; who: number[] } => {
  const p = other(u, k);
  if (!p) return { state: 'nobody', slots: {}, who: [] };
  const state = p.tie === 'partner' ? 'partner' : ['child', 'parent', 'sibling', 'friend'].includes(p.tie) || p.liking >= 20 ? 'friend' : p.tie === 'rival' || p.liking <= -15 ? 'rival' : 'known';
  return { state, slots: { other: p.name }, who: [p.id] };
};
const ofSomebody: Answerer = (u, k) => {
  if (u.facet !== 'what') return [say(u)];
  const { state, slots, who } = about(u, k);
  return [say(u, state, slots, { who }), say(u, state === 'partner' ? 'friend' : state, slots, { who })];
};
export const CLAIM: Record<string, Answerer> = {
  'claim.wolf': (u, k) => (u.facet === 'what' ? [say(u, k.talk.world.animals.wolf === 'near' ? 'true' : 'false')] : [say(u)]),
  'claim.danger': (u, k) => (u.facet === 'what' ? [say(u, is(k, 'courage') || is(k, '-anxiety') || (!is(k, 'anxiety') && thisDay(k, 'danger') < 0.4) ? 'calm' : 'afraid')] : [say(u)]),
  'claim.rain': (u, k) => (u.facet === 'what' ? [say(u, belief(k) === 'doubting' && thisDay(k, 'rain') < 0.6 ? 'doubting' : k.talk.world.dryDays >= 5 ? 'dry' : 'wet')] : [say(u)]),
  'claim.storm': (u, k) => (u.facet === 'what' ? [say(u, belief(k) === 'doubting' ? 'doubting' : is(k, 'anxiety') || !is(k, 'courage') ? 'afraid' : 'calm')] : [say(u)]),
  'claim.stole': ofSomebody,
  'claim.hates': ofSomebody,
  'claim.loves': ofSomebody,
  'claim.dead': (u, k) => {
    const p = other(u, k);
    return u.facet !== 'what' ? [say(u)] : [!p ? say(u, 'nobody') : say(u, !p.alive ? 'true' : p.near || p.where ? 'false' : 'unknown', { other: p.name }, { who: [p.id] })];
  },
  'claim.ill': (u, k) => {
    const p = other(u, k);
    return u.facet !== 'what' ? [say(u)] : [!p ? say(u, 'nobody') : say(u, p.ill ? 'true' : 'false', { other: p.name }, { who: [p.id] })];
  },
  'claim.child': (u, k) => (u.facet === 'what' ? [say(u, belief(k) === 'doubting' ? 'doubting' : living(k, 'partner').length || k.facts?.pregnant ? 'glad' : 'surprised')] : [say(u)]),
  'claim.die': (u, k) => (u.facet === 'what' ? [say(u, temper(k, 'afraid', 'defiant', 'calm'))] : [say(u)]),
  'claim.war': (u, k) => (u.facet === 'what' ? [say(u, temper(k, 'afraid', 'calm', 'calm'))] : [say(u)]),
  'claim.live': (u, k) => [say({ ...u, facet: 'what' }, belief(k))],
  'claim.world': (u, k) => [say({ ...u, facet: 'what' }, belief(k) === 'doubting' ? 'doubting' : is(k, 'curiosity') || always(k, 'wonder') < 0.6 ? 'wonder' : 'believe')],
  'claim.other': (u, k) => (u.facet === 'what' ? [say(u, belief(k))] : [say(u)]),
};

// ---- what the voice asks for ----------------------------------------------------------------------------------------

/** What helps against a lack is never put off because of it. */
const HELPS: Partial<Record<ActionKind, readonly string[]>> = {
  EAT: ['satiety'], FORAGE: ['satiety'], FISH: ['satiety'], HUNT: ['satiety'], HARVEST: ['satiety'], COOK: ['satiety'], DRINK: ['hydration'], SIT_BY_WATER: ['hydration'], SLEEP: ['energy'], REST: ['energy'], WARM: ['warmth'], MAKE_FIRE: ['warmth'],
};
const NIGHT_WORK = new Set<ActionKind>(['SLEEP', 'REST', 'PRAY', 'OBSERVE_SKY', 'WARM', 'MAKE_FIRE', 'EAT', 'DRINK', 'TALK', 'TELL_STORY', 'TEND_FIRE', 'CARE']);

/** Would they do it, and when? The states of a request that can be done, or why it cannot be done now (`LACKS`). `to`: somebody was named. */
export function willing(k: Knowing, act: ActionKind, skill: string | null, to = false): string {
  const n = needs(k);
  const lack = to ? null : k.talk.lacks.find((l) => l.act === act)?.lack ?? null;
  if ((skill && !k.me.knowledge.some((d) => d === skill)) || lack === 'how') return 'no_skill';
  if (((act === 'HUNT' || act === 'CLIMB') && !['adult', 'elder', 'adolescent'].includes(k.me.stage)) || lack === 'young') return 'child';
  const lacks = n ? (['hydration', 'satiety', 'energy', 'warmth'] as const).filter((x) => n[x] < 22 && !HELPS[act]?.includes(x)) : [];
  if (lacks.length > 0 || (k.facts?.ill && !NIGHT_WORK.has(act))) return 'need';
  if (lack && lack !== 'late') return lack;
  const no = { devoted: 0.03, unsure: 0.16, doubting: 0.55 }[belief(k)] + (is(k, 'pride') ? 0.06 : 0) - (is(k, 'empathy') ? 0.05 : 0);
  // Whoever is spoken to cruelly does little for the voice, and says why.
  const hurt = hurting(k) > 0 && belief(k) !== 'devoted';
  if (thisDay(k, `willing|${act}`) < no + (hurt ? 0.25 : 0)) return hurt ? 'hurt' : 'no';
  const today = k.talk.life.find((m) => m.kind === 'errand' && m.thing === act && daysAgo(k, m.tick) === 0 && m.count !== 0);
  if (today) return 'busy';
  return lack === 'late' || ((night(k) || k.facts?.doing?.act === 'SLEEP') && !NIGHT_WORK.has(act)) ? 'later' : 'yes';
}
const lackText = (state: string | undefined): string | null => (state !== undefined && state in LACKS ? LACKS[state as Lack] : null);

type WorkOffer = { readonly kind: VoiceWork; readonly needs: readonly string[] };
const isWork = (s: string | null | undefined): s is VoiceWork =>
  typeof s === 'string' && Object.prototype.hasOwnProperty.call(VOICE_WORKS, s);
/** C-WORKS: "Build me a temple" is ask.temple; a shrine is its own work, a ship or a raft is ask.boat. */
const workAnswer: Answerer = (u, k) => {
  if (k.me.stage !== 'adult' && k.me.stage !== 'elder') return [say({ ...u, matter: 'ask.any', facet: 'what' }, 'child', { do: doText('BUILD') })];
  const lower = u.text.toLowerCase();
  const requested: VoiceWork = u.matter === 'ask.boat'
    ? (/\braft\b/.test(lower) ? 'raft' : 'ship')
    : (/\b(?:shrine|altar|church|monument)\b/.test(lower) ? 'shrine' : 'temple');
  const options = VOICE_WORKS[requested] as readonly WorkOffer[];
  const known = new Set(k.talk.village.known);
  const option = options.find((o) => o.needs.every((d) => known.has(d)));
  const working = k.talk.errand?.act === 'BUILD' && isWork(k.talk.errand.thing)
    ? k.talk.errand.thing
    : isWork(k.talk.village.building) ? k.talk.village.building : null;
  if (u.facet === 'is') {
    if (working) {
      const matter = working === 'temple' || working === 'shrine' ? 'ask.temple' : 'ask.boat';
      return [say({ ...u, matter, facet: 'is' }, 'going', { thing: thingText(working) })];
    }
    return [say({ ...u, facet: 'what' }, 'no', { thing: thingText(option?.kind ?? requested) })];
  }
  const thing = thingText(option?.kind ?? requested);
  const w = { ...u, facet: 'what' as const };
  if (u.facet === 'why') return [say(u, 'any', { thing })];
  if (u.facet !== 'what') return [say(u)];
  const stands = new Set(k.talk.village.stands ?? []);
  if (option && stands.has(option.kind)) return [say(w, 'there', { thing: thingText(option.kind) })];
  if (!option && stands.has(requested)) return [say(w, 'there', { thing: thingText(requested) })];
  if (!option) return [say(w, 'no_skill', { thing: thingText(requested) })];
  const building = k.talk.village.building ?? null;
  if (building && building !== option.kind) return [say(w, 'busy', { thing })];
  const state = willing(k, 'BUILD', null, true);
  if (state === 'yes' || state === 'later') return [say(w, 'yes', { thing }, { errand: { act: 'BUILD', target: option.kind, later: state === 'later', ask: u.matter } })];
  if (state === 'busy') return [say(w, 'busy', { thing })];
  if (state === 'no_skill') return [say(w, 'no_skill', { thing })];
  return [say(w, 'no', { thing })];
};
const TARGETS: ReadonlyArray<readonly [RegExp, string]> = [[/\bsea|ocean|beach\b/, 'sea'], [/\briver|stream\b/, 'river'], [/\blake\b/, 'lake'], [/\bspring|well\b/, 'spring'], [/\bhut|house\b/, 'hut'], [/\bberr(?:y|ies)\b/, 'berry_bush'], [/\bfruit\b/, 'fruit_tree'], [/\broots?\b/, 'roots']];

const ask: Answerer = (u, k) => {
  const act = k.data.matters.get(u.matter)?.act ?? null;
  const p = other(u, k);
  const slots: Record<string, string> = { ...(p ? { other: p.name } : {}), ...(act ? { do: doText(act.kind, p?.name ?? null), deed: deedText(act.kind, p?.name ?? null) } : {}) };
  if (u.facet === 'why') {
    const before = k.talk.state?.state ?? 'no';
    // A line that all requests share does not keep what was missing, but it is still missing.
    const lack = lackText(before) ?? (before === 'lack' || before === 'instead' ? lackText(k.talk.lacks.find((l) => l.act === act?.kind)?.lack) : null);
    return [say(u, before, slots, { who: u.who }), ...(lack ? [say(u, 'lack', { ...slots, lack })] : []), say(u, 'no', slots), say(u, 'any', slots)];
  }
  if (u.facet === 'is') return [say(u, 'any', slots)];
  if (!act) return [say({ ...u, facet: 'what' }, belief(k), slots), say({ ...u, facet: 'what' }, 'any', slots), say({ ...u, facet: 'what' }, 'wrong', slots)];
  const w = { ...u, facet: 'what' as const };
  const text = wordsOf(u.text).words.join(' ');
  const tomorrow = /\b(?:tomorrow|in the morning|later)\b/.test(text);
  const place = k.talk.world.places.find((x) => u.text.toLowerCase().includes(x.name.toLowerCase().replace(/^the /, '')))?.name ?? null;
  const target = act.aim === 'person' || (p && !place) ? p?.name ?? null : place ?? TARGETS.find(([re]) => re.test(text))?.[1] ?? null;
  const state = willing(k, act.kind, act.skill, act.aim === 'person' && p !== null);
  const lack = lackText(state);
  // No holy place far and wide: one can pray anywhere.
  if (act.kind === 'WORSHIP' && lack) return [say(w, 'instead', slots, { errand: { act: 'PRAY', target: null, later: false, ask: 'ask.pray' } }), say(w, state, slots), say(w, 'lack', { ...slots, lack })];
  if (lack) return [say(w, state, slots), say(w, 'lack', { ...slots, lack })];
  const goes = state === 'yes' || state === 'later';
  const later = state === 'later' || tomorrow;
  return [say(w, goes ? (later ? 'later' : 'yes') : state, slots, { who: p ? [p.id] : [], errand: goes ? { act: act.kind, target, later, ask: u.matter } : null }), ...(goes ? [] : [say(w, 'no', slots)])];
};

export const ASK: Record<string, Answerer> = {
  ask,
  'ask.temple': workAnswer,
  'ask.boat': workAnswer,
  'ask.fight': (u, k) => [say(u, 'wrong', { other: other(u, k)?.name ?? '' }), say(u)],
  'ask.leave': (u, k) => [say({ ...u, facet: u.facet === 'why' ? 'why' : 'what' }, u.facet === 'why' ? 'any' : is(k, 'curiosity') && always(k, 'leave') < 0.5 ? 'maybe' : 'no')],
  'ask.marry': (u, k) => {
    const p = other(u, k);
    if (u.facet !== 'what') return [say(u)];
    if (living(k, 'partner').length && living(k, 'partner')[0]!.id !== p?.id) return [say(u, 'taken')];
    if (!p) return [say(u, 'nobody')];
    return [say(u, ['child', 'parent', 'sibling'].includes(p.tie) ? 'kin' : p.tie === 'partner' ? 'taken' : 'shy', { other: p.name }, { who: [p.id] })];
  },
  'ask.child': (u, k) => (u.facet === 'what' ? [say(u, k.me.stage === 'child' || k.me.stage === 'adolescent' ? 'young' : living(k, 'partner').length ? 'partner' : 'none')] : [say(u)]),
  'ask.stop': (u, k) => [say({ ...u, facet: 'what' }, thisDay(k, 'stop') < 0.35 || belief(k) === 'doubting' ? 'why' : 'any'), say({ ...u, facet: 'what' })],
  'ask.believe': (u, k) => [say({ ...u, facet: 'what' }, belief(k))],
  'ask.promise': (u, k) => [say({ ...u, facet: 'what' }, belief(k) === 'doubting' || thisDay(k, 'promise') < 0.25 ? 'no' : 'yes')],
  'ask.makeup': (u, k) => {
    if (u.facet !== 'what') return ask(u, k);
    // "You should forgive them": whoever it is. With nobody to forgive nobody sets out.
    const p = other(u, k) ?? atOdds(k);
    if (!p) return [say({ ...u, matter: 'village.cold', facet: 'who' }, 'none')];
    const them = { ...u, who: [p.id] };
    return p.open !== true && p.liking > -10 ? [say(them, 'none', { other: p.name }, { who: [p.id] }), ...ask(them, k)] : ask(them, k);
  },
};

// ---- questions of their own -----------------------------------------------------------------------------------------

/** The voice has answered what they asked. */
export const TURN: Record<string, Answerer> = {
  turn: (u) => {
    const said = u.said ?? '';
    const name = u.matter === 'turn.name' ? (nameIn(u.text) ?? (/^[\p{L}'-]{2,18}[.!]?$/u.test(u.text.trim()) && u.word === 'other' ? u.text.trim().replace(/[.!]$/, '') : null)) : null;
    if (name) return [say({ ...u, matter: 'you.name', facet: 'what' }, 'any', { said: name.charAt(0).toUpperCase() + name.slice(1) }, { keep: { name: name.charAt(0).toUpperCase() + name.slice(1) } })];
    return [say(u, u.word ?? 'other', { said }, said && u.word === 'other' ? { keep: { you: said } } : {}), say(u, 'other', { said })];
  },
};
