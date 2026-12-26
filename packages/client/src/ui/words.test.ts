import { it, expect } from 'vitest';
import { ACTION_KINDS, ITEM_KINDS, ROLES, SKILLS, TRAITS } from '@qh/contracts';
import { actions, items, roles, skills, traits, buildings, attention, itemText, phrase } from './words.js';
it('has readable words for the whole vocabulary', () => {
  for (const [keys, record] of [
    [ACTION_KINDS, actions],
    [ITEM_KINDS, items],
    [ROLES, roles],
    [SKILLS, skills],
    [TRAITS, traits],
  ] as const)
    expect(Object.keys(record).sort()).toEqual([...keys].sort());
  expect(Object.keys(buildings)).toHaveLength(24);
  expect(buildings.high_house).toBe('high house');
  expect(Object.keys(attention)).toHaveLength(3);
  for (const list of [actions, items, roles, skills, traits, buildings, attention]) {
    for (const value of Object.values(list).flat()) {
      expect(value).toMatch(/[a-z]/);
      expect(value).not.toMatch(/_|[A-Z]{2}/);
    }
  }
});
it('inflects tools and describes plans', () => {
  expect(itemText('stone_knife', 1)).toBe('a stone knife');
  expect(itemText('stone_knife', 3)).toBe('3 stone knives');
  expect(phrase('GATHER_STONE')).toBe('gathering stone');
  expect(phrase('Next, GATHER_WOOD')).toBe('Next, gathering wood');
});
