import type { QueuedWhisper } from './state.js';

/**
 * P6.2 scheduling: a plan of up to 3 × whispersPerDay whispers is spread over
 * the three days by interleaving (index mod 3 buckets, then concatenated), so
 * each day's budget gets a mix of tactics and targets.
 */
export function spreadOverDays<T>(items: readonly T[], days = 3): T[] {
  if (days <= 1) return [...items];
  const buckets: T[][] = Array.from({ length: days }, () => []);
  items.forEach((item, i) => buckets[i % days]!.push(item));
  return buckets.flat();
}

export function scheduleWhispers(whispers: readonly QueuedWhisper[], days = 3): QueuedWhisper[] {
  return spreadOverDays(whispers, days);
}
