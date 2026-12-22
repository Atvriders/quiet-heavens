import type { Discovery, PersonContext } from '@qh/contracts';

/**
 * C-ECO-R4 §7: words that only make sense once somebody has worked out how. A line that uses one is said only by people
 * whose village knows one of the discoveries beside it. Wild things (grain, wild goats, "find shelter") need nothing.
 */
const WORDS: ReadonlyArray<readonly [readonly Discovery[], RegExp]> = [
  [['FIRE'], /\b(?:fires?|firewood|firelight|fireside|coals?|embers?|flames?|hearths?|smok(?:e|es|ed|y)|ashes|torch(?:es)?|kindling)\b/i],
  [['COOKING'], /\b(?:cook(?:s|ed|ing)?|roast(?:s|ed|ing)?|bak(?:e|ed|ing)|stews?|porridge|bread|boil(?:s|ed|ing)?|broth|soup)\b/i],
  [['SHELTER', 'HUT'], /\b(?:roofs?|huts?|houses?|dwellings?|doors?|doorways?|walls?|beams?|lean-?tos?|(?:a|the|my|our|your|their|new) shelters?)\b/i],
  [['FISHING'], /\b(?:nets?|fishing|fish traps?|hooks?)\b/i],
  [['FISHING', 'SPEAR', 'BASKETRY'], /\bfish\b/i],
  [['SPEAR'], /\b(?:spears?|hunt(?:s|ers?|ing)?)\b/i],
  [['STONE_TOOLS'], /\b(?:knife|knives|axes?|blades?)\b/i],
  [['STONE_TOOLS', 'SPEAR', 'BASKETRY'], /\btools?\b/i],
  [['BASKETRY'], /\bbaskets?\b/i],
  [['FARMING'], /\b(?:fields?|harvests?|crops?|sow(?:s|ed|ing)?|plough\w*|new seed)\b/i],
  [['POTTERY'], /\b(?:pots?|bowls?|jars?|jugs?|granar(?:y|ies))\b/i],
  [['DOMESTICATION'], /(?<!\bwild )\bgoats?\b|\b(?:milk(?:s|ed|ing)?|pens?|herding|flocks?)\b/i],
  [['CARVING'], /\b(?:carv(?:e|es|ed|ers?|ings?)|idols?|figures?|shrines?)\b/i],
  [['RAFT'], /\b(?:rafts?|boats?)\b/i],
  [['WEAVING'], /\b(?:cloaks?|cloth|weav(?:e|es|ing)|woven|loom)\b/i],
  [['WRITING'], /\b(?:writ(?:e|es|ing|ten)|wrote|tablets?|scribes?|inscriptions?)\b/i],
  [['MASONRY'], /\b(?:temples?|priests?|steles?)\b/i],
  [['TOMBS'], /\btombs?\b/i],
  [['COUNTING'], /\btall(?:y|ies)\b/i],
];

/** Each entry is a list of discoveries of which one is enough. An empty list: anybody can say it. */
export function needsOf(text: string): ReadonlyArray<readonly Discovery[]> {
  return WORDS.filter(([, words]) => words.test(text)).map(([any]) => any);
}

export function canSpeakOf(needs: ReadonlyArray<readonly Discovery[]>, known: ReadonlySet<string>): boolean {
  return needs.every((any) => any.some((d) => known.has(d)));
}

/** What a text talks about, somebody has seen or been told of: an event, a message from above, the things close by. */
export function namedIn(...texts: string[]): ReadonlySet<string> {
  return new Set(texts.flatMap((t) => needsOf(t)).flat());
}

/** Undefined for a request without `peopleKnowledge` (one made before this rule): then every line may be said. */
export function knownTo(person: PersonContext | null, named: ReadonlySet<string>): ReadonlySet<string> | undefined {
  if (!person?.peopleKnowledge) return undefined;
  return new Set<string>([...person.knowledge, ...person.peopleKnowledge, ...named]);
}
