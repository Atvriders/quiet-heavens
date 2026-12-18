import { describe, expect, it } from 'vitest';
import { registeredHabitIds } from './habits.js';

/** The 22 C-HABITS ids in 02-contracts.md (P2.10: every later task added its id). */
export const C_HABITS_IDS = [
  'evening_tales',
  'teaching',
  'night_watch',
  'cooking',
  'upkeep',
  'keeping_fire',
  'grief',
  'quarrel',
  'checking_a_told_fact',
  'curiosity',
  'offering',
  'worship',
  'ancestor_prayer',
  'preaching',
  'drought_prophecy',
  'hunch_prophecy',
  'scribing',
  'reading',
  'incitement',
  'defence',
  'herding',
  'climbing_to_look',
] as const;

describe('P2.10 habits registry (P7 gate)', () => {
  it('lists exactly the 22 C-HABITS ids', () => {
    expect(C_HABITS_IDS).toHaveLength(22);
    expect(registeredHabitIds().sort()).toEqual([...C_HABITS_IDS].sort());
  });
});
