import type { Facet } from '@qh/contracts';
import { wordsOf } from '../nlu/intent.js';
import { traitIn } from './words.js';

/** C-MATTERS: questions that compare: "Who is the bravest of you?", "Are you older than Bay?", "The sea or the mountains?" */

/** What somebody can be good at: the simulation's name for it, how it is said after "the best at", and the words that ask for it. */
const SKILLS: ReadonlyArray<readonly [skill: string, said: string, words: string]> = [
  ['hunting', 'hunting', 'hunter hunters hunting hunt hunts'], ['fishing', 'fishing', 'fisher fisherman fisherwoman fishers fishing fish fishes'], ['gathering food', 'finding food', 'gatherer gathering forager foraging gathers'],
  ['building', 'building', 'builder builders building build builds'], ['crafting', 'making things', 'crafter craftsman craftswoman toolmaker crafting tools tool'], ['growing grain', 'growing grain', 'farmer farming gardener farmers'],
  ['carving', 'carving', 'carver carving carves carve'], ['healing the sick', 'healing', 'healer healing heal heals'], ['speaking for my people', 'speaking', 'speaker talker speaking'],
];
const skillIn = (words: readonly string[]): { what: string; said: string } | null => {
  for (const [what, said, list] of SKILLS) if (words.some((w) => list.split(' ').includes(w))) return { what, said };
  return null;
};

/** What is asked for: a trait ("-courage" is the lack of it), a skill, "age", or null for what nobody here has measured; and how it is said. */
export interface Grade { what: string | null; words: string }

const NO_GRADE = new Set('forest rest guest honest interest harvest nest west east chest quest test modest request protest latest least most feast beast crest pest vest arrest contest breast priest'.split(' '));
/** What people compare although nobody has measured it. */
const UNMEASURED = new Set('tall short fast slow big small pretty beautiful handsome ugly rich poor happy sad lucky unlucky fat thin heavy light loved hated important powerful famous popular dangerous interesting special holy pious faithful loyal honest angry strange weird'.split(' '));
const opposite = (trait: string): string => (trait.startsWith('-') ? trait.slice(1) : `-${trait}`);
/** "bravest" -> "brave", "laziest" -> "lazy", "biggest" -> "big" */
function plainOf(word: string, ending: 'er' | 'est'): string[] {
  if (!word.endsWith(ending) || word.length < ending.length + 3) return [];
  const stem = word.slice(0, -ending.length);
  return [stem, `${stem}e`, stem.replace(/i$/, 'y'), stem.replace(/([a-z])\1$/, '$1')];
}
const adjective = (candidates: readonly string[]): string | null => candidates.find((w) => traitIn([w]) !== null || UNMEASURED.has(w)) ?? null;
const lineOf = (text: string): string[] => wordsOf(text).words;

/** What somebody does the most: "Who works the hardest?" */
const DOES_MOST: ReadonlyArray<readonly [RegExp, Grade]> = [
  [/\bworks? (?:the )?(?:hardest|most)\b/, { what: 'diligence', words: 'the hardest worker' }], [/\bworks? (?:the )?least\b/, { what: '-diligence', words: 'the laziest of us' }],
  [/\btalks? (?:the )?(?:most|loudest)\b/, { what: 'sociability', words: 'the one who talks the most' }], [/\btalks? (?:the )?least\b/, { what: '-sociability', words: 'the quietest of us' }],
  [/\bworr(?:y|ies) (?:the )?most\b/, { what: 'anxiety', words: 'the one who worries the most' }],
];
/** "Who is the bravest of you?" -> courage; "the best hunter" -> hunting; "the tallest" -> nothing anybody has measured */
export function superlativeIn(text: string): Grade | null {
  const words = lineOf(text);
  const does = DOES_MOST.find(([re]) => re.test(words.join(' ')));
  if (does) return does[1];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w === 'most' || w === 'least') {
      const next = words[i + 1] ?? '';
      const trait = traitIn(words.slice(i + 1, i + 3))?.trait;
      if (trait) return { what: w === 'least' ? opposite(trait) : trait, words: `the ${w} ${next} of us` };
      if (UNMEASURED.has(next)) return { what: null, words: `the ${w} ${next} of us` };
      continue;
    }
    if (w === 'best' || w === 'worst') {
      const skill = skillIn(words.slice(i + 1, i + 5)) ?? skillIn(words.slice(Math.max(0, i - 2), i));
      if (skill) return w === 'best' ? { what: skill.what, words: `the best at ${skill.said}` } : { what: null, words: `the worst at ${skill.said}` };
      const thing = /^(?:at|in|with)$/.test(words[i + 1] ?? '') ? words[i + 2] : /^(?:cook|singer|dancer|swimmer|climber|runner|liar|teacher|storyteller|fighter|mother|father|parent)$/.exec(words[i + 1] ?? '')?.[0];
      if (thing) return { what: null, words: /^(?:at|in|with)$/.test(words[i + 1]!) ? `the ${w} at ${thing}` : `the ${w} ${thing}` };
      return { what: w === 'best' ? 'empathy' : '-empathy', words: `the ${w} of us` };
    }
    if (!w.endsWith('est') || NO_GRADE.has(w)) continue;
    const plain = adjective(plainOf(w, 'est'));
    if (/^(?:old|eld|young)est$/.test(w)) return { what: w === 'youngest' ? '-age' : 'age', words: `the ${w} of us` };
    return { what: plain ? traitIn([plain])?.trait ?? null : null, words: `the ${w} of us` };
  }
  return null;
}

