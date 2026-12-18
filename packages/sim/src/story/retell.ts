/** C-STORY retelling budgets, the Eco deterministic truncation and the online cut. */

/** Words in a text (whitespace separated). */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export interface RetellRateInput {
  memoryDecay: boolean;
  tellerGeneration: number;
  listenerGeneration: number;
  tellerAge: number;
  listenerAge: number;
}

/**
 * C-STORY survival rate r:
 *  - 1.0 when Memory decay is off;
 *  - 0.70^g when the listener is g >= 1 generations younger: g = listener.generation -
 *    teller.generation, or g = 1 for a same-generation listener >= 15 years younger;
 *  - 0.90 for peers.
 */
export function retellRate(opts: RetellRateInput): number {
  if (!opts.memoryDecay) return 1;
  let g = opts.listenerGeneration - opts.tellerGeneration;
  if (g === 0 && opts.tellerAge - opts.listenerAge >= 15) g = 1;
  if (g >= 1) return Math.pow(0.7, g);
  return 0.9;
}

/** budget = max(5, ceil(words(tellerVersion) × r)). */
export function retellBudget(tellerVersion: string, r: number): number {
  return Math.max(5, Math.ceil(wordCount(tellerVersion) * r));
}

/**
 * C-STORY Eco retelling: deterministic truncation — repeatedly remove the word
 * at index floor(len · 0.618) until len = budget.
 */
export function deterministicTruncate(text: string, budget: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  while (words.length > budget) {
    words.splice(Math.floor(words.length * 0.618), 1);
  }
  return words.join(' ');
}

/** Online RETELL output that runs longer than the budget is cut at the budget. */
export function cutToBudget(text: string, budget: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length <= budget ? words.join(' ') : words.slice(0, budget).join(' ');
}
