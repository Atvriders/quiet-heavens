import { describe, expect, it } from 'vitest';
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

describe('P11.3 freshness (C-ECO-R3 §5b)', () => {
  it('a fragment used by the people within 30 days scores x 0.1', () => {
    // Own use stays x 0.1; people use is now x 0.1 (was x 0.3).
    expect(freshness(fragment, [`p:${fragment.id}`])).toBeCloseTo(0.1, 12);
    expect(freshness(fragment, [`people:${fragment.id}`])).toBeCloseTo(0.1, 12);
    expect(freshness(fragment, [])).toBe(1);
    const feat = { topic: 'weather', stanceBand: 'neutral' };
    const full = scoreFragment(fragment, feat, []);
    expect(full).not.toBeNull();
    expect(scoreFragment(fragment, feat, [`people:${fragment.id}`])).toBeCloseTo(full! * 0.1, 12);
    expect(scoreFragment(fragment, feat, [`p:${fragment.id}`])).toBeCloseTo(full! * 0.1, 12);
  });
});
