import type { NamedId, TalkFacts, WonderId } from '@qh/contracts';
import { readSentence, whoIsMeant, type Index } from './read.js';
import type { TalkData } from './types.js';

/** C-DEAL §1: "If you build a hut, I will send rain." Two halves that belong together, one for each side. */
export interface Deal {
  /** who begins */
  first: 'they' | 'voice';
  /** the voice's half, as in WONDERS */
  wonder: WonderId;
  /** the other half: the matter of the request, 'ask.build' */
  ask: string;
  /** whom it is aimed at, when it is aimed at somebody */
  who: number | null;
}

/** "Obey or I will …", "If you do not …", "unless you …": nobody agrees to that, it is said to frighten. */
const THREAT = /\bor else\b|\bor (?:i|we) (?:will|shall|am going to)\b|\bif you (?:do not|will not|ever|dare|refuse|fail|stop|forget)\b|\bunless\b|\botherwise\b/i;
/** Where the next clause begins: "…, and I will", "… if you", "… in return". */
const CUT = /\s*[,;:]\s*|\s+(?=(?:and|but|so|then|because) (?:then |in return |in exchange |for that |afterwards? )?(?:i|you|it|we|will you|would you|can you|could you|your|the (?:rain|deer|herd|goats|wolves|storm|wind|water|sun|harvest|sick)) ?)|\s+(?=(?:if|when|once|as soon as|after|before|provided|as long as) (?:you|i|it|we)\b)|\s+(?=in (?:return|exchange)\b|for that\b)|(?<!\b(?:and|but|so|then|because|if|when|once|after|before|first|return|exchange|that|soon as|long as))\s+(?=(?:i|it|you|we) (?:will|shall|am going to|is going to)\b)/i;
const LEAD = /^(?:and|but|so|then|first|now|well|ok|okay|listen|please|just|let us|therefore|afterwards?|after that|today|tomorrow|in (?:return|exchange)|for (?:that|this|it))(?:\s+|$)/i;
const WHEN = /^(?:if|when|once|as soon as|after|provided(?: that)?|as long as|suppose(?: that)?|let us say|say|imagine)\s+/i;
/** "Will you leave me a gift then?", "… in return?" */
const TRAIL = /\s+(?:then|in (?:return|exchange)|for (?:it|that|this))$/i;
/** "Let us make a deal", "Here is my offer": nothing is asked for yet. */
const OPENING = /\b(?:deal|bargain|offer|agreement|trade)\b/i;
/** What the voice says that it will do, or that will happen: never what it did, and never what it will not do. */
const MINE = /^(?:i|we) (?:(?:will|shall|would|can|could|am going to|promise to|promise you to|am ready to|also|then|gladly|first|just|even|myself|always) )*(?!not\b|never\b)(?:send|make|bring|give|call|let|heal|cure|bless|stop|end|calm|quiet|still|keep|turn|drive|chase|protect|guard|watch|shield|show|open|teach|fill|feed|grow|take|part|lower|save|light|put|hold|raise|cause|grant|provide|reward|lift|have|scare|plant|help)\b/i;
/** "Would you build a hut if I sent rain?" */
const SUPPOSED = /^(?:i|we) (?:sent|made|brought|gave|called|let|healed|cured|blessed|stopped|ended|kept|turned|drove|showed|opened|filled|fed)\b/i;
const COMES = /^(?:it|you|your|there|the|rain|wolves|deer) (?:[a-z]+ ){0,2}?(?:will|shall|is going to|are going to) (?!not\b|never\b)/i;
/** What the voice offers, by its words. Harsh wonders are no gift, so they stand in no deal. The first one that fits counts. */
const OFFERS: ReadonlyArray<readonly [WonderId, RegExp]> = [
  ['rainbow', /\brainbow|\bbow of colou?rs\b/],
  ['turn_wolves', /\bwol(?:f|ves)\b.{0,25}\b(?:away|off|back|leave|gone|asleep|sleep)\b|\b(?:from|away|off|stop|scare|chase|drive|turn|keep|calm|tame|quiet)\b.{0,20}\bwol(?:f|ves)\b/],
  ['calm', /\b(?:stop|end|calm|quiet|still|hold)\b.{0,20}\b(?:storm|wind|thunder|rain|sky)\b|\b(?:storm|wind|thunder|rain)\b.{0,12}\b(?:stop|end|pass|cease|calm down|be over|go away)\b/],
  ['low_water', /\b(?:water|flood|sea)\b.{0,12}\b(?:back|away|fall|sink|go down|leave)\b|\b(?:lower|end|stop)\b.{0,10}\b(?:water|flood|sea)\b/],
  ['dry_way', /\b(?:way|path|road)\b.{0,12}\b(?:through|across|over)\b.{0,12}\b(?:water|river|sea|flood)\b|\bpart the (?:water|waters|river|sea)\b|\bdry way\b/],
  ['bless_harvest', /\bharvests?\b|\bcrops?\b|\bgrain\b|\bfields?\b/],
  ['wonder_tree', /\btrees?\b/],
  ['call_herd', /\bherds?\b|\bdeer\b|\bgoats?\b|\bgame\b|\banimals\b/],
  ['bless_child', /\b(?:bless|give|send|grant|have|get)\b.{0,25}\b(?:child|children|baby|babies|son|daughter|newborn)\b/],
  ['heal', /\b(?:heal|healed|cured?|healthy|well again|be well|get well|get better|feel better)\b|\bmake\b.{0,25}\b(?:well|healthy|better)\b|\btake\b.{0,20}\b(?:sickness|illness|pain|fever)\b/],
  ['rain', /\brain(?:s|y|ing|fall)?\b|\bshowers?\b/],
  ['spring', /\bspring\b|\bwell\b|\b(?:fresh|clean|sweet|drinking|new) water\b|\bwater\b.{0,20}\b(?:ground|earth|rock|stone|drink)\b|\b(?:give|bring|send|show)\b.{0,12}\bwater\b/],
  ['guiding_light', /\blight\b|\bstar\b/],
  ['dream', /\bdreams?\b/],
  ['shield', /\b(?:protect|guard|shield|watch over)\b|\bsafe\b|\bfrom (?:all )?(?:harm|danger)\b/],
  ['open_eyes', /\bopen\b.{0,12}\beyes\b|\b(?:wisdom|knowledge)\b|\b(?:teach|show) (?:you|them|him|her|everyone) (?:how|something|a new|all)\b/],
  ['plenty', /\bfood\b|\bplenty\b|\bfruits?\b|\bberries\b|\bfeed\b|\benough to eat\b/],
];

