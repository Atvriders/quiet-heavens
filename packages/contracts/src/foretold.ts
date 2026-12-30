import type { ForetoldKind, NamedId } from './talk.js';
import { namesIn } from './names.js';
import { speaksOfFlood } from './waterWords.js';

/**
 * C-FORETOLD §1 (round 7): what a message announces so clearly that the world can prove it right or wrong. "It will rain tomorrow"
 * does; a question, a wish, a memory, a condition or a mere "maybe" does not. Read sentence by sentence, the first one counts.
 */
export interface Foretold {
  what: ForetoldKind;
  /** whose child or death: the id of somebody it names, or whoever it speaks to; null for anybody */
  who: number | 'you' | null;
  /** the days until then: 0 today or tonight, 1 tomorrow, 7 this week; null when it does not say */
  days: number | null;
}

const NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
  few: 4, couple: 2, several: 5,
};
const NUMBER = `(?:(?:a|the next) )?(?:${Object.keys(NUMBERS).join('|')}|\\d{1,3})`;
/** When it is to happen, in days. */
function daysIn(s: string): number | null {
  const counted = new RegExp(`\\b(?:in|within|after|for|before|over|the next|next|another) (${NUMBER})(?: of| more)? (days?|nights?|weeks?|months?)\\b`).exec(s) ?? new RegExp(`\\b(${NUMBER})(?: more)? (days?|nights?|weeks?) from now\\b`).exec(s);
  if (counted) {
    const last = counted[1]!.split(' ').at(-1)!;
    const n = NUMBERS[last] ?? Number(last);
    return n * (counted[2]!.startsWith('week') ? 7 : counted[2]!.startsWith('month') ? 30 : 1);
  }
  if (/\bday after tomorrow\b/.test(s)) return 2;
  if (/\btomorrow\b|\b(?:by|in the|next) morning\b/.test(s)) return 1;
  if (/\b(?:tonight|today|this (?:morning|noon|afternoon|evening|night)|before (?:dark|nightfall|sunset|sundown|midnight|the night)|by (?:nightfall|sunset|midnight)|right now|at once)\b/.test(s)) return 0;
  if (/\bnext week\b/.test(s)) return 14;
  return /\b(?:this|the|a) week\b/.test(s) ? 7 : null;
}

const QUESTION = /^(?:will|do(?! not\b)|does|did|is|are|am|was|were|can|could|would|should|may|might|have|has|had|shall|what|who|whom|whose|when|where|why|how|which)\b/;
/** wishes, doubts and conditions; what is over; what is only talked about */
const NOT_SAID = /\bor (?:i|we|you|else)\b|\b(?:if|unless|otherwise|whether|in case|until|when|whenever|hope|hopes|wish|pray|maybe|perhaps|might|may|could|can|would|should|think|believe|guess|suppose|seems?|almost|yesterday|last (?:night|week|winter|summer|autumn|spring|year)|ago|once|one day|some day|someday|remember|(?:has|have|had) (?:come|gone|stopped|passed|fallen)|(?<!before (?:the|this) [a-z]{3,8} )is (?:over|gone))\b/;
/** Somebody says that it is on its way. */
const AHEAD = /\b(?:will|shall|(?:is|are|am) (?:going to|about to|coming|sending|bringing|calling|making|giving)|on (?:its|the|their) way|expect|look (?:out )?for|(?:comes?|returns?|falls?|arrives?)(?: back| again| down)? (?:soon|tomorrow|tonight|today|in|within|before|this)|(?:is|are) (?:near|close|not far)|draws? near)\b/;
const NOT = /\b(?:no|not|never|none|nobody|nothing|without|neither|nor)\b/;
const EVERYBODY = /\b(?:everybody|everyone|every (?:one|man|woman)|all of (?:you|us|them)|we all|you all|they all|(?:you|we|they) (?:will|shall|are going to) all|all men|anybody|anyone)\b/;
/** "Your mother": somebody who is not named here, so nobody could say later whether it came true. */
const KIN = /\b(?:your|his|her|their|my) (?:mother|father|partner|wife|husband|child|children|son|sons|daughter|daughters|brother|sister|friend|friends|parents|family|people|baby)\b/;

