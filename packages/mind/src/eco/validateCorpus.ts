import { DISCOVERIES } from '@qh/contracts';
import type { EcoFragment } from './types.js';
import { slotsIn } from './grammar.js';
import {
  COVERAGE_RELATIONSHIPS, COVERAGE_TOPICS, FAITH_BANDS, MOOD_BANDS, NEED_STATES, PROFILE_GROUPS, TECH_ERAS,
  MURMUR_CHAT_INTENTS, MURMUR_MOODS, MURMUR_TACTICS, WHISPER_SITUATIONS, REPLY_SITUATIONS, REACT_MOMENTS, NEW_REACT_MOMENTS, NEW_REASONS, TALK_WITH_ONE, WATER_MESSAGES, WATER_TACTICS, WATER_TIMES,
  TOTAL_FRAGMENTS_MIN,
} from './corpus.js';
import { PROFILES, profileGroup } from './profiles.js';
import { matches } from './select.js';
import { CHRONICLE_WHATS, NEW_CHRONICLE_WHATS } from './chronicle.js';

export const SLOT_CATALOG = new Set([
  'name', 'other', 'partner', 'child', 'place', 'landmark', 'deity', 'voice_name', 'creator_noun',
  'need', 'weather', 'season', 'event', 'discovery', 'story_excerpt',
  // P6.5 Murmur whisper slots (the target's real achievement and unanswered prayer)
  'achievement', 'prayer',
  // P9.3 REPLY echo: entities named in the Creator's message
  'entities',
  // C-ASK: the true words in the answer to a plain question
  'age', 'doing', 'here', 'home', 'children', 'parent', 'parent_word', 'parents', 'siblings', 'friends', 'rivals', 'count', 'knows',
  // P7.8 chronicle frames and biography clauses
  'year', 'people', 'role', 'lineage', 'faith', 'version',
  // r5 chronicle: one thing, or several told together
  'craft', 'crafts', 'thing', 'things', 'names', 'words', 'from', 'to',
]);

export const MODERN_BLOCKLIST = [
  'money', 'city', 'cities', 'book', 'books', 'machine', 'machines', 'science', 'phone', 'computer',
  'engine', 'school', 'letter', 'letters', 'nation', 'army', 'sword', 'iron', 'steel',
  'coin', 'coins', 'wheel', 'clock', 'church', 'priesthood', 'hospital', 'doctor', 'police',
  'president', 'government', 'democracy', 'god damn', 'christ', 'jesus', 'bible', 'quran', 'torah',
];

const STANCE_BANDS = ['warm', 'neutral', 'cold'] as const;

export interface ValidateOptions {
  /** which phase's coverage table to enforce (P3 owns PLAN, REACT, SCENE, REFLECT) */
  phase?: 'P3' | 'full';
}

export interface ValidationResult {
  /** Full validation also requires no pending parts and no shortfall. */
  ok: boolean;
  problems: string[];
  counts: Record<string, number>;
}

/**
 * The corpus validator (C-ECO). It fails on an unknown slot, a blocklisted
 * modern word, a >20-word line, a duplicate id, a grammar rule that does not
 * exist, or a coverage cell below its minimum.
 */
