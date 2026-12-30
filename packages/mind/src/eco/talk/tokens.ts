import type { Facet } from '@qh/contracts';
import { wordsOf } from '../nlu/intent.js';

/** C-MATTERS: words made comparable: "went", "going" and "goes" are one word, and so are "mum" and "mother". */

const IRREGULAR = new Map(
  `went:go gone:go goes:go did:do done:do does:do ate:eat eaten:eat drank:drink drunk:drink slept:sleep made:make built:build taught:teach thought:think
  told:tell said:say saw:see seen:see heard:hear felt:feel fell:fall fallen:fall gave:give given:give took:take taken:take came:come got:get gotten:get had:have has:have
  was:be were:be is:be are:be am:be been:be being:be knew:know known:know grew:grow grown:grow flew:fly flown:fly drew:draw drawn:draw wrote:write written:write
  spoke:speak spoken:speak broke:break broken:break stole:steal stolen:steal chose:choose chosen:choose froze:freeze frozen:freeze woke:wake woken:wake lost:lose won:win
  met:meet fed:feed led:lead read:read left:leave kept:keep wept:weep bought:buy brought:bring caught:catch fought:fight sought:seek found:find sang:sing sung:sing
  swam:swim swum:swim ran:run began:begin begun:begin sat:sit stood:stand understood:understand forgot:forget forgotten:forget forgave:forgive forgiven:forgive
  hid:hide hidden:hide bit:bite bitten:bite dug:dig held:hold hurt:hurt paid:pay sent:send spent:spend lent:lend became:become threw:throw thrown:throw shot:shoot
  died:die dying:die dead:die lying:lie lied:lie lies:lie children:child kids:child men:man women:woman wives:wife wolves:wolf leaves:leaf feet:foot teeth:tooth
  mice:mouse geese:goose lives:life better:good best:good worse:bad worst:bad happiest:happy saddest:sad biggest:big oldest:old eldest:old youngest:young
  this:this his:his us:us always:always yes:yes news:news gods:god does:do sky:sky sunset:sunset during:during morning:morning evening:evening thing:thing things:thing
  something:something anything:anything nothing:nothing everything:everything king:king ring:ring bring:bring spring:spring wing:wing string:string sling:sling
  need:need seed:seed red:red bed:bed indeed:indeed feed:feed bleed:bleed breed:breed weed:weed reed:reed hundred:hundred wedding:marry married:marry marry:marry
  species:species yours:your mine:my hers:her theirs:their ours:our`
    .split(/\s+/).map((p) => p.split(':') as [string, string]),
);

/** One form for all forms of a word. It only has to be the same everywhere, not a word itself. */
export function base(word: string): string {
  const irregular = IRREGULAR.get(word);
  if (irregular) return irregular.length > 3 ? irregular.replace(/e$/, '') : irregular;
  let w = word;
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && /(?:ch|sh|x|ss|z)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w !== word && /([bdgkmnprt])\1$/.test(w)) w = w.slice(0, -1);
  return w.length > 3 ? w.replace(/e$/, '') : w;
}

/** The words of a text, each in its one form, with one word for all that mean the same. */
export function tokensOf(text: string, same: ReadonlyMap<string, string>): string[] {
  return wordsOf(text).words.map((w) => same.get(w) ?? w).map((w) => (/^<.+>$/.test(w) ? w : same.get(base(w)) ?? base(w))).map((w) => (w.length > 3 && !IRREGULAR.has(w) ? w.replace(/e$/, '') : w));
}

export type Form = 'why' | 'where' | 'when' | 'who' | 'much' | 'how' | 'what' | 'yesno' | 'about' | 'more' | 'if' | 'order' | 'tells';
const AUX = new Set(['do', 'does', 'did', 'are', 'is', 'was', 'were', 'am', 'have', 'has', 'had', 'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must']);
const SUBJECT = /^(?:you|your|he|she|they|we|i|it|the|there|this|that|these|those|any|anyone|anybody|someone|somebody|everyone|everybody|people|my|his|her|their|our|all|life|death|god|gods|a|an|x|not|\w+)$/;