/** "Who is good at building?", "Who would you ask if you needed a hunter?": the same without a word for the first of all. */
export function gradeAnyway(text: string): Grade | null {
  const words = lineOf(text);
  const skill = skillIn(words);
  if (skill) return { what: skill.what, words: `the best at ${skill.said}` };
  const trait = traitIn(words);
  return trait ? { what: trait.trait, words: `the most ${trait.word} of us` } : null;
}

/** "Are you braver than Bay?" -> courage; "a better hunter" -> hunting; "older" -> age */
export function comparativeIn(text: string): Grade | null {
  const words = lineOf(text);
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w === 'more' || w === 'less') {
      const next = words[i + 1] ?? '';
      const trait = traitIn(words.slice(i + 1, i + 3))?.trait;
      if (trait) return { what: w === 'less' ? opposite(trait) : trait, words: `${w} ${next}` };
      if (UNMEASURED.has(next)) return { what: null, words: `${w} ${next}` };
      continue;
    }
    if (w === 'better' || w === 'worse') {
      const skill = skillIn(words.slice(i + 1, i + 5)) ?? skillIn(words.slice(Math.max(0, i - 2), i));
      if (skill) return { what: w === 'better' ? skill.what : `-${skill.what}`, words: `${w} at ${skill.said}` };
      return { what: w === 'better' ? 'empathy' : '-empathy', words: w };
    }
    if (/^(?:old|eld|young)er$/.test(w)) return { what: w === 'younger' ? '-age' : 'age', words: w === 'elder' ? 'older' : w };
    const plain = adjective(plainOf(w, 'er'));
    if (plain) return { what: traitIn([plain])?.trait ?? null, words: w };
  }
  return null;
}

// ---- this or that ---------------------------------------------------------------------------------------------------

const CUE = /\b(?:prefer|rather|choose|pick|favou?rite|which (?:is|one|of|do|would)|(?:like|love|enjoy|want|better)\b.* (?:more|most|better|best)|(?:more|better|best|most)(?=[,:]| (?:to you|for you)\b))/i;
/** What stands before the first of the two things. */
const LEAD = /^.*\b(?:prefer|rather|choose|pick|take|like|love|enjoy|want|better|more|best|most|favou?rite|between|one|to you|for you)\b[,:]?\s+(?:to\s+)?(?:be\s+|have\s+|eat\s+|live in\s+|live by\s+)?/i;
const START = /^(?:(?:and|so|ok|okay|hey|well|then|tell me|is|are|was|were|what about|how about|either|would you|do you)\b[,:]?\s+)+/i;
const END = /\s+(?:more|better|most|best|the most|the best|instead|first|for you|to you|if you (?:could|can|had to|have to|must) (?:choose|pick)|right now|today)$/i;
/** "Yes or no?", "Are you coming or not?" offer nothing to choose. */
const NO_CHOICE = /^(?:not|no|yes|else|something(?: else)?|anything(?: else)?|nothing|whatever|what|less|so|two|later|wrong|false|true|right|never|i|you|me|it|both|neither|dead|alive)$/i;
/** Things that nobody should have to choose. */
export const TOO_HARD = /\b(?:die|dead|death|kill|killed|murder|starve|drown|drowned|burn|lose|losing|suffer|torture|be hurt|be eaten|let .+ die)\b/i;

