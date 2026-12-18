/** C-STORY fidelity: the exact STOPWORDS list and the F(v,o) formula. */

export const STOPWORDS: ReadonlySet<string> = new Set(
  'a an the and or but if then of to in on at by for with from as is are was were be been am i you he she it we they me him her us them my your his its our their this that these those there here not no yes do does did so very just will would can could shall should'.split(
    ' ',
  ),
);

/**
 * content(): lowercase words, punctuation and STOPWORDS removed, each trimmed
 * of one trailing `s`, `ed` or `ing` if the word is longer than 4.
 */
export function content(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (!raw || STOPWORDS.has(raw)) continue;
    let word = raw;
    if (word.length > 4) {
      if (word.endsWith('ing')) word = word.slice(0, -3);
      else if (word.endsWith('ed')) word = word.slice(0, -2);
      else if (word.endsWith('s')) word = word.slice(0, -1);
    }
    if (word) out.add(word);
  }
  return out;
}

/** F(v,o) = |content(v) ∩ content(o)| / max(1, |content(o)|). */
export function fidelity(version: string, original: string): number {
  const v = content(version);
  const o = content(original);
  let shared = 0;
  for (const word of o) if (v.has(word)) shared += 1;
  return shared / Math.max(1, o.size);
}