/** Words before the question that change nothing about it. */
const BEFORE = new RegExp(
  '^(?:(?:and|but|or|so|well|ok|okay|oh|ah|(?:hey|hi|hello) there|hey|hi|hello|please|now|then|also|hm+|um|uh|listen|look|dear|yes|no|yeah|nah|right|alright|just|actually|by the way|maybe|sorry|wow|cool|nice|great|good|interesting|' +
    'i see|my (?:dear )?(?:child|friend|son|daughter|love|people)|little one|dear (?:child|one|friend)|good (?:morning|evening|day|night)) )+',
);
const TELL_ME =
  /^(?:(?:can|could|would|will|please|may) (?:you )?(?:please )?tell me(?: about)?(?= (?:who|what|where|when|why|how|if|whether))|tell me(?= (?:who|what|where|when|why|how|if|whether))|do you (?:know|remember)(?= (?:who|where|when|why|how))|i (?:want|need|wish|would like|would love) to know|i (?:wonder|am wondering|am curious)|let me ask(?: you)?(?: something)?|(?:may|can|could) i ask(?: you)?(?: something)?|i have a question|explain(?: to me)?(?= (?:who|what|where|when|why|how))|what do you mean(?= (?:who|what)))(?: about)? /;
const ASKING_TO_ASK = /^(?:let me ask|(?:may|can|could) i ask|i have a question)\b/;
/** Most people type without a question mark: "what do you eat", "did you find any". */
const ASKS = new RegExp(
  '^(?:(?:and |but |so )?(?:what|who|whom|whose|where|why|which)\\b(?! an? )(?=.* )|(?:what|who|where|why|how come|why not|what else|who else)$|how (?:many|much|old|long|far|often|big|large|tall|high|deep|do|does|did|is|are|was|were|can|could|will|would|come|about)\\b|' +
    'when (?:do|does|did|is|are|was|were|will|can|have)\\b|(?:do|does|did|are|is|was|were|have|has|had|can|could|will|would|should|may|am|shall|must) (?:you|he|she|they|we|i|there|xperson|xplace|people|anyone|anybody|someone|somebody|everyone|everybody)\\b|' +
    '(?:does|did|is|was|has|had|can|could|will|would|should) (?:it|this|that|the|your|life)\\b|are (?:the|your|those|these|there)\\b)',
);
/** "..., you know that?" asks for nothing, "..., right?" does. */
const TAIL = /[,.]?\s+(?:(?:do )?you know(?: that| what i mean)?|you see|understand|understood|got it|ok|okay|you hear(?: me)?)\s*\?+\s*$/i;
const AFTER = / (?:please|my (?:dear )?(?:child|friend|son|daughter)|little one|dear|friend|then|though|exactly|anyway|by the way|right now|again|for real|honestly|huh|eh|ok|okay|too|as well)$/;

export interface Shaped {
  /** without greetings and the like */
  words: string[];
  form: Form;
  asks: boolean;
  /** 'you': about the one who is spoken to; 'i': about the voice; 'x': about somebody else; '' the world */
  subject: 'you' | 'i' | 'x' | '';
  /** "Who was with you?" is another question than "Who is with you?" */
  time: 'past' | 'now' | 'next';
}

