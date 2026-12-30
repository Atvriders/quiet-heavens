// LOCKED FILE (Quiet Heavens round 4, 2026-12-21). Types for the locked check-lines gate. Copy it into the repo byte-for-byte.
export const SENTENCE_KINDS: Set<string>;
export const TICS: string[];
export const TIC_STARTS: Set<string>;

export interface CheckFragment {
  id: string;
  kind: string;
  part: string;
  text: string;
  when?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface CheckCorpus {
  fragments: Map<string, CheckFragment>;
  grammar: Record<string, string[]>;
  problems: unknown[];
  /** round 7: the lines of eco/talk/lines */
  talk?: Map<string, CheckFragment>;
}

export function loadCorpus(dir: string): CheckCorpus;
export function loadTalk(dir: string): Map<string, CheckFragment>;
export function hygiene(text: string): string[];
export function checkCorpus(corpus: CheckCorpus): Array<Record<string, unknown>>;
export function checkRound3(corpus: CheckCorpus): Array<Record<string, unknown>>;
export function derives(
  text: string,
  fragment: CheckFragment,
  grammar: Record<string, string[]>,
  slots: Record<string, string>,
): boolean;
export function checkRecords(
  records: unknown[],
  corpus: CheckCorpus,
): {
  violations: Array<Record<string, unknown>>;
  perKind: Record<string, number>;
  repeats: { uses: number; within3DaysPct: number; ownWithin30DaysPct: number };
};
