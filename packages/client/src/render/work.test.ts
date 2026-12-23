import { it, expect } from 'vitest';
import { workStage, carried } from './work.js';
it('sites use completed work and the actual kind of structure', () => {
  expect(workStage('hut', 4)).toBe('footings');
  expect(workStage('hut', 58)).toBe('walls');
  expect(workStage('granary', 82)).toBe('rafters');
  expect(workStage('hut', 100)).toBe('finished');
  expect(workStage('field', 82)).toBe('ground');
  expect(workStage('raft', 20)).toBe('hull');
});
it('does not show a tool just because somebody knows how to use it', () => {
  expect(carried(null)).toBeUndefined();
  expect(carried('stone')).toBe('rock');
  expect(carried('clay')).toBe('clay');
  expect(carried('basket')).toBe('basket');
  expect(carried('spear')).toBe('spear');
});
