import { TICKS_PER_DAY, clipText, promisesNoFlood } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import type { MiracleKind } from './miracles.js';
import type { CreatorMessageInput } from './deliver.js';

/** ext: r5 C-CONVERSATION — one explicit promise the voice made to one person. */
export interface CreatorPromiseState {
  id: number;
  humanId: number;
  text: string;
  madeTick: number;
  status: 'open' | 'kept' | 'broken';
  /** the message that made it, so a foretold from the same words is not counted twice */
  messageId?: number;
}

/** How long an open promise may stand before silence turns it into a broken promise. */
export const PROMISE_PATIENCE_DAYS = 30;
const MAX_PROMISES_PER_PERSON = 12;

const PROMISE_SENTENCE = /\b(?:i promise\b|i vow\b|i swear\b|i give you my word\b|you have my word\b)/i;
const MIRACLE_WORDS: Partial<Record<MiracleKind, RegExp>> = {
  rain: /\b(?:rain|shower|water|wet|drink|sky)\b/i,
  calm: /\b(?:storm|calm|quiet|wind|peace)\b/i,
  heal: /\b(?:heal|healed|sick|ill|illness|pain|wound|well)\b/i,
  bless_harvest: /\b(?:harvest|crop|grain|food|field|fields|bread)\b/i,
  // ext: r6 C-WONDERS §6
  storm: /\b(?:storm|thunder)\b/i,
  dry_spell: /\b(?:dry|drought|sun)\b/i,
  dark_noon: /\b(?:sign|dark|darkness)\b/i,
  guiding_light: /\b(?:light|sign|show|guide|lead)\b/i,
  rainbow: /\b(?:rainbow|sign)\b/i,
  spring: /\b(?:water|spring|drink|well)\b/i,
  dry_way: /\b(?:way|cross|path)\b/i,
  high_water: /\b(?:flood|great water|sea)\b/i,
  low_water: /\b(?:flood|great water|land)\b/i,
  plenty: /\b(?:food|plenty|eat|hungry?)\b/i,
  wonder_tree: /\b(?:tree|fruit|food)\b/i,
  call_herd: /\b(?:herd|deer|goats?|meat|hunt|food)\b/i,
  turn_wolves: /\b(?:wolf|wolves|safe|protect)\b/i,
  bless_child: /\b(?:child|children|baby|son|daughter)\b/i,
  open_eyes: /\b(?:teach|show|learn|know)\b/i,
  dream: /\b(?:dream|sleep|night|show)\b/i,
  shield: /\b(?:safe|protect|keep|guard|harm)\b/i,
};

function promiseSentences(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.trim();
    if (s.length === 0 || s.endsWith('?')) continue;
    const explicit = PROMISE_SENTENCE.test(s);
    if (!explicit && !promisesNoFlood(s)) continue;
    const rest = s
      .replace(/^(?:i promise(?: you)?|i vow|i swear|i give you my word|you have my word)\b[:,]?\s*/i, '')
      .replace(/[.!?]+$/, '')
      .trim();
    out.push(clipText(rest.length > 0 ? rest : s, 160));
  }
  return out;
}

/** Called by deliverCreatorMessage once the recipients and origin story are known. */
export function recordCreatorPromises(
  state: WorldState,
  m: CreatorMessageInput,
  recipients: readonly Human[],
): void {
  const sentences = promiseSentences(m.text);
  if (sentences.length === 0) return;
  state.creatorPromises ??= [];
  for (const h of recipients) {
    for (const sentence of sentences) {
      const existing = state.creatorPromises.filter((p) => p.humanId === h.id);
      if (existing.some((p) => p.text === sentence && p.status === 'open')) continue;
      state.counters.creatorPromise = (state.counters.creatorPromise ?? 0) + 1;
      const id = state.counters.creatorPromise;
      state.creatorPromises.push({ id, humanId: h.id, text: sentence, madeTick: state.tick, status: 'open', messageId: m.messageId });
      emit(state, 'promise.made', { promiseId: id, humanId: h.id, text: sentence });
      const mine: CreatorPromiseState[] = state.creatorPromises.filter((p) => p.humanId === h.id);
      if (mine.length > MAX_PROMISES_PER_PERSON) {
        const drop: CreatorPromiseState = mine.find((p) => p.status !== 'open') ?? mine[0]!;
        state.creatorPromises = state.creatorPromises.filter((p) => p.id !== drop.id);
      }
    }
  }
}

