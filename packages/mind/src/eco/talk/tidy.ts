/**
 * C-MATTERS: how people really type. "im bored, r u there??" is "I'm bored, are you there?". Nothing here changes a word that
 * is written as it should be, and nobody's name.
 */

const WHOLE: ReadonlyArray<readonly [RegExp, string]> = [
  // the letters people leave out
  [/\b(do|did|does|is|was|are|were|would|should|could|have|has|had)nt\b/gi, "$1n't"], [/\bcant\b/gi, "can't"], [/\bwont\b/gi, "won't"], [/\baint\b/gi, "isn't"],
  [/\b(what|how|where|who|when|why|that|there|here|he|she)s\b(?! (?:own|name)\b)/gi, "$1's"], [/\b(you|they)re\b/gi, "$1're"], [/\b(you|they|we)ve\b/gi, "$1've"], [/\b(you|they|it|that)ll\b/gi, "$1'll"],
  [/\bim\b/gi, "I'm"], [/\bive\b/gi, "I've"], [/\blets\b(?= \w)/gi, "let's"],
  [/(^|[.!?,]\s*|\b(?:and|or|but|then|else) )ill (?=\w)(?!and\b|or\b|people\b|person\b|man\b|woman\b|child\b)/gi, "$1I'll "], [/(^|[.!?,]\s*|\b(?:and|or|but) )id (?=(?:like|love|be|rather|say|want|never|give|do|go|have)\b)/gi, "$1I'd "],
  [/\bits (?=(?:an?|the|not|so|very|too|me|just|really|like|true|ok|okay|fine|good|bad|cold|hot|hard|easy|over|been|all|only|nice|beautiful|your|my|raining|getting|going|been|because)\b)/gi, "it's "],
  // whole sayings
  [/\bhru\b/gi, 'how are you'], [/\bwyd\b/gi, 'what are you doing'], [/\bwya\b/gi, 'where are you'], [/\b(?:wh?as+up|waz+up|sup)\b/gi, "what's up"], [/\bidk\b/gi, "I don't know"], [/\bidc\b/gi, "I don't care"],
  [/\bbtw\b/gi, 'by the way'], [/\bgn\b/gi, 'good night'], [/\bgm\b/gi, 'good morning'], [/\btysm\b/gi, 'thank you so much'], [/\bcya\b/gi, 'see you'], [/\bbrb\b/gi, 'I will be back'], [/\bomg\b/gi, 'oh wow'],
  [/\b(?:whatcha|watcha)\b/gi, 'what are you'], [/\bc'?mon\b/gi, 'come on'], [/\bgimme\b/gi, 'give me'], [/\blemme\b/gi, 'let me'], [/\bdunno\b/gi, "don't know"], [/\bgonna\b/gi, 'going to'], [/\bwanna\b/gi, 'want to'], [/\bgotta\b/gi, 'have to'],
  [/\bkinda\b/gi, 'kind of'], [/\bsorta\b/gi, 'sort of'], [/\btryna\b/gi, 'trying to'], [/\balot\b/gi, 'a lot'],
  // single words
  [/\bur (?=(?:an?|the|not|so|very|really|too|my|mean|funny|nice|cool|stupid|dumb|welcome|right|wrong|great|weird|crazy|cute|just|\w{2,}ing)\b)/gi, 'you are '], [/\bur\b/gi, 'your'],
  [/\b(?:u|yu)\b/gi, 'you'], [/^ya[.!]*$/i, 'yes'], [/\bya\b/gi, 'you'], [/\br\b(?= (?:you|they|we|there|the|your)\b)/gi, 'are'], [/^y\b(?=\s*\?|$| (?:do|did|are|is|not|would|can)\b)/i, 'why'],
  [/\b(?:pls+|plz+|plss|pleas)\b/gi, 'please'], [/\b(?:thx|tnx|thanx|thnx|thnks)\b/gi, 'thanks'], [/^ty\b/i, 'thank you'], [/\b(?:cuz|coz|cos|bcuz|becuz|bc|becuase|beacuse|becouse|becasue)\b/gi, 'because'],
  [/\b(?:wat|wut|wht|waht)\b/gi, 'what'], [/\bwich\b/gi, 'which'], [/\bwen\b/gi, 'when'], [/\bkno\b/gi, 'know'], [/\bteh\b/gi, 'the'], [/\btaht\b/gi, 'that'], [/\byuo\b/gi, 'you'], [/\btho\b/gi, 'though'], [/\bthru\b/gi, 'through'], [/\babt\b/gi, 'about'], [/\bppl\b/gi, 'people'], [/\bluv\b/gi, 'love'], [/\b(?:sry|sorri|soz)\b/gi, 'sorry'],
  [/\b(?:tmrw|tmr|2moro|tomoro|tommorr?ow|tomorow)\b/gi, 'tomorrow'], [/\b2day\b/gi, 'today'], [/\b(?:2nite|tonite)\b/gi, 'tonight'], [/\bb4\b/gi, 'before'], [/\bgr8\b/gi, 'great'], [/\brly\b/gi, 'really'], [/\bprobs?\b/gi, 'probably'],
  [/\bfave?\b/gi, 'favourite'], [/\bbf\b/gi, 'boyfriend'], [/\bgf\b/gi, 'girlfriend'], [/\bbday\b/gi, 'birthday'], [/\b(?:smth|sth)\b/gi, 'something'], [/^(?:k|kk|okey|oki|okie)\b/i, 'okay'], [/\bnd\b/gi, 'and'],
  [/\b(do|go|feel|eat|look|think|talk|noth|someth|anyth|work|hunt|fish|sleep|com|mak|liv|hav)in\b'?/gi, '$1ing'],
];

/** The words of the ways to ask, for a guess at what a mistyped word was meant to be. */
export interface Spelling {
  /** how often each word is used */
  words: ReadonlyMap<string, number>;
  /** a word that is right as it is, though nobody asks with it */
  known(word: string): boolean;
}
const VOWEL = /[aeiouy]/;
/** Is it the same word with letters turned round, doubled, left out or with a wrong vowel? "freind", "tommorrow", "beutiful", "definately" */
export function isSlip(typed: string, word: string): boolean {
  if (typed === word || Math.abs(typed.length - word.length) > 1 || typed[0] !== word[0]) return false;
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  if (typed.length === word.length) {
    if (typed[i] === word[i + 1] && typed[i + 1] === word[i] && typed.slice(i + 2) === word.slice(i + 2)) return true;
    return VOWEL.test(typed[i] ?? '') && VOWEL.test(word[i] ?? '') && typed.slice(i + 1) === word.slice(i + 1);
  }
  const [long, short] = typed.length > word.length ? [typed, word] : [word, typed];
  // one letter more: doubled, a vowel, or the h that nobody hears
  return long.slice(i + 1) === short.slice(i) && (long[i] === long[i - 1] || /[aeiouh]/.test(long[i]!));
}

/** What was typed, as it would be written with care. */
export function tidy(text: string, spelling?: Spelling, names: ReadonlySet<string> = new Set()): string {
  let t = text.replace(/[\u2018\u2019]/g, "'");
  // "Tho" can be somebody's name, "tho" is "though".
  const kept: string[] = [];
  if (names.size > 0) t = t.replace(/\p{Lu}[\p{L}]*/gu, (w) => (names.has(w.toLowerCase()) ? `\uE000${String.fromCharCode(0xe100 + kept.push(w) - 1)}\uE001` : w));
  for (const [from, to] of WHOLE) t = t.replace(from, to);
  // "heyyyy", "noooo": nobody writes three of a letter
  t = t.replace(/\b[a-z']*([a-z])\1\1[a-z']*\b/gi, (w) => {
    const [one, two] = [w.replace(/([a-z])\1\1+/gi, '$1'), w.replace(/([a-z])\1\1+/gi, '$1$1')];
    return spelling && !spelling.words.has(one.toLowerCase()) && spelling.words.has(two.toLowerCase()) ? two : one;
  });
  const back = (s: string): string => s.replace(/\uE000(.)\uE001/gu, (_, c: string) => kept[c.charCodeAt(0) - 0xe100] ?? '');
  if (!spelling) return back(t);
  return back(t.replace(/[A-Za-z]{5,}/g, (w, at: number) => {
    const low = w.toLowerCase();
    if (spelling.words.has(low) || spelling.known(low) || names.has(low) || (/^[A-Z]/.test(w) && at > 0 && !/[.!?]\s*$/.test(t.slice(0, at)))) return w;
    let best = '';
    let often = 1;
    for (const [word, n] of spelling.words) if (n > often && isSlip(low, word)) { best = word; often = n; }
    return best || w;
  }));
}
