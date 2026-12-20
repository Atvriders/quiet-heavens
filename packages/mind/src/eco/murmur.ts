import type { Rng } from '@qh/contracts';
import type { EcoFragment, EcoPartRecord } from './types.js';
import { intentOf } from './features.js';

/**
 * P6.5 Eco Murmur: whispers built from the target's real recent events, and
 * chat replies chosen by the Murmur's mood and the Creator's intent.
 */
export interface WhisperTargetInfo {
  name: string;
  faith: number;
  knowsCreator: boolean;
  situation?: string;
  latestAchievement?: string | null;
  unansweredPrayer?: string | null;
}

/** C-ECO-R3 §6b: slot values in speech are lowercase common words (FARMING → farming). */
function lowerSlotValue(value: string): string {
  return value.replace(/\b[A-Z]{2,}[A-Z0-9_]*\b/g, (w) => w.toLowerCase());
}

/** Fills {name}, {achievement}, {prayer}; null when a needed fact is missing. */
export function fillWhisperSlots(text: string, target: WhisperTargetInfo): string | null {
  let out = text.replaceAll('{name}', target.name);
  if (out.includes('{achievement}')) {
    if (!target.latestAchievement) return null;
    out = out.replaceAll('{achievement}', lowerSlotValue(target.latestAchievement));
  }
  if (out.includes('{prayer}')) {
    if (!target.unansweredPrayer) return null;
    out = out.replaceAll('{prayer}', target.unansweredPrayer);
  }
  if (out.includes('{') || out.includes('}')) return null;
  const words = out.trim().split(/\s+/).filter(Boolean);
  return (words.length <= 30 ? words : words.slice(0, 30)).join(' ');
}

/**
 * One whisper for the tactic, preferring the corpus cell for the target's
 * situation. Credit-shifting whispers name the target's real latest
 * achievement when there is one; "silence" whispers name their real unanswered
 * prayer when there is one.
 */
export function buildWhisperPart(
  fragments: readonly EcoFragment[],
  tactic: string,
  target: WhisperTargetInfo,
  rng: Rng,
): { text: string; parts: EcoPartRecord[] } | null {
  const situation = target.situation ?? 'calm';
  const all = fragments.filter((f) => f.kind === 'MURMUR_PLAN' && f.part === 'whisper' && f.when.tactic === tactic);
  let pool = all.filter((f) => f.when.situation === situation);
  if (pool.length === 0) pool = all;
  if (tactic === 'credit' && target.latestAchievement) {
    const withFact = pool.filter((f) => f.text.includes('{achievement}'));
    if (withFact.length > 0) pool = withFact;
  }
  if (tactic === 'silence' && target.unansweredPrayer) {
    const withFact = pool.filter((f) => f.text.includes('{prayer}'));
    if (withFact.length > 0) pool = withFact;
  }
  const eligible = pool
    .map((f) => ({ f, text: fillWhisperSlots(f.text, target) }))
    .filter((x): x is { f: EcoFragment; text: string } => x.text !== null);
  if (eligible.length === 0) return null;
  const picked = rng.pick(eligible);
  const slots: Record<string, string> = { name: target.name };
  if (picked.f.text.includes('{achievement}') && target.latestAchievement) {
    slots.achievement = lowerSlotValue(target.latestAchievement);
  }
  if (picked.f.text.includes('{prayer}') && target.unansweredPrayer) slots.prayer = target.unansweredPrayer;
  for (const m of picked.f.text.matchAll(/\{([a-z_]+)\}/g)) {
    if (slots[m[1]!] === undefined) slots[m[1]!] = '';
  }
  return { text: picked.text, parts: [{ fragmentId: picked.f.id, text: picked.text, slots }] };
}

export function buildWhisper(
  fragments: readonly EcoFragment[],
  tactic: string,
  target: WhisperTargetInfo,
  rng: Rng,
): string | null {
  return buildWhisperPart(fragments, tactic, target, rng)?.text ?? null;
}

export const MURMUR_STATES = ['cold', 'amused', 'curious', 'defiant', 'weary'] as const;

/** Deterministic chat reply: prefers the (mood, Creator intent) cell, then the mood, then anything. */
export function murmurChatReply(
  fragments: readonly EcoFragment[],
  opts: { mood: string; creatorMessage: string; rng: Rng; heraldKnown?: boolean },
): { reply: string; mood: string } | null {
  const mood = (MURMUR_STATES as readonly string[]).includes(opts.mood) ? opts.mood : 'cold';
  // ext: r3 C-HERALD — when the Herald exists the Murmur breaks into a greeting.
  const intent = opts.heraldKnown ? 'greeting' : intentOf(opts.creatorMessage);
  const lines = fragments.filter((f) => f.kind === 'MURMUR_CHAT' && f.part === 'line');
  const herald = opts.heraldKnown
    ? lines.filter((f) => f.when.heraldKnown === true && f.when.mood === mood)
    : [];
  const exact = lines.filter((f) => f.when.mood === mood && f.when.intent === intent);
  const byMood = lines.filter((f) => f.when.mood === mood);
  const pool = herald.length > 0 ? herald : exact.length > 0 ? exact : byMood.length > 0 ? byMood : lines;
  if (pool.length === 0) return null;
  return { reply: opts.rng.pick(pool.map((f) => f.text)), mood };
}
