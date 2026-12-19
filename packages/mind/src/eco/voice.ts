import { Rng } from '@qh/contracts';

export interface Voice {
  terse: boolean;
  sociable: boolean;
  anxious: boolean;
  /** a personal word or tic, used sparingly */
  tic: string;
  voiceName: string;
}

const TICS = ['well', 'so', 'still', 'you see', 'I think', 'truly', 'maybe'];

export interface VoiceOptions {
  /** names in scope for this line (slot values): preserved after a tic */
  names?: readonly string[];
  /** C-ECO-R3 §6a: the sociable "!" only on openers, closers and joy/hope lines */
  allowExclaim?: boolean;
}

/** "I" (and its contractions) and known names keep their capital after a tic. */
function isPreservedCapital(word: string, names: readonly string[]): boolean {
  const bare = word.replace(/^[^A-Za-z'’-]+|[^A-Za-z'’-]+$/g, '');
  if (!bare) return false;
  if (/^I(?:['’](?:m|ve|ll|d|s))?$/.test(bare)) return true;
  for (const name of names) {
    const first = name.trim().split(/\s+/)[0]?.replace(/^[^A-Za-z'’-]+|[^A-Za-z'’-]+$/g, '');
    // Exact case: a leading "the" in a slot value (the White Stone) is still
    // lowercased after a tic; a proper name (Dune, Ash) keeps its capital.
    if (first && first === bare) return true;
  }
  // internal capitals or hyphens (e.g. Sky-that-speaks) are names too
  if (/^[A-Z].*[A-Z]/.test(bare) || bare.includes('-')) return true;
  return false;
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
 * Voice rules (C-ECO-R2 §3 + C-ECO-R3 §6/§6a, accepted by check-lines.mjs undoVoice):
 * - tic: p 0.08 with >= 4 words, prefixed "<Tic>, "; lowercase the old first
 *   word unless it is "I" or a name (a slot-filled name);
 * - anxious: p 0.25, final "." becomes "…", or add "…" when no final mark;
 * - sociable: p 0.2, final "." becomes "!" only on openers, closers and
 *   fragments tagged joy or hope;
 * - terse: the first clause (>= 3 words) is kept and ended with ".".
 */
export function applyVoice(text: string, voice: Voice, rng: Rng, opts: VoiceOptions = {}): string {
  let out = text.trim();
  if (voice.terse && out.length > 48 && out.includes(', ')) {
    const first = out.slice(0, out.indexOf(', ')).trim().replace(/[.!?…]+$/, '');
    if (first.split(/\s+/).length >= 3) out = `${first}.`;
  }
  const words = out.split(/\s+/);
  if (words.length >= 4 && rng.next() < 0.08) {
    const first = words[0] ?? '';
    const lead = isPreservedCapital(first, opts.names ?? [])
      ? first
      : `${first.charAt(0).toLowerCase()}${first.slice(1)}`;
    const tic = voice.tic;
    const cap = `${tic.charAt(0).toUpperCase()}${tic.slice(1)}`;
    out = [`${cap},`, lead, ...words.slice(1)].join(' ');
  }
  if (voice.anxious && rng.next() < 0.25) {
    if (out.endsWith('.')) out = `${out.slice(0, -1)}…`;
    else if (!/[.!?…]$/.test(out)) out = `${out}…`;
  }
  if (voice.sociable && rng.next() < 0.2 && opts.allowExclaim === true && out.endsWith('.')) {
    out = `${out.slice(0, -1)}!`;
  }
  return out;
}

/** Children speak in shorter lines than adults (C-ECO voice test). */
export function stageLimit(stage: string): number {
  if (stage === 'infant') return 4;
  if (stage === 'child') return 7;
  if (stage === 'adolescent') return 12;
  return 20;
}

/** Clip to the stage word limit; a clipped line trails off with "…". */
export function clipWords(text: string, max: number): string {
  const trimmed = text.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length <= max) return trimmed;
  const clipped = parts.slice(0, max).join(' ').replace(/[.,;:!?…]+$/, '');
  return `${clipped}…`;
}
