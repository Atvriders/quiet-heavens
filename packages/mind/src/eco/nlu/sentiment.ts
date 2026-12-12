import { words } from './normalize.js';

const POSITIVE = ['good', 'well', 'love', 'bless', 'thank', 'please', 'glad', 'kind', 'beautiful', 'wonder', 'gift', 'peace', 'proud', 'joy', 'true'];
const NEGATIVE = ['angry', 'hate', 'punish', 'fail', 'wrong', 'bad', 'fear', 'hurt', 'pain', 'sorry', 'grief', 'dead', 'kill', 'war', 'lie'];

/** C-ECO sentiment: lexicon-based, −1..1. */
export function sentimentOf(message: string): number {
  const w = words(message);
  if (w.length === 0) return 0;
  let score = 0;
  for (const word of w) {
    if (POSITIVE.includes(word)) score += 1;
    if (NEGATIVE.includes(word)) score -= 1;
  }
  return Math.max(-1, Math.min(1, score / Math.max(3, w.length / 4)));
}
