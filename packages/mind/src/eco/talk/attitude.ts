import { CRUEL, TICKS_PER_DAY, type TalkState } from '@qh/contracts';
import { understandIntent, type CreatorIntent } from '../nlu/intent.js';
import { NAMESPACE } from './read.js';
import { hurting, is, type Knowing } from './think/core.js';

/**
 * C-ATTITUDE: how somebody stands to the voice after it has spoken to them, from −1 to 1. What it says counts a little, what it has
 * done counts more, and what they thought before counts most. The simulation keeps it as their stance, and their faith follows it.
 */

/** How a message feels that only the older reader understands (nlu/intent.ts). */
const BY_INTENT: Partial<Record<CreatorIntent, number>> = { apology: 0.4, comfort: 0.5, praise_blessing: 0.5, greeting: 0.2, small_talk: 0.1, rebuke_threat: -0.9, test_of_faith: -0.1 };
/** Somebody up there takes an interest in them: that alone is a little. */
const INTEREST = 0.05;
/** Words alone bring trust only so far; after that it takes deeds. */
const BY_WORDS = 0.35;
const BY_A_DEED = 0.15;
/** So far above what it has earned can kind words lift the voice. */
const FLATTERY = 0.25;
const clamp = (x: number): number => Math.max(-1, Math.min(1, x));
const matterOf = (about: string): string => about.split('/')[0]!;

/** What was said, by its harshest word, or by its kindest when there is no harsh one. */
export function toneIn(k: Knowing, matters: readonly string[]): number {
  const tones = matters.map((m) => k.data.matters.get(m)?.tone ?? 0);
  const worst = Math.min(0, ...tones);
  if (worst < 0) return worst;
  const best = Math.max(0, ...tones);
  if (best === 0) {
    // "Fear my wrath": the written ways to ask do not know it, the older reader does.
    const plain = matters.every((m) => ['lost', 'any', 'claim', 'you'].includes(NAMESPACE(m)));
    return (plain ? BY_INTENT[understandIntent(k.message)] : undefined) ?? INTEREST;
  }
  // "I love you" is worth less when they have heard it today already.
  const kindest = matters[tones.indexOf(best)]!;
  const again = k.talk.state?.asked.some((a) => matterOf(a.about) === kindest && k.talk.tick - a.tick < TICKS_PER_DAY) ?? false;
  return best * (again ? 0.4 : 1) * (is(k, 'pride') ? 0.7 : is(k, 'empathy') ? 1.2 : 1);
}

/** How many cruel words hurt after this message: one more, or half as many when the voice says that it is sorry. */
export function hurtAfter(k: Knowing, matters: readonly string[], tone: number): TalkState['hurt'] {
  const times = hurting(k);
  if (tone <= CRUEL) return { times: Math.min(5, times + 1), tick: k.talk.tick };
  const left = matters.some((m) => m === 'act.sorry' || m === 'act.joking') ? Math.floor(times / 2) : times;
  return left > 0 ? { times: left, tick: k.talk.state!.hurt!.tick } : null;
}

/** What the voice has earned with all that they know of it. */
export function earned(k: Knowing, hurt = hurting(k)): number {
  const { voice } = k.talk;
  const { faith } = k.view;
  const trust = k.facts?.belief?.trust ?? faith / 100;
  const deeds = voice.wonders.length + voice.promises.filter((p) => p.status === 'kept').length + voice.foretold.filter((f) => f.status === 'came').length;
  const broken = voice.promises.filter((p) => p.status === 'broken').length;
  // Trust grows a little with every message. Whoever has less of it was let down.
  const letDown = Math.max(0, Math.min(0.5, 0.05 * voice.times) - trust);
  return clamp(Math.min(trust, BY_WORDS + BY_A_DEED * Math.min(4, deeds)) - 0.6 * letDown - 0.25 * Math.min(2, broken) - 0.3 * Math.min(4, hurt) + (faith - 30) / 280);
}

export function stanceAfter(k: Knowing, tone: number, hurt: number): number {
  const before = k.view.stance;
  const worth = earned(k, hurt);
  const now = 0.65 * before + 0.35 * worth;
  const next = tone > 0 ? Math.max(now, Math.min(now + 0.3 * tone, worth + FLATTERY)) : now + 0.3 * tone;
  return Math.round(1000 * clamp(next)) / 1000;
}
