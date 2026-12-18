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

const FUNCTION_WORDS = new Set([
  'The', 'A', 'An', 'It', 'There', 'This', 'That', 'We', 'You', 'They', 'He', 'She',
  'My', 'Our', 'Your', 'Their', 'His', 'Her', 'Its',
]);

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
 * Round-2 voice rules (C-ECO-R2 §3, accepted by check-lines.mjs undoVoice):
 * - tic: p 0.08 with >= 4 words, prefixed "<Tic>, "; lower the old first word
 *   only when it is a function word;
 * - anxious: p 0.25, final "." becomes "…", or add "…" when no final mark;
 * - sociable: p 0.2, final "." becomes "!";
 * - terse: the first clause (>= 3 words) is kept and ended with ".".
 */
export function applyVoice(text: string, voice: Voice, rng: Rng): string {
  let out = text.trim();
  if (voice.terse && out.length > 48 && out.includes(', ')) {
    const first = out.slice(0, out.indexOf(', ')).trim().replace(/[.!?…]+$/, '');
    if (first.split(/\s+/).length >= 3) out = `${first}.`;
  }
  const words = out.split(/\s+/);
  if (words.length >= 4 && rng.next() < 0.08) {
    const first = words[0] ?? '';
    const lead = FUNCTION_WORDS.has(first) ? first.toLowerCase() : first;
    const tic = voice.tic;
    const cap = `${tic.charAt(0).toUpperCase()}${tic.slice(1)}`;
    out = [`${cap},`, lead, ...words.slice(1)].join(' ');
  }
  if (voice.anxious && rng.next() < 0.25) {
    if (out.endsWith('.')) out = `${out.slice(0, -1)}…`;
    else if (!/[.!?…]$/.test(out)) out = `${out}…`;
  }
  if (voice.sociable && rng.next() < 0.2 && out.endsWith('.')) {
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