/** Short forms written out; the letters stay as they are, because names begin with large ones. */
const plain = (text: string): string => text.replace(/[\u2018\u2019`]/g, "'").replace(/\bwon't\b/gi, 'will not').replace(/\bcan(?:'t|not)\b/gi, 'can not').replace(/n't\b/gi, ' not')
  .replace(/'ll\b/gi, ' will').replace(/\bI'm\b/gi, 'I am').replace(/'d\b/gi, ' would').replace(/\blet's\b/gi, 'let us').replace(/\bgonna\b/gi, 'going to').replace(/\s+/g, ' ').trim();

interface Clause {
  text: string;
  /** which sentence it stands in */
  sentence: number;
  /** it begins with "if" or "when" */
  when: boolean;
  /** "if" and "suppose": then "I sent" is no memory */
  supposed: boolean;
  first: boolean;
  /** "then", "in return": it follows from what was said before */
  follows: boolean;
}
function clausesOf(message: string): Clause[] {
  const out: Clause[] = [];
  for (const [sentence, raw] of plain(message.slice(0, 600)).split(/(?<=[.!?…])\s+|\n+/).entries()) {
    // "In return, tell the others about me.": such a word may stand alone before its comma.
    let before: Pick<Clause, 'first' | 'follows'> = { first: false, follows: false };
    for (const piece of raw.replace(/[.!?…]+$/, '').split(CUT)) {
      const clause: Clause = { text: piece.trim(), sentence, when: false, supposed: false, ...before };
      for (let lead; (lead = LEAD.exec(clause.text));) {
        if (/first/i.test(lead[0])) clause.first = true;
        if (/then|return|exchange|for|so|after/i.test(lead[0])) clause.follows = true;
        clause.text = clause.text.slice(lead[0].length);
      }
      const when = WHEN.exec(clause.text);
      if (when) { clause.when = true; clause.supposed = !/when|once|soon|after/i.test(when[0]); clause.text = clause.text.slice(when[0].length); }
      if (/\bfirst\b/i.test(clause.text)) clause.first = true;
      const trail = TRAIL.exec(clause.text);
      if (trail) { clause.follows = true; clause.text = clause.text.slice(0, trail.index); }
      if (clause.text && !OPENING.test(clause.text)) out.push(clause);
      before = clause.text ? { first: false, follows: false } : { first: clause.first, follows: clause.follows };
    }
  }
  return out;
}

function offerIn(clause: Clause): WonderId | null {
  const s = clause.text.toLowerCase();
  if (/\b(?:not|never|no)\b/.test(s) || !(MINE.test(s) || (clause.supposed && SUPPOSED.test(s)) || (COMES.test(s) && !/^you (?:will|shall) (?!have|get|see|find|receive|be)/.test(s)))) return null;
  return OFFERS.find(([, words]) => words.test(s))?.[0] ?? null;
}

/** "will you build a hut", "you go fishing", "you must pray": the same as "build a hut", "go fishing", "pray". */
const asOrder = (text: string): string => text.replace(/^(?:(?:will|would|can|could) you|(?:i|we) (?:want|need|ask|beg|would like) (?:you )?(?:to )?|you(?: (?:will|must|should|shall|would|could|can|may|have to|need to|are to|only|just|all|first|go and))*)\s+/i, '').replace(/^(?:please|first|just|all|both)\s+/i, '');

/** What the voice offers for something it asks, or null when the message is no bargain. */
export function dealIn(message: string, talk: TalkFacts, me: NamedId, data: TalkData, index: Index): Deal | null {
  if (THREAT.test(plain(message))) return null;
  const clauses = clausesOf(message);
  const mine = clauses.findIndex((c) => offerIn(c) !== null);
  if (mine < 0) return null;
  const offer = clauses[mine]!;
  for (const [at, theirs] of clauses.entries()) {
    if (at === mine || offerIn(theirs) !== null || /^(?:(?:i|we)(?! (?:want|need|ask|would like) you\b)|it|there)\b/i.test(theirs.text)) continue;
    // "I will send rain. Go fishing." says two things; "Go fishing. Then I will send rain." is a bargain.
    if (theirs.sentence !== offer.sentence && !(at < mine ? offer : theirs).follows) continue;
    const order = asOrder(theirs.text);
    const named = whoIsMeant(order, talk, me, index.isWord);
    const { matter } = readSentence(order, named, { ...talk, state: null }, data, index);
    const act = data.matters.get(matter)?.act ?? null;
    if (!act && matter !== 'ask.temple' && matter !== 'ask.boat') continue;
    const first = offer.when || offer.first ? 'voice' : theirs.when || theirs.first ? 'they' : mine < at ? 'voice' : 'they';
    return { first, wonder: offerIn(offer)!, ask: matter, who: act?.aim === 'person' ? (named.who[0] ?? null) : null };
  }
  return null;
}
