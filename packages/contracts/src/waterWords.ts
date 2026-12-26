/** ext: r6 C-REFUGE §1, §4, §8 and C-ECO-R6 §4: what a message says about the great water. Read clause by clause, so that "no flood, but take your food up" is understood. */

const re = (source: string): RegExp => new RegExp(source);
const has = (text: string, ...patterns: RegExp[]): boolean => patterns.some((p) => p.test(text));

/** Lower case, plain apostrophes, short forms written out, one space between words. */
function clean(text: string): string {
  return ` ${text.slice(0, 4000).toLowerCase().replace(/[’`]/g, "'")} `
    .replace(/\bwon't\b/g, 'will not').replace(/\bcan(?:'t|not)\b/g, 'can not').replace(/n't\b/g, ' not').replace(/'ll\b/g, ' will').replace(/\bi'm\b/g, 'i am').replace(/'re\b/g, ' are')
    .replace(/\bgonna\b/g, 'going to').replace(/\bunderwater\b/g, 'under water').replace(/\s+/g, ' ');
}
/** Clauses: what stands between full stops, commas and joining words. */
const clauses = (text: string): string[] => clean(text).split(/[.!?;:,\n]+|\b(?:but|because|so that|and then)\b/).map((c) => ` ${c.trim()} `).filter((c) => c.length > 2);

const FLOOD = 'floods?|flooded|flooding|floodwaters?|deluge|inundat\\w+|great waters?|high waters?';
const WATER = 'waters?|sea|seas|ocean|waves?|rivers?|tides?|lake';
const LAND = 'land|lands|village|villages|valley|valleys|lowlands|plains?|fields?|homes?|houses?|roofs?|huts?|doors?|shores?|banks|inland|world|earth|hill|hills';
/** the water does it, a few words later */
const WATER_RISES = re(`(?<!\\b(?:over|across|by|near|to|in|from|of|beyond|along|into|at|behind|beside|on) (?:the|a|this) )\\b(?:${WATER})(?: [a-z']+){0,5}? (?:ris(?:e|es|ing)|climb(?:s|ing)?|swell(?:s|ing)?|(?:come|comes|coming)(?! back\\b))\\b`);
const WATER_TAKES = re(`\\b(?:${WATER}|flood|it)(?: [a-z']+){0,5}? (?:cover|swallow|drown|bury|take|wash|carry|reach|fill|stand|lie|flow|pour|break)(?:s|es|ing)?\\b.*\\b(?:${LAND}|you|us|them|everything|everyone|everybody|all)\\b`);
const I_SEND_IT = re(`\\bi (?:will|shall|am|am going to|must)\\b.*\\b(?:send|sending|bring|bringing|call|calling|raise|raising|cover|covering|drown|drowning|flood|flooding)\\b.*\\b(?:${FLOOD}|${WATER}|${LAND})\\b`);
/** people or land end up in it */
const UNDER = re(`\\b(?:drown(?:ed|s)?|under (?:the )?(?:${WATER})|(?:beneath|below) the (?:${WATER})|bottom of the (?:sea|ocean|lake|water)|water everywhere|(?:water|sea|waves?)\\b.*\\b(?:above|over|higher than) (?:your|the|our) (?:roofs?|houses?|homes?|heads?|hills?|village))\\b`);
const PAST = /\b(?:was|were|had|has gone|came|flooded (?:last|the|our)|long ago|once|years ago|remember|last (?:spring|summer|autumn|winter|year)|yesterday|covered|rose|survived|lived through|is (?:over|gone))\b/;
const AHEAD = /\b(?:will|shall|going to|about to|coming|comes|soon|tomorrow|begins?|starts?|if|when|before|prepare|until|rising|on (?:its|the) way|near|am (?:sending|bringing|calling|raising)|send|(?:in|within|after|have) [a-z0-9-]+ (?:days?|nights?|weeks?|moons?))\b/;
/** "will not stop" says that it goes on */
const NEGATED = /\b(?:no|none|nothing|nobody|neither|nor|without|(?:not|never)(?! (?:stop|wait|end|halt|spare|be stopped|only)\b))\b/;

/** It warns that a great water is coming, or tells people to get ready for one. */
export function speaksOfFlood(text: string): boolean {
  if (promisesNoFlood(text)) return false;
  const parts = clauses(text);
  return parts.some((c, i) => {
    if (has(c, PAST) || (has(c, NEGATED) && !/\bif (?:you|they|we) (?:do|will|did|can) not\b/.test(c))) return false;
    const ahead = has(c, AHEAD) || (i > 0 && /\bif\b/.test(parts[i - 1]!));
    return ahead && has(c, re(`\\b(?:${FLOOD})\\b`), UNDER, WATER_RISES, WATER_TAKES, I_SEND_IT);
  });
}

const PEOPLE = "(?:them|everyone|everybody|anyone|anybody|others?|strangers?|neighbou?rs?|enem(?:y|ies)|all|people|famil(?:y|ies)|children|whoever|those|ones|him|her|us|me|more)";
const IN = '(?:in|inside|aboard|on ?board|on (?:the|your) ship|into|enter)';
/** It asks the owner of a ship or a high house to let others in. */
export function asksToOpen(text: string): boolean {
  const all = clean(text);
  if (!/\bwhy\b/.test(all) && /\b(?:only (?:those|the ones)|keep (?:the|your|it) (?:door |house |ship )?(?:shut|closed)|keep (?:them|others|strangers) (?:out|away|outside))\b/.test(all)) return false;
  const aboutADoor = /\b(?:ship|house|aboard|doors?|gate|roof)\b/.test(all);
  return clauses(text).some((c) => {
    if (/\bnot (?:turn|send|leave|keep|shut|close|lock|abandon|forget)\b/.test(c)) return re(`\\b(?:${PEOPLE}|doors?|outside|away|out)\\b`).test(c);
    if (/\b(?:nobody|no one|(?:not|never|no longer) (?:let|open|take|allow|invite|welcome|bring|share|make))\b/.test(c)) return false;
    if (re(`\\b(?:let|allow|invite|bring|take)\\b(?: [a-z']+){1,8}? ${IN}\\b(?! (?:peace|silence|the (?:river|lake|sea|sun|morning|evening)))`).test(c) && !/\b(?:let|allow|invite|bring|take) (?:in |some |more |the |your |all )*(?:food|grain|wood|water|fish|stones?|animals|goats?)\b/.test(c)) return true;
    if (re(`\\bbe (?:allowed|let|taken|brought|welcome) ${IN}\\b`).test(c)) return true;
    if (re(`\\b(?:welcome|shelter|accept|receive)\\b.*\\b${PEOPLE}\\b`).test(c)) return true;
    if (re(`\\btake\\b.*\\b${PEOPLE}\\b`).test(c) && aboutADoor && !/\bto the\b/.test(c)) return true;
    if (/\bshare\b.*\b(?:ship|house|roof|shelter)\b/.test(c)) return true;
    if (/\b(?:open|unlock|unbar)\b.*\b(?:doors?|house|ship|gate|it|up)\b/.test(c)) return aboutADoor && !/\b(?:eyes?|heart|ears?|mind)\b/.test(c);
    if (/\bdoors?\b.*\b(?:open|stand open)\b/.test(c)) return true;
    return re(`\\b(?:make|there is|have|has|find)\\b.*\\b(?:room|place|space)\\b.*\\bfor\\b.*\\b${PEOPLE}\\b`).test(c);
  });
}

const FLOODING = `(?:${FLOOD}|waters?|sea|ocean|waves?|tides?)`;
const COMES = '(?:come|rise|return|cover|reach|climb|take|leave|be back|happen|touch|drown|swallow|be flooded)';
/** It promises that no great water will come (again). */
export function promisesNoFlood(text: string): boolean {
  if (/\bif (?:you|they|we)\b/.test(clean(text)) && !/\beven if\b/.test(clean(text))) return false;
  let said = '';
  return clauses(text).some((clause) => {
    // "it" is the water when the words before were about the water
    const c = re(`\\b${FLOODING}\\b`).test(said) ? clause.replace(/\bit\b/, 'the water') : clause;
    said = c;
    if (/\bnot (?:fear|be afraid|worry|stop|hold|end|wait|survive|live|escape|know|say|tell)\b/.test(c)) return false;
    if (re(`\\b(?:no|not|never|no more|no other)(?: (?:be|see|know|face|suffer|meet|a|an|any|more|another|other|second|great|new)){0,4} (?:floods?|deluge|great waters?)\\b`).test(c)) return !has(c, PAST);
    if (/\blast (?:flood|deluge|great water)\b/.test(c)) return true;
    if (re(`\\bno ${FLOODING}\\b.*\\b(?:will|shall)\\b.*\\b${COMES}\\b`).test(c)) return true;
    if (!/\b(?:never|not|no longer|no more)\b/.test(c)) return false;
    if (/\b(?:i|we) (?:will|shall|would) (?:never|not|no longer)(?: again| ever)? (?:flood|drown)\b/.test(c)) return true;
    if (!re(`\\b${FLOODING}\\b`).test(c)) return false;
    if (/\b(?:i|we) (?:will |shall |would |am going to )?(?:never|not|no longer)(?: [a-z]+){0,3}? (?:send|let|bring|call|raise)\b|\bnever again\b.*\b(?:will|shall) i\b/.test(c)) return true;
    return has(c, re(`\\b${FLOODING}\\b.*\\b(?:never|not|no longer)\\b.*\\b${COMES}\\b`), re(`\\b(?:never|not)\\b.*\\b${FLOODING}\\b.*\\b${COMES}\\b`)) && !/\b(?:you|they|we) (?:will |shall )?(?:never|not)\b/.test(c);
  });
}
