import { expect, it } from 'vitest';
import { loadCorpus, TOTAL_FRAGMENTS_MIN } from './corpus.js';
import { validateCorpus } from './validateCorpus.js';

it('requires both complete coverage and the full number of fragments for release', () => {
  const { fragments, grammar } = loadCorpus();
  const full = (lines: typeof fragments) => validateCorpus(lines, grammar, { phase: 'full' });
  const complete = full(fragments);
  expect(complete.ok).toBe(true);
  expect(complete.counts.pending).toBe(0);
  expect(TOTAL_FRAGMENTS_MIN).toBe(17_000);

  // Missing an entire part is unfinished work, even above the total minimum.
  const unfinished = full(fragments.filter((f) =>
    !(f.kind === 'DECIDE' && f.part === 'reason' && f.when.decision === 'door_rule' && f.when.choice === 'everyone'),
  ));
  expect(unfinished.counts.fragments).toBeGreaterThanOrEqual(TOTAL_FRAGMENTS_MIN);
  expect(unfinished.counts.pending).toBe(1);
  expect(unfinished.ok).toBe(false);

  const older = fragments.filter((f) => f.added !== 'r6');
  const previous = full(older);
  expect(previous.ok).toBe(false);
  expect(previous.counts.pending).toBeGreaterThan(0);
  expect(previous.counts.shortfall).toBe(TOTAL_FRAGMENTS_MIN - older.length);

  // A shortage is still a fault when each of the new parts has been written.
  const current = fragments.filter((f) => f.added === 'r6');
  const short = full([...current, ...older.slice(0, TOTAL_FRAGMENTS_MIN - current.length - 1)]);
  expect(short.counts.pending).toBe(0);
  expect(short.ok).toBe(false);
  expect(short.problems).toContain('coverage total fragments: 16999 < 17000');
});
