import type { Rng } from '@qh/contracts';
import type { EcoFragment, EcoPartRecord } from './types.js';
import { intentOf } from './features.js';
import { canSpeakOf, needsOf } from './known.js';
import type { CreatorIntent } from './nlu/intent.js';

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
  /** ext: r6 C-REFUGE §7: they know that a great water is coming */
  water?: string;
}

/** C-ECO-R3 §6b: slot values in speech are lowercase common words (FARMING → farming). */
function lowerSlotValue(value: string): string {
  return value.replace(/\b[A-Z]{2,}[A-Z0-9_]*\b/g, (w) => w.toLowerCase());
}

/** C-MURMUR: whispers are at most 30 words. */
export const MAX_WHISPER_WORDS = 30;

/** Fills {name}, {achievement}, {prayer}; null when a needed fact is missing or the whisper would be too long. */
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
  // C-ECO-R4 §1: a whisper that is too long with its facts filled in is not chosen; it is never cut.
  return out.trim().split(/\s+/).length <= MAX_WHISPER_WORDS ? out.trim() : null;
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
  recentWhispers: readonly string[] = [],
  known?: ReadonlySet<string>,
): { text: string; parts: EcoPartRecord[] } | null {
  const situation = target.situation ?? 'calm';
  const all = fragments.filter(
    (f) => f.kind === 'MURMUR_PLAN' && f.part === 'whisper' && f.when.tactic === tactic && (f.when.water ?? target.water) === target.water && (!known || canSpeakOf(needsOf(f.text), known)),
  );
  // C-MURMUR-R4 §3: not one of the recent whispers, while another fits.
  const unsaid = (list: readonly EcoFragment[]) =>
    list.filter((f) => {
      const text = fillWhisperSlots(f.text, target);
      return text !== null && !recentWhispers.includes(text);
    });
  const here = all.filter((f) => f.when.situation === situation);
  const ofTheWater = target.water ? all.filter((f) => f.when.water === target.water) : [];
  let pool = [unsaid(ofTheWater), unsaid(here), unsaid(all), here, all].find((p) => p.length > 0) ?? [];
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

/** C-MURMUR-R4 §2: the mood each kind of message pulls the Murmur toward. */
export const MOOD_PULL: Record<CreatorIntent, (typeof MURMUR_STATES)[number]> = {
  rebuke_threat: 'defiant', command: 'defiant', commandment: 'defiant',
  praise_blessing: 'amused', small_talk: 'amused', greeting: 'amused', unclear: 'amused',
  origin_question: 'curious', life_question: 'curious', test_of_faith: 'curious', revelation: 'curious', prophecy: 'curious',
  comfort: 'weary', apology: 'weary',
  identity_claim: 'cold', other_gods: 'cold', ask_prayer_or_tell_others: 'cold',
};
/** C-MURMUR-R4 §1: how many of its own last replies the Murmur avoids. */
export const MURMUR_REMEMBERS = 10;

/**
 * C-MURMUR-R4: the Murmur's answer. Its mood moves with what is said to it (p 0.6), and it does not repeat its last 10
 * replies: first the Herald lines (once, when the Creator has just made a Herald), then lines for this mood and kind of
 * message, then lines that fit any message in this mood; when all were said, the one said longest ago.
 */
export function murmurChatReply(
  fragments: readonly EcoFragment[],
  opts: { mood: string; creatorMessage: string; rng: Rng; heraldKnown?: boolean; recentReplies?: readonly string[] },
): { reply: string; mood: string } | null {
  const intent = intentOf(opts.creatorMessage) as CreatorIntent;
  const before = (MURMUR_STATES as readonly string[]).includes(opts.mood) ? opts.mood : 'cold';
  const mood = opts.rng.next() < 0.6 ? MOOD_PULL[intent] : before;
  const lines = fragments.filter((f) => f.kind === 'MURMUR_CHAT' && f.part === 'line' && f.when.mood === mood);
  const herald = opts.heraldKnown ? lines.filter((f) => f.when.heraldKnown === true) : [];
  const exact = lines.filter((f) => f.when.intent === intent);
  const any = lines.filter((f) => f.when.intent === undefined && f.when.heraldKnown === undefined);
  const said = (opts.recentReplies ?? []).slice(-MURMUR_REMEMBERS);
  for (const pool of [herald, exact, any]) {
    const fresh = pool.filter((f) => !said.includes(f.text));
    if (fresh.length > 0) return { reply: opts.rng.pick(fresh).text, mood };
  }
  const oldest = [...exact, ...any].sort((x, y) => said.lastIndexOf(x.text) - said.lastIndexOf(y.text))[0];
  return oldest ? { reply: oldest.text, mood } : null;
}
