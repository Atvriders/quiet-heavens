/**
 * Words that a people's own sounds can make by chance and that nobody can be called: "I and On became partners" reads
 * as a broken line, and a few others are insults.
 */
const NOT_NAMES = new Set((
  'am an as at ad ah be by do eh go ha he hey hi ho id if in is it la lo ma me my no of oh on or ow pa so to um up us we ye yes yet you your yours thou thee '
  + 'the she her here him his has had have how not nor nothing but out our are was were one ten any all man men son day way say said may lay pay now new none '
  + 'then than that this them they their there these those did does done die died dead too see saw let get got put set sit lie god gods bad mad sad wet hot '
  + 'run ran eat ate raw ill hut pot pit den net pen pets pet hen rat pig dog bee bug sea bed beg boy mum dad mama papa baby war gun sin wed '
  + 'nobody somebody maker murmur voice prophet messenger river water winter summer '
  + 'hate rape shit tit tits semen penis anus vagina poo pee wee homo nazi negro niga paki kike dago gook dike hoe pedo nude hitler satan allah'
).split(' '));

/** Whether a made-up word can be a name, of a person as well as of a people, a place or a god. */
export const fitsAsName = (word: string): boolean => word.length > 1 && !NOT_NAMES.has(word.toLowerCase());

/** More words that somebody can be called all the same: "Did it rain?" is about the weather, even when there is a Rain. */
const WORDS_TOO = new Set(
  'a e i o u art dawn dew fern go hope joy leaf may mist moon moss rain rose snow star stone storm sun will wind'.split(' '),
);
const everyday = (word: string): boolean => NOT_NAMES.has(word) || WORDS_TOO.has(word);

interface Written {
  low: string;
  /** it begins with a capital letter */
  big: boolean;
  /** it is the first word of a sentence, where every word begins with one */
  first: boolean;
  from: number;
  to: number;
}
function writtenIn(text: string): Written[] {
  return [...text.matchAll(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu)].map((m) => {
    const bare = m[0].replace(/['\u2019]s$/i, '');
    const before = text.slice(0, m.index).trimEnd();
    return { low: bare.toLowerCase(), big: /^\p{Lu}/u.test(bare), first: before === '' || /[.!?\u2026:"\u201c]$/.test(before), from: m.index, to: m.index + m[0].length };
  });
}

export interface NameHit {
  id: number;
  from: number;
  /** after the name, and after the 's when it has one */
  to: number;
}

/**
 * Where a text names somebody, in the order of the text: by the whole name ("Ae Ash"), or by the first one ("Ae"). Of two people
 * with the same name it is the one who stands first in the list. A name that is an everyday word as well ("He", "Rain") counts
 * where it is written like a name, and not where every word begins with a capital letter anyway.
 */
export function namesIn(text: string, people: ReadonlyArray<{ id: number; name: string }>, isWord: (word: string) => boolean = everyday): NameHit[] {
  const words = writtenIn(text);
  const said = new Set(words.map((w) => w.low));
  const taken = new Set<number>();
  const hits: NameHit[] = [];
  const known = people.flatMap(({ id, name }) => {
    const parts = writtenIn(name).map((w) => w.low);
    return parts[0] && said.has(parts[0]) ? [{ id, parts }] : [];
  });
  const find = (id: number, parts: readonly string[]): void => {
    if (parts.length === 1 && parts[0]!.length === 1) return;
    for (let i = 0; i + parts.length <= words.length; i++) {
      const all = parts.every((part, j) => {
        const w = words[i + j]!;
        return w.low === part && !taken.has(i + j) && (!(everyday(part) || isWord(part)) || (w.big && (parts.length > 1 || !w.first)));
      });
      if (!all) continue;
      for (let j = 0; j < parts.length; j++) taken.add(i + j);
      hits.push({ id, from: words[i]!.from, to: words[i + parts.length - 1]!.to });
    }
  };
  for (const { id, parts } of [...known].sort((a, b) => b.parts.length - a.parts.length)) find(id, parts);
  for (const { id, parts } of known) if (parts.length > 1) find(id, parts.slice(0, 1));
  return hits.sort((a, b) => a.from - b.from);
}
