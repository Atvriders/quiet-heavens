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

/** Post-processes one line: terse clauses, hesitation, exclamation, a tic. */
export function applyVoice(text: string, voice: Voice, rng: Rng): string {
  let out = text.trim();
  if (voice.terse && out.length > 48 && out.includes(', ')) {
    const first = out.slice(0, out.indexOf(', ')).trim();
    // Never clip a vocative (a bare name) down to nothing.
    if (first.split(' ').length >= 3) out = first;
  }
  if (voice.anxious && rng.next() < 0.25 && !out.endsWith('…')) out = `${out} …`;
  if (voice.sociable && rng.next() < 0.2 && !/[!?.]$/.test(out)) out = `${out}!`;
  if (rng.next() < 0.08 && out.split(' ').length > 3) {
    const parts = out.split(' ');
    parts.splice(1, 0, voice.tic);
    out = parts.join(' ');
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

export function clipWords(text: string, max: number): string {
  const parts = text.split(/\s+/);
  return parts.length <= max ? text : `${parts.slice(0, max).join(' ')}`;
}
