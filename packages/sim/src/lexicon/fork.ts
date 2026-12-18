import { Rng } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { copyWithDrift, forkPhonology } from './drift.js';
import { ensurePhonology, type Phonology } from './phonology.js';
import { recomputePeopleLexicon } from './coin.js';

/**
 * C-LEXICON "Forks diverge": a daughter people re-draws at least two of the
 * parent's three sound rules, swaps a consonant here and there, and copies the
 * parent's lexicon through one immediate drift pass.
 */
export function forkPeopleLexicon(
  state: WorldState,
  parentId: number,
  newId: number,
): { phonology: Phonology; lexicon: Record<string, string> } {
  const parent = state.people.find((p) => p.id === parentId);
  const parentPhon = ensurePhonology(state, parentId);
  if (parent && Object.keys(parent.lexicon).length === 0) recomputePeopleLexicon(state, parentId);
  const rng = Rng.fromSeed(state.worldSeed >>> 0, `lexicon|fork|${parentId}|${newId}`);
  const phonology = forkPhonology(parentPhon, rng);
  const lexicon = copyWithDrift(phonology, parent?.lexicon ?? {}, rng);
  return { phonology, lexicon };
}