/** The latest promise made to this person, or null. */
export function latestPromiseFor(state: WorldState, humanId: number): CreatorPromiseState | null {
  const list = (state.creatorPromises ?? []).filter((p) => p.humanId === humanId);
  return list.length > 0 ? list[list.length - 1]! : null;
}

/** A real miracle can fulfill a promise whose words name what the wonder did. */
export function resolvePromisesForMiracle(
  state: WorldState,
  kind: MiracleKind,
  targetId: number | null,
): number {
  if (!state.creatorPromises?.length) return 0;
  const target = targetId !== null ? state.humans.find((h) => h.id === targetId) : undefined;
  const affected = new Set<number>();
  for (const h of state.humans) {
    if (!h.alive) continue;
    if (targetId === null) affected.add(h.id);
    else if (kind === 'bless_harvest' && target && h.peopleId === target.peopleId) affected.add(h.id);
    else if (target && Math.max(Math.abs(h.x - target.x), Math.abs(h.y - target.y)) <= 10) affected.add(h.id);
  }
  const words = MIRACLE_WORDS[kind];
  if (!words) return 0;
  let kept = 0;
  for (const p of state.creatorPromises) {
    if (p.status !== 'open' || !affected.has(p.humanId) || !words.test(p.text) || promisesNoFlood(p.text)) continue;
    p.status = 'kept';
    emit(state, 'promise.kept', { promiseId: p.id, humanId: p.humanId, text: p.text });
    emitMemoryWrite(state, p.humanId, {
      kind: 'revelation',
      text: `The voice promised "${clipText(p.text, 120)}" and it was done.`,
      importance: 8,
      core: false,
      tags: ['promise', 'kept', kind],
    });
    kept += 1;
  }
  return kept;
}

/** Daily: a promise left unkept past its patience is remembered as broken. */
export function updateCreatorPromisesDaily(state: WorldState): void {
  if (!state.creatorPromises?.length) return;
  const limit = PROMISE_PATIENCE_DAYS * TICKS_PER_DAY;
  for (const p of state.creatorPromises) {
    if (p.status !== 'open' || state.tick - p.madeTick < limit) continue;
    if (promisesNoFlood(p.text)) continue;
    // Use the same evidence as fulfilment. Time alone cannot disprove companionship.
    if (!Object.values(MIRACLE_WORDS).some((words) => words.test(p.text))) continue;
    const h = state.humans.find((x) => x.id === p.humanId && x.alive);
    if (!h) {
      p.status = 'broken';
      continue;
    }
    p.status = 'broken';
    emit(state, 'promise.broken', { promiseId: p.id, humanId: p.humanId, text: p.text });
    const alreadyPaid = (h.foretold ?? []).some((f) => f.status === 'not'
      && (p.messageId === undefined ? f.tick === p.madeTick : f.messageId === p.messageId));
    if (!alreadyPaid) {
      h.belief.doubts.push('A promise was not kept.');
      if (h.belief.doubts.length > 8) h.belief.doubts.splice(0, h.belief.doubts.length - 8);
    }
    emitMemoryWrite(state, p.humanId, {
      kind: 'revelation',
      text: `The voice promised "${clipText(p.text, 120)}" and the promise was not kept.`,
      importance: 8,
      core: false,
      tags: ['promise', 'broken'],
    });
  }
}

/** ext: r6 C-REFUGE §8: the next great water breaks every no-flood promise; trust once per person. */
export function breakNoFloodPromises(state: WorldState): number {
  if (!state.creatorPromises?.length) return 0;
  const once = new Set<number>();
  let broken = 0;
  for (const p of state.creatorPromises) {
    if (p.status !== 'open' || !promisesNoFlood(p.text)) continue;
    p.status = 'broken';
    emit(state, 'promise.broken', { promiseId: p.id, humanId: p.humanId, text: p.text });
    broken += 1;
    if (once.has(p.humanId)) continue;
    once.add(p.humanId);
    const h = state.humans.find((x) => x.id === p.humanId && x.alive);
    if (!h) continue;
    h.belief.trustInVoice = Math.max(0, Math.min(1, h.belief.trustInVoice - 0.3));
    h.belief.doubts.push('A promise was not kept.');
    if (h.belief.doubts.length > 8) h.belief.doubts.splice(0, h.belief.doubts.length - 8);
    emitMemoryWrite(state, p.humanId, {
      kind: 'revelation',
      text: `The voice promised "${clipText(p.text, 120)}" and the great water came.`,
      importance: 8,
      core: false,
      tags: ['promise', 'broken', 'great_water'],
    });
  }
  return broken;
}
