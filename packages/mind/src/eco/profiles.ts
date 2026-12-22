import { TRAITS, type PersonContext, type TraitName } from '@qh/contracts';

/** The words a temperament text uses for each trait: the simulation's ("very hardworking, rarely afraid") and the corpus's. */
const WORD: Record<TraitName, string> = {
  curiosity: 'curious',
  diligence: 'diligent|hardworking',
  sociability: 'sociable',
  empathy: 'gentle|kind',
  anxiety: 'anxious|afraid',
  pride: 'proud',
  courage: 'brave',
};

/**
 * C-ECO: the two strongest traits map to one of twelve profiles.
 * "Quiet" is the low-sociability, low-extremes case; "balanced" has no extreme.
 */
export function profileOf(person: PersonContext | null, traits?: Partial<Record<TraitName, number>>): string {
  const t: Partial<Record<TraitName, number>> = traits ?? {};
  if (traits === undefined && person) {
    // PersonContext carries the temperament as prose; use its words when present.
    const words = person.traitsText.toLowerCase();
    for (const trait of TRAITS) {
      const found = new RegExp(`(very |rarely )?\\b(?:${WORD[trait]})\\b`).exec(words);
      if (!found) continue;
      // The text names the most marked trait first, so of two that are "very", the first is the stronger.
      t[trait] = found[1] === 'rarely ' ? 0.2 : (found[1] === 'very ' ? 0.85 : 0.7) - found.index / 10_000;
    }
  }
  const ranked = TRAITS.map((trait) => ({ trait, value: t[trait] ?? 0.5 })).sort(
    (a, b) => b.value - a.value || TRAITS.indexOf(a.trait) - TRAITS.indexOf(b.trait),
  );
  const [first, second] = ranked;
  if (first!.value < 0.6) return (t.sociability ?? 0.5) <= 0.35 ? 'quiet' : 'balanced';
  const top = first!.trait;
  const secondTrait = second!.trait;
  const has = (a: TraitName, b?: TraitName) =>
    top === a && (b === undefined || secondTrait === b);
  if (has('curiosity', 'pride')) return 'curious_proud';
  if (has('curiosity')) return 'curious';
  if (has('empathy', 'anxiety')) return 'gentle_anxious';
  if (has('empathy')) return 'gentle';
  if (has('pride', 'courage')) return 'proud_brave';
  if (has('pride')) return 'proud';
  if (has('anxiety')) return 'anxious';
  if (has('sociability')) return 'sociable';
  if (has('diligence')) return 'diligent';
  return 'brave';
}

export const PROFILES = [
  'curious', 'curious_proud', 'gentle', 'gentle_anxious', 'proud', 'proud_brave',
  'anxious', 'sociable', 'diligent', 'brave', 'quiet', 'balanced',
] as const;

/** The four profile groups REACT coverage uses. */
export function profileGroup(profile: string): 'warm' | 'proud' | 'anxious' | 'steady' {
  if (['gentle', 'gentle_anxious', 'sociable'].includes(profile)) return 'warm';
  if (['proud', 'proud_brave', 'curious_proud'].includes(profile)) return 'proud';
  if (['anxious', 'quiet'].includes(profile)) return 'anxious';
  return 'steady';
}
