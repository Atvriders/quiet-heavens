import { describe, expect, it } from 'vitest';
import { NOTHING_RECENT, type RecentLines } from './recent.js';
import { freshness, scoreFragment } from './select.js';
import type { EcoFragment } from './types.js';

const fragment: EcoFragment = {
  id: 'select.test.fragment',
  kind: 'CONVERSE_SCENE',
  part: 'beat',
  when: { topic: 'weather', stanceBand: 'neutral' },
  text: 'The wind is turning.',
  tags: {},
  joins: [],
  weight: 2,
};

describe('freshness (C-ECO-R4 §5)', () => {
  it('a fragment used by the people within 30 days scores x 0.1', () => {
    const people: RecentLines = { ...NOTHING_RECENT, people: (id) => id === fragment.id };
    expect(freshness(fragment, people)).toBeCloseTo(0.1, 12);
    expect(freshness({ ...fragment, id: 'another.fragment' }, people)).toBe(1);
    expect(freshness(fragment, NOTHING_RECENT)).toBe(1);
    const feat = { topic: 'weather', stanceBand: 'neutral' };
    const full = scoreFragment(fragment, feat, NOTHING_RECENT);
    expect(full).not.toBeNull();
    expect(scoreFragment(fragment, feat, people)).toBeCloseTo(full! * 0.1, 12);
  });
});
