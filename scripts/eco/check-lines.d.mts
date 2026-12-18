// Type declarations for the locked round-2 check-lines gate so TypeScript
// tests can import it without editing the locked .mjs file.
export const SENTENCE_KINDS: Set<string>;
export const TICS: string[];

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
}

export function loadCorpus(dir: string): CheckCorpus;
export function hygiene(text: string): string[];
export function checkCorpus(corpus: CheckCorpus): Array<Record<string, unknown>>;
export function derives(
  text: string,
  fragment: CheckFragment,
  grammar: Record<string, string[]>,
  slots: Record<string, string>,
): boolean;
export function checkRecords(
  records: unknown[],
  corpus: CheckCorpus,
): { violations: Array<Record<string, unknown>>; perKind: Record<string, number> };
