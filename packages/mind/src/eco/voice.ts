import { Rng } from '@qh/contracts';

export interface Voice {
  terse: boolean;
  sociable: boolean;
  anxious: boolean;
  /** a personal word or tic, used sparingly */
  tic: string;
  voiceName: string;
}

/** C-ECO-R4 §4: each reads well before a plain statement ("Mind you, the goats are out."). */
export const TICS = ['well', 'so', 'still', 'you see', 'look', 'listen', 'mind you'] as const;
/** A tic goes only before a statement that starts with one of these words: never before "Hm", a name, a question or an order. */
export const TIC_STARTS = new Set(
  ("i i'm i've i'll i'd we we're we've we'll you you're you've you'll he she they they're it it's this that that's these " +
    "those there there's the a an my our your his her their some someone somebody something nobody nothing no every everyone " +
    'everything most if when even').split(' '),
);

export interface VoiceOptions {
  /** false for reply openers, and for children and adolescents */
  allowTic?: boolean;
  /** C-ECO-R3 §6a: the sociable "!" only on openers, closers and joy/hope lines */
  allowExclaim?: boolean;
}

/** C-ECO-R4 §4: may this line begin with the speaker's tic? */
export function canTakeTic(text: string, tic: string): boolean {
  const words = text.split(/\s+/);
  if (words.length < 4 || !TIC_STARTS.has(words[0]!.toLowerCase().replace('\u2019', "'"))) return false;
  const end = text.match(/[.!?\u2026]/)?.[0];
  return end !== '!' && end !== '?' && !new RegExp(`\\b${tic}\\b`, 'i').test(text);
}

/** The voice profile is seeded from the person's id and traits (C-ECO step 5). */
export function voiceFor(personId: number, profile: string, voiceName: string): Voice {
  const h = (personId * 2654435761) >>> 0;
  return {
    terse: ['quiet', 'brave', 'diligent'].includes(profile) || h % 5 === 0,
    sociable: profile === 'sociable',
    anxious: profile === 'anxious' || profile === 'gentle_anxious',
    tic: TICS[h % TICS.length]!,
    voiceName,
  };
}

/**
 * C-ECO-R4 §1 and §4. A voice never shortens a line: terse people choose shorter lines instead (see speechWeight).
 * - tic: p 0.08, "<Tic>, " before a plain statement; its old first word is lowercased unless it is "I";
 * - anxious: p 0.25, a final "." becomes "…", or "…" is added when there is no final mark;
 * - sociable: p 0.2, a final "." becomes "!" where allowed.
 */
export function applyVoice(text: string, voice: Voice, rng: Rng, opts: VoiceOptions = {}): string {
  let out = text.trim();
  if (opts.allowTic !== false && canTakeTic(out, voice.tic) && rng.next() < 0.08) {
    const rest = /^I\b/.test(out) ? out : `${out.charAt(0).toLowerCase()}${out.slice(1)}`;
    out = `${voice.tic.charAt(0).toUpperCase()}${voice.tic.slice(1)}, ${rest}`;
  }
  if (voice.anxious && rng.next() < 0.25) {
    if (out.endsWith('.')) out = `${out.slice(0, -1)}\u2026`;
    else if (!/[.!?\u2026]$/.test(out)) out = `${out}\u2026`;
  }
  if (voice.sociable && rng.next() < 0.2 && opts.allowExclaim === true && out.endsWith('.')) {
    out = `${out.slice(0, -1)}!`;
  }
  return out;
}

/** C-ECO-R4 §2: the longest line someone of this age says, in words. Lines are chosen to fit; none is ever cut. */
export function stageLimit(stage: string): number {
  if (stage === 'infant') return 4;
  if (stage === 'child') return 7;
  if (stage === 'adolescent') return 12;
  return Infinity;
}

/** C-ECO-R4 §3: how well a feeling suits a temperament (1 when not listed). */
const TEMPER: Record<string, Record<string, number>> = {
  brave: { fear: 0.2, shame: 0.5 },
  proud_brave: { fear: 0.1, shame: 0.3, anger: 1.5 },
  proud: { fear: 0.3, shame: 0.2, anger: 1.5 },
  curious_proud: { fear: 0.5, shame: 0.3, doubt: 1.3 },
  curious: { awe: 1.5, doubt: 1.2 },
  gentle: { anger: 0.2, love: 1.5, gratitude: 1.5 },
  gentle_anxious: { anger: 0.1, fear: 2, shame: 1.5 },
  anxious: { anger: 0.4, fear: 2, doubt: 1.3 },
  sociable: { joy: 1.6, loneliness: 1.3 },
};

/** C-ECO-R4 §3: terse people prefer lines of up to 8 words (longer ones x0.3), and feelings follow temperament. */
export function speechWeight(words: number, emotions: readonly string[], voice: Voice, profile: string): number {
  const temper = emotions.reduce((w, e) => w * (TEMPER[profile]?.[e] ?? 1), 1);
  return temper * (voice.terse && words > 8 ? 0.3 : 1);
}