/** "What do you like more, the sun or the moon?" -> ["the sun", "the moon"]; null when it offers nothing to choose from. */
export function choiceIn(text: string): string[] | null {
  const plain = text.replace(/[\u2018\u2019]/g, "'").replace(/[?!.…\s]+$/, '').replace(/^[\s"'“]+/, '');
  const at = plain.toLowerCase().lastIndexOf(' or ');
  if (at < 0) return null;
  const cue = CUE.test(plain);
  const strip = (s: string): string => { let out = s.trim(); for (let last = ''; last !== out;) { last = out; out = out.replace(END, '').replace(/[,;:]+$/, '').trim(); } return out; };
  let left = plain.slice(0, at);
  if (cue) left = left.replace(LEAD, '');
  left = strip(left.replace(START, ''));
  const options = [...left.split(/\s*,\s*/), strip(plain.slice(at + 4))].map((o) => o.replace(/^(?:either|the one with|and|or|to|be)\s+/i, '').trim()).filter(Boolean);
  if (options.length < 2 || options.length > 5 || options.some((o) => o.split(/\s+/).length > 5 || NO_CHOICE.test(o))) return null;
  // Without a word that asks for a choice it has to be nothing but the things: "Sea or mountains?"
  if (!cue && (plain.split(/\s+/).length > 7 || /^(?:do|does|did|are|is|was|were|have|has|had|can|could|will|would|should|who|what|where|when|why|how|which|if|you|i|we|they|he|she|it)\b/i.test(plain))) return null;
  const shout = plain === plain.toUpperCase();
  return options.map((o) => (shout ? o.toLowerCase() : /^(?:I|I'[a-z]+)\b/.test(o) ? o : o.charAt(0).toLowerCase() + o.slice(1)));
}

// ---- the way to something -------------------------------------------------------------------------------------------

/** Things of the land that have no matter of their own, by the words for them: what the facts call it, and what people call it. */
const LAND: ReadonlyArray<readonly [words: string, thing: string, said: string]> = [
  ['lake pond', 'lake', 'the lake'], ['marsh swamp bog', 'marsh', 'the marsh'], ['desert', 'dry', 'the dry land'], ['clay', 'clay', 'clay'], ['reed reeds', 'reeds', 'reeds'], ['grain wheat', 'grain', 'wild grain'],
  ['root roots', 'roots', 'roots'], ['flint', 'stone', 'flint'], ['wood timber logs log firewood', 'wood', 'wood'], ['springs source well', 'spring', 'the spring'], ['cave caves cavern', 'cave', 'the cave'],
];
/** What the facts know a matter of the world by; the nearest one of several is told. */
export const AROUND: Readonly<Record<string, readonly string[]>> = {
  'world.sea': ['sea'], 'world.river': ['river'], 'world.water': ['river', 'lake', 'spring'], 'world.forest': ['forest'], 'world.mountain': ['mountain'], 'world.cave': ['cave'], 'world.stone': ['stone'], 'world.fruit': ['fruit'],
  'world.fish': ['fish'], 'world.deer': ['deer'], 'world.goats': ['goat'], 'world.wolves': ['wolf'], 'world.animals': ['deer', 'goat'], 'world.bread': ['fruit', 'roots', 'grain', 'fish'],
};
/** The thing of the land that a sentence names: "Where is the lake?" */
export function landIn(text: string): { thing: string; said: string } | null {
  const words = new Set(lineOf(text));
  const row = LAND.find(([list]) => list.split(' ').some((w) => words.has(w)));
  return row ? { thing: row[1], said: row[2] } : null;
}
/** "How far is the sea?", "Is there a river near here?", "How do I get to the forest?": all of it asks where. */
const THE_WAY = /\b(?:far|near ?by|nearby|near (?:here|you|us|your)|close (?:by|to)|closest|nearest|which way|direction|get to|way to|reach|(?:can|do|could|would) (?:i|we|you|one) find)\b/i;
const THE_NEAREST = /\b(?:closest|nearest|which way|direction)\b/i;
export const asksTheWay = ({ facet, text }: { facet: Facet; text: string }): boolean => (facet === 'much' || facet === 'how' || facet === 'is' ? THE_WAY.test(text) : facet === 'what' && THE_NEAREST.test(text));
