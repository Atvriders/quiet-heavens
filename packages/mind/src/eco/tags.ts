import { Rng } from '@qh/contracts';
import type { EcoTags, EcoFragment } from './types.js';
import type { EcoWorldView } from './types.js';

export interface TagsOut {
  mentionsCreator: boolean;
  stanceToCreator: number;
  thinksOfCreator: boolean;
  signature: 'none' | 'pattern' | 'meaningful' | 'maker';
  emotions: string[];
}

const PROFILE_STANCE: Record<string, number> = {
  gentle: 0.2,
  gentle_anxious: -0.1,
  sociable: 0.15,
  curious: 0.05,
  curious_proud: -0.05,
  anxious: -0.2,
  proud: -0.15,
  proud_brave: -0.1,
  diligent: 0.1,
  brave: 0.05,
  quiet: 0,
  balanced: 0,
};

/** Fragment stance range × profile, jittered; C-ECO step 6. */
export function tagsFor(
  fragments: readonly EcoFragment[],
  view: EcoWorldView,
  rng: Rng,
  fallbackEmotions: string[] = [],
): TagsOut {
  const mentionsCreator = fragments.some((f) => f.tags.mentionsCreator === true);
  const thinks = mentionsCreator || fragments.some((f) => f.tags.thinksOfCreator === true);
  let stance = 0;
  if (mentionsCreator) {
    const ranges = fragments.map((f) => f.tags.stance).filter((s): s is [number, number] => Array.isArray(s));
    const mid = ranges.length
      ? ranges.reduce((sum, r) => sum + (r[0] + r[1]) / 2, 0) / ranges.length
      : view.stance;
    stance = mid + (PROFILE_STANCE[view.profile] ?? 0) + (rng.next() - 0.5) * 0.2 + view.stance * 0.4;
    stance = Math.max(-1, Math.min(1, stance));
  }
  const emotions = new Set<string>(fallbackEmotions);
  for (const f of fragments) for (const e of f.tags.emotions ?? []) emotions.add(e);
  const signatureLevel = Math.max(0, ...fragments.map((f) => f.tags.signature ?? 0));
  const signature = signatureLevel >= 3 ? 'maker' : signatureLevel === 2 ? 'meaningful' : signatureLevel === 1 ? 'pattern' : 'none';
  return {
    mentionsCreator,
    stanceToCreator: mentionsCreator ? Math.round(stance * 100) / 100 : 0,
    thinksOfCreator: thinks,
    signature,
    emotions: [...emotions].slice(0, 3),
  };
}

export type { EcoTags };