/** What kind of sentence it is, and whom it is about. `text` has <x> for every person it names. */
export function shapeOf(text: string): Shaped {
  const tail = TAIL.test(text) && text.replace(TAIL, '').trim().split(/\s+/).length > 2;
  let t = wordsOf((tail ? text.replace(TAIL, '') : text).replace(/<x\d*>/g, ' xperson ')).words.join(' ');
  for (let last = ''; last !== t;) {
    last = t;
    if (/ /.test(t)) t = t.replace(BEFORE, '');
    // "Can I ask you something personal?" is a question of its own; "Can I ask you how old you are?" is another one.
    const bare = t.replace(TELL_ME, '');
    if (bare.split(' ').length > 2 || !ASKING_TO_ASK.test(t)) t = bare;
    t = t.replace(AFTER, '');
  }
  const words = t.split(' ').filter(Boolean);
  const [a = '', b = ''] = words;
  const has = (re: RegExp): boolean => re.test(t);
  const asks = !tail && (/\?/.test(text) || (!/[.!]\s*$/.test(text) && ASKS.test(t)));
  let form: Form;
  // "What a beautiful day!" and "How beautiful!" ask for nothing.
  if (!asks && has(/^(?:what an? \w+|how (?!come\b)\w+$)/)) form = 'tells';
  else if (a === 'why' || has(/^(?:how come|what for|for what reason|what (?:made|makes) (?:you|him|her|them|xperson)|how so|what is the reason|what was the reason)\b/) || has(/\bwhy$/)) form = 'why';
  else if (has(/^(?:how many|how much|how old|how far|how long(?! ago)|how often|how big|how large|how tall|how high|how deep|how strong|how good|how fast|how hard|how cold|how warm)\b/)) form = 'much';
  else if (a === 'when' || has(/^(?:how long ago|since when|what day|what time|at what time|on what day|which day)\b/)) form = 'when';
  else if (a === 'where' || has(/^(?:which way|from where|in which (?:place|village)|what place|which place)\b/)) form = 'where';
  else if (/^(?:who|whom|whose)$/.test(a) || has(/^(?:with who|with whom|to whom|for whom|by whom|to who|from who|from whom|for who|about who|which (?:person|one of you))\b/) || has(/\bwho with$/)) form = 'who';
  else if (has(/^(?:what|how) about\b/) || (a === 'and' && asks)) form = 'about';
  else if (has(/^(?:what (?:would|will|do|does|if)\b.*\bif\b|what if\b|(?:would|will|could) (?:you|xperson|they)\b.*\bif\b|if\b.*\b(?:would|will|what|could|do) )/) || (a === 'if' && asks) || a === 'imagine' || a === 'suppose') form = 'if';
  else if (has(/^(?:tell me more|go on|what else|anything else|and then|then what|continue|more|say more|keep going|what happened (?:then|next|after))\b/)) form = 'more';
  else if (a === 'how') form = 'how';
  else if (a === 'what' || a === 'which') form = 'what';
  else if (has(/^(?:tell|speak|talk) (?:me )?(?:to me )?(?:something |a (?:little|bit) |more )?(?:about|of)\b/) || a === 'describe') form = 'about';
  else if (a === 'do' && !asks && /^(?:it|that|this|not|your|the|something|what|as|so)$/.test(b)) form = 'tells';
  else if (AUX.has(a) && b && (asks || !/^(?:not|xperson)$/.test(b)) && SUBJECT.test(b)) form = 'yesno';
  else if (asks) form = words.length <= 2 && !AUX.has(a) && a !== 'you' ? 'about' : 'yesno';
  else form = 'tells';
  const you = has(/\b(?:you|your|yours|yourself)\b/);
  const x = has(/\bxperson\b/);
  const i = has(/\b(?:i|me|my|mine|myself)\b/);
  // "Do you like Bay?" is about Bay in the eyes of the one who is asked; "Do you like me?" about the voice.
  const subject = x ? 'x' : you ? 'you' : i ? 'i' : '';
  const time = has(/\b(?:was|were|did|had|went|ate|made|got|saw|gave|told|said|took|came|lost|found|caught|happened|yesterday|ago|last (?:night|year|winter|summer|time))\b/) ? 'past' : has(/\b(?:will|shall|tomorrow|going to|next (?:year|winter|summer|time)|soon|someday|one day)\b/) ? 'next' : 'now';
  return { words: words.map((w) => (w === 'xperson' ? '<x>' : w)), form, asks, subject, time };
}

const LIKING = /\b(?:like|love|enjoy|hate|fear|miss|dislike|adore|prefer|think (?:of|about)|feel|mind|care (?:for|about)|afraid|scared|happy|sad|proud|sorry|glad|fond|tired of|bored)\b/;
const JUDGING = /\b(?:good|bad|nice|beautiful|pretty|ugly|hard|easy|fun|scary|dangerous|boring|important|worth|kind|safe|great|terrible|awful|wonderful|lovely|difficult|painful)\b/;

/** Which side of a matter the sentence asks for. */
export function facetOf(s: Shaped): Facet {
  const t = s.words.join(' ');
  switch (s.form) {
    // "Why is the sky blue?" wants to know how it comes about, "Why do you fish?" what somebody has in mind.
    case 'why': return s.words.length > 3 && s.subject === '' && !/\b(?:people|they|we|everyone|anyone|someone)\b/.test(t) ? 'how' : 'why';
    case 'where': case 'when': case 'who': case 'much': case 'if': case 'more': return s.form;
    case 'about': return 'what';
    case 'how':
      if (/^how (?:do|does|did|would|is|was|are|were) (?:you|it|that|they|life|things)\b.*\b(?:feel|like)\b/.test(t) || /^how (?:was|is|are|were) (?:it|that|the|your)\b/.test(t)) return 'feel';
      return 'how';
    case 'what':
      if (/^what (?:do|does|did) (?:you|<x>|people|they) (?:think|feel|make)\b/.test(t) || /\bfeel(?:s)? like\b/.test(t) || /^what is it like\b/.test(t)) return 'feel';
      if (/^what (?:do|does) (?:you|<x>) (?:like|love|hate|fear|enjoy) (?:about|in|so much about)\b/.test(t)) return 'why';
      if (/^what (?:will|shall)\b|^what (?:is|are) (?:you |<x> |they )?going to\b|\bnext\b/.test(t)) return 'next';
      if (/\bif\b/.test(t)) return 'if';
      return 'what';
    case 'yesno':
      if (/^(?:will|shall)\b|\bgoing to\b/.test(t)) return 'next';
      if (/^would\b/.test(t)) return 'if';
      if (LIKING.test(t) || JUDGING.test(t)) return 'feel';
      return 'is';
    default: return 'what';
  }
}