export function validateCorpus(
  fragments: readonly EcoFragment[],
  grammar: Record<string, string[]>,
  opts: ValidateOptions = {},
): ValidationResult {
  const problems: string[] = [];
  const counts: Record<string, number> = { fragments: fragments.length };

  const ids = new Set<string>();
  for (const f of fragments) {
    if (ids.has(f.id)) problems.push(`duplicate id: ${f.id}`);
    ids.add(f.id);
    const most = f.kind === 'CHRONICLE' ? 26 : 20;
    if (f.text.trim().split(/\s+/).length > most) problems.push(`more than ${most} words: ${f.id}`);
    for (const slot of slotsIn(f.text)) {
      if (slot === 'native') continue;
      if (!SLOT_CATALOG.has(slot)) problems.push(`unknown slot {${slot}} in ${f.id}`);
    }
    const lower = f.text.toLowerCase();
    for (const word of MODERN_BLOCKLIST) {
      if (new RegExp(`\\b${word}\\b`).test(lower)) problems.push(`blocklisted word "${word}" in ${f.id}`);
    }
    for (const rule of f.text.matchAll(/#([a-z0-9_]+)#/g)) {
      if (!grammar[rule[1]!]) problems.push(`unknown grammar rule #${rule[1]}# in ${f.id}`);
    }
    if (!f.kind || !f.part) problems.push(`missing kind/part in ${f.id}`);
  }

  const scene = fragments.filter((f) => f.kind === 'CONVERSE_SCENE');

  // Scene cells: check every expected cell exists at all (and its count).
  for (const rel of COVERAGE_RELATIONSHIPS) {
    for (const mood of MOOD_BANDS) {
      const have = scene.filter((f) => f.part === 'opener' && f.when.relationship === rel && f.when.mood === mood).length;
      if (have < 3) problems.push(`coverage scene opener ${rel}/${mood}: ${have} < 3`);
    }
  }
  for (const topic of [...COVERAGE_TOPICS, ...TALK_WITH_ONE]) {
    for (const band of STANCE_BANDS) {
      const have = scene.filter((f) => f.part === 'beat' && f.when.topic === topic && f.when.stanceBand === band).length;
      if (have < 6) problems.push(`coverage scene beat ${topic}/${band}: ${have} < 6`);
    }
  }
  for (const profile of PROFILES) {
    for (const band of STANCE_BANDS) {
      const have = scene.filter((f) => f.part === 'response' && f.when.profile === profile && f.when.stanceBand === band).length;
      if (have < 3) problems.push(`coverage scene response ${profile}/${band}: ${have} < 3`);
    }
  }
  if (scene.filter((f) => f.part === 'closer').length < 20) problems.push('coverage scene closers < 20');

  // r5: many lines are for everybody, so what counts is how many a person has to choose from.
  counts.reactMoments = REACT_MOMENTS.length;
  counts.pending = 0;
  for (const moment of [...REACT_MOMENTS, ...NEW_REACT_MOMENTS]) {
    const [eventClass, side] = moment.split(' ');
    // r6: not one line yet. `eco-lines.mjs finish` and the release need this to be 0.
    if ((NEW_REACT_MOMENTS as readonly string[]).includes(moment) && !fragments.some((f) => f.kind === 'REACT' && f.when.eventClass === eventClass && f.when.side === side)) {
      counts.pending++;
      continue;
    }
    for (const part of ['memory', 'line', 'thought'] as const) {
      const lines = fragments.filter((f) => f.kind === 'REACT' && f.part === part && f.when.eventClass === eventClass && f.when.side === side);
      for (const group of PROFILE_GROUPS) {
        const have = lines.filter((f) => (f.when.profileGroup ?? group) === group).length;
        if (have < 2) problems.push(`coverage REACT ${part} ${moment}/${group}: ${have} < 2`);
      }
    }
  }

  // r6 C-ECO-R6: a part that is still being written has no line at all; it is open, not wrong.
  const partOfR6 = (name: string, least: number, belongs: (f: EcoFragment) => boolean): void => {
    const have = fragments.filter(belongs).length;
    if (have === 0) counts.pending!++;
    else if (have < least) problems.push(`coverage r6 ${name}: ${have} < ${least}`);
  };
  for (const reason of NEW_REASONS) {
    const [decision, choice] = reason.split(' ');
    partOfR6(`reason ${reason}`, 4, (f) => f.kind === 'DECIDE' && f.part === 'reason' && f.when.decision === decision && f.when.choice === choice);
  }
  for (const water of WATER_TIMES) {
    partOfR6(`thought ${water}`, 10, (f) => f.kind === 'PLAN' && f.part === 'thought' && f.when.water === water);
    for (const band of STANCE_BANDS) partOfR6(`talk ${water}/${band}`, 6, (f) => f.kind === 'CONVERSE_SCENE' && f.part === 'beat' && f.when.topic === 'great_water' && f.when.water === water && f.when.stanceBand === band);
  }
  for (const about of WATER_MESSAGES) partOfR6(`reply ${about}`, 8, (f) => f.kind === 'REPLY' && f.part === 'core' && f.when.about === about);
  for (const tactic of WATER_TACTICS) partOfR6(`whisper ${tactic}`, 5, (f) => f.kind === 'MURMUR_PLAN' && f.part === 'whisper' && f.when.tactic === tactic && f.when.water === 'before');
  for (const what of NEW_CHRONICLE_WHATS) partOfR6(`chronicle ${what}`, 2, (f) => f.kind === 'CHRONICLE' && f.part === 'sentence' && f.when.event === what && !f.when.many && !f.when.again);

  const thoughts = fragments.filter((f) => f.kind === 'PLAN' && f.part === 'thought');
  for (const profile of PROFILES) {
    for (const [need, least] of [...NEED_STATES.map((n) => [n, 6] as const), ['content', 30] as const]) {
      const have = thoughts.filter((f) => matches(f.when, { profile, profileGroup: profileGroup(profile), need })).length;
      if (have < least) problems.push(`coverage PLAN thought ${profile}/${need}: ${have} < ${least}`);
    }
  }
  const prayers = fragments.filter((f) => f.kind === 'PLAN' && f.part === 'prayer');
  for (const faith of FAITH_BANDS) {
    for (const need of NEED_STATES) {
      const have = prayers.filter((f) => f.when.faithBand === faith && f.when.need === need).length;
      if (have < 3) problems.push(`coverage PLAN prayer ${faith}/${need}: ${have} < 3`);
    }
  }

  const insights = fragments.filter((f) => f.kind === 'REFLECT' && f.part === 'insight');
  for (const era of TECH_ERAS) {
    const have = insights.filter((f) => matches(f.when, { era })).length;
    if (have < 30) problems.push(`coverage REFLECT insight ${era}: ${have} < 30`);
  }
  for (const part of ['conception', 'doubt'] as const) {
    for (const faithBand of FAITH_BANDS) {
      const have = fragments.filter((f) => f.kind === 'REFLECT' && f.part === part && matches(f.when, { faithBand })).length;
      if (have < 5) problems.push(`coverage REFLECT ${part} ${faithBand}: ${have} < 5`);
    }
  }

  if (opts.phase === 'full') {
    // C-ECO-R3 §3 REPLY minimums: openers keyed by profile only (12 profiles x
    // >= 6), a situation part (8 situations x >= 4), cores 17 intents x 4
    // contact states >= 4, follow-ups 12 profiles x 5 faith bands >= 2.
    const reply = fragments.filter((f) => f.kind === 'REPLY');
    for (const removed of ['ground', 'thought', 'memory', 'insight']) {
      if (reply.some((f) => f.part === removed)) problems.push(`REPLY part "${removed}" is no longer used (C-ECO-R3 §3)`);
    }
    const openers = reply.filter((f) => f.part === 'opener');
    const cores = reply.filter((f) => f.part === 'core');
    const follows = reply.filter((f) => f.part === 'followup');
    const situations = reply.filter((f) => f.part === 'situation');
    const openByProfile = new Map<string, number>();
    for (const f of openers) {
      const k = String(f.when.profile ?? '');
      openByProfile.set(k, (openByProfile.get(k) ?? 0) + 1);
    }
    if (openByProfile.size < PROFILES.length) problems.push(`coverage REPLY openers: ${openByProfile.size} of ${PROFILES.length} profiles`);
    for (const profile of PROFILES) {
      const n = openByProfile.get(profile) ?? 0;
      if (n < 6) problems.push(`coverage REPLY opener ${profile}: ${n} < 6`);
    }
    for (const situation of REPLY_SITUATIONS) {
      const n = situations.filter((f) => f.when.situation === situation).length;
      if (n < 4) problems.push(`coverage REPLY situation ${situation}: ${n} < 4`);
    }
    counts.replySituations = situations.length;
    const coreCells = new Map<string, number>();
    for (const f of cores) {
      const k = `${f.when.intent}/${f.when.contact}`;
      coreCells.set(k, (coreCells.get(k) ?? 0) + 1);
    }
    if (coreCells.size < 17 * 4) problems.push(`coverage REPLY cores: ${coreCells.size} of ${17 * 4} cells`);
    for (const [k, n] of coreCells) if (n < 4) problems.push(`coverage REPLY core ${k}: ${n} < 4`);
    const followCells = new Map<string, number>();
    for (const f of follows) {
      const k = `${f.when.profile}/${f.when.faithBand}`;
      followCells.set(k, (followCells.get(k) ?? 0) + 1);
    }
    if (followCells.size < 12 * 5) problems.push(`coverage REPLY follow-ups: ${followCells.size} of ${12 * 5} cells`);
    for (const [k, n] of followCells) if (n < 2) problems.push(`coverage REPLY follow-up ${k}: ${n} < 2`);
    counts.reply = reply.length;

    // P6.5 C-ECO Murmur minimums: whispers 8 tactics × 4 situations ≥ 4;
    // chat 5 moods × 8 Creator intents ≥ 2.
    const whispers = fragments.filter((f) => f.kind === 'MURMUR_PLAN' && f.part === 'whisper');
    for (const tactic of MURMUR_TACTICS) {
      for (const situation of WHISPER_SITUATIONS) {
        const have = whispers.filter((f) => f.when.tactic === tactic && f.when.situation === situation).length;
        if (have < 4) problems.push(`coverage MURMUR_PLAN whisper ${tactic}/${situation}: ${have} < 4`);
      }
    }
    const chats = fragments.filter((f) => f.kind === 'MURMUR_CHAT' && f.part === 'line');
    for (const mood of MURMUR_MOODS) {
      for (const intent of MURMUR_CHAT_INTENTS) {
        const have = chats.filter((f) => f.when.mood === mood && f.when.intent === intent).length;
        if (have < 2) problems.push(`coverage MURMUR_CHAT ${mood}/${intent}: ${have} < 2`);
      }
    }
    counts.whisper = whispers.length;
    counts.murmurChat = chats.length;

    // P7.8 C-ECO, r5: whole sentences for everything a chronicle can tell of, and the total corpus floor.
    const chronicle = fragments.filter((f) => f.kind === 'CHRONICLE');
    const frames = chronicle.filter((f) => f.part === 'sentence');
    for (const what of CHRONICLE_WHATS) {
      const have = frames.filter((f) => f.when.event === what && !f.when.many && !f.when.again).length;
      if (have < 2) problems.push(`coverage CHRONICLE ${what}: ${have} < 2`);
    }
    for (const craft of DISCOVERIES) {
      const have = frames.filter((f) => f.when.event === 'first' && f.when.craft === craft.toLowerCase()).length;
      if (have < 1) problems.push(`coverage CHRONICLE first ${craft}: ${have} < 1`);
    }
    counts.chronicleFrames = frames.length;
    counts.chronicle = chronicle.length;
    counts.biography = fragments.filter((f) => f.kind === 'BIOGRAPHY').length;
    // Open parts are reported in counts, separately from faulty lines. Keep
    // tracking the exact shortfall while writing, and report it as a coverage
    // fault once every part exists. Neither state passes full validation.
    counts.shortfall = Math.max(0, TOTAL_FRAGMENTS_MIN - fragments.length);
    if (counts.pending === 0 && counts.shortfall > 0) {
      problems.push(`coverage total fragments: ${fragments.length} < ${TOTAL_FRAGMENTS_MIN}`);
    }
  }

  const complete = opts.phase !== 'full' || (counts.pending === 0 && counts.shortfall === 0);
  return { ok: complete && problems.length === 0, problems, counts };
}