const CHILD = '(?:child|children|baby|babies|son|daughter|twins)';
/** what it is, in the order in which it is looked for: a rainbow is no rain, and thunder brings some */
const KINDS: ReadonlyArray<readonly [ForetoldKind, RegExp]> = [
  ['birth', new RegExp(`\\b(?:have|has|having|bear|bearing|get|getting|expect|be given|carry) (?:[a-z]+ ){0,3}?${CHILD}\\b|\\bgive birth\\b|\\b${CHILD}\\b.{0,30}\\b(?:be born|come into the world)\\b|\\bbe born\\b|\\b(?:be|become|becoming) (?:a |the )?(?:mother|father|parents?)\\b|\\b(?:with child|pregnant)\\b`)],
  ['death', /\b(?:die|dies|dying|be dead|be killed|be buried|lose (?:his|her|their|your) life)\b|\bdeath\b.{0,20}\b(?:come|comes|coming|take|find|visit)\b/],
  ['rainbow', /\brainbow|\bbow of colou?rs\b/],
  ['storm', /\bstorms?\b|\bthunder|\blightning\b|\bhurricane\b|\btempest\b|\b(?:great|strong|terrible|wild) winds?\b/],
  ['rain', /\brain(?:s|y|ing|fall)?\b|\bdownpour\b|\bshowers?\b|\bpour\b/],
  ['dark', /\b(?:sun|sky|noon|day|daylight|world)\b.{0,25}\b(?:dark|darken|black|blackness|night|hide|hides|vanish|disappear|go out|be gone|be covered|be swallowed)\b|\bdarkness\b/],
  ['light', /\blight\b.{0,40}\b(?:night|tonight|sky|dark|appear|shine|stand|come|burn)\b|\b(?:see|show|send|follow|look for)\b.{0,25}\blight\b/],
  ['wolves', /\bwol(?:f|ves)\b/],
  ['herd', /\bherds?\b|\bdeer\b|\bgoats?\b/],
];
/** Such a word alone is only talk about it: something has to come, fall, rise, or be sent. */
const COMES = /\b(?:come|comes|coming|came|send|sending|bring|bringing|call|calling|make|making|give|giving|get|have|see|appear|stand|visit|arrive|return|returns|pass|be|break|hit|strike|rise|reach|fall|falls|expect|look|shake|roll|on (?:its|the|their) way|wake up to|(?:will|shall|going to) (?:[a-z]+ )?(?:rain|pour|storm))\b/;

/** Short forms written out, small letters, one space between words. */
const plain = (text: string): string => text.toLowerCase().replace(/[’`]/g, "'").replace(/\bwon't\b/g, 'will not').replace(/\bcan(?:'t|not)\b/g, 'can not').replace(/n't\b/g, ' not').replace(/'ll\b/g, ' will')
  .replace(/\bi'm\b/g, 'i am').replace(/'re\b/g, ' are').replace(/\b(it|that|there|he|she|what)'s\b/g, '$1 is').replace(/\bgonna\b/g, 'going to').replace(/\s+/g, ' ').trim();

/** One sentence of it. */
function inSentence(raw: string, people: readonly NamedId[]): Foretold | null {
  const s = plain(raw);
  if (/\?\s*$/.test(raw) || QUESTION.test(s) || NOT_SAID.test(s)) return null;
  const clauses = s.split(/\s*(?:[,;:]|\bbut\b|\bbecause\b|\bso\b)\s*/).filter(Boolean);
  for (const [i, c] of clauses.entries()) {
    if (!AHEAD.test(c)) continue;
    const days = daysIn(c) ?? daysIn(s);
    const no = NOT.test(c);
    if (/\bdrought\b|\bdry (?:time|times|days|weeks|spell|season|summer)\b/.test(c) && !no) return { what: 'dry', who: null, days };
    if (/\brain\b/.test(c) && no) return { what: 'dry', who: null, days };
    if (no) continue;
    if (speaksOfFlood(c)) return { what: 'water', who: null, days };
    // "Look for a rainbow tomorrow, it will come": what "it" is stands in the words before.
    const both = /^(?:it|they|that) (?:will|is|are)\b/.test(c) && i > 0 ? `${clauses[i - 1]} ${c}` : c;
    const what = KINDS.find(([, words]) => words.test(both))?.[0];
    if (!what) continue;
    if (what !== 'birth' && what !== 'death') {
      if (what === 'light' || what === 'dark' || COMES.test(both)) return { what, who: null, days };
      continue;
    }
    if (EVERYBODY.test(c)) continue;
    const named = namesIn(raw, people)[0]?.id ?? null;
    if (named === null && KIN.test(c)) continue;
    return { what, who: named ?? (/\b(?:you|yourself)\b/.test(c) ? 'you' : null), days };
  }
  return null;
}

export function foretoldIn(text: string, people: readonly NamedId[]): Foretold | null {
  for (const raw of text.slice(0, 2000).split(/(?<=[.!?…])\s+|\n+/)) {
    const found = raw.trim() ? inSentence(raw.trim(), people) : null;
    if (found) return found;
  }
  return null;
}
