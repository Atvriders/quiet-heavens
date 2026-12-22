import { clipText } from '@qh/contracts';
/**
 * The Eco compiler (C-COVENANT): a deterministic reading of a commandment.
 *
 * "do not|don't|never <verb> <object>" → FORBID, "always|every <period> <verb>"
 * → REQUIRE. Objects resolve against landmark names and kinds, resources, items
 * and roles; anything unrecognised is kept as a story with `checkable: false`,
 * because a rule nobody can check must not move anyone's faith.
 */

export interface CompiledRule {
  mode: 'FORBID' | 'REQUIRE';
  action: string;
  target: {
    kind: 'landmark' | 'resource' | 'item' | 'human' | 'deity' | 'any';
    id: string | null;
    resource: string | null;
    item: string | null;
    role: string | null;
  };
  when: {
    season: 'spring' | 'summer' | 'autumn' | 'winter' | null;
    everyNthDay: number | null;
    timeOfDay: 'day' | 'night' | null;
  } | null;
  frequency: { perDays: number; min: number } | null;
  text: string;
  checkable: boolean;
  confidence: number;
}

export interface CompiledCommandment {
  rules: CompiledRule[];
  notes: string;
}

const ANY = (): CompiledRule['target'] => ({
  kind: 'any',
  id: null,
  resource: null,
  item: null,
  role: null,
});

const LANDMARK = (id: string): CompiledRule['target'] => ({
  kind: 'landmark',
  id,
  resource: null,
  item: null,
  role: null,
});

const HUMAN = (role: string | null): CompiledRule['target'] => ({
  kind: 'human',
  id: null,
  resource: null,
  item: null,
  role,
});

const DEITY = (): CompiledRule['target'] => ({
  kind: 'deity',
  id: null,
  resource: null,
  item: null,
  role: null,
});

const ITEM = (item: string): CompiledRule['target'] => ({
  kind: 'item',
  id: null,
  resource: item,
  item,
  role: null,
});

const ROLES = ['stranger', 'friend', 'partner', 'parent', 'child', 'elder', 'rival', 'neighbour'];
const ITEMS = ['fruit', 'meat', 'fish', 'grain', 'berry', 'stone', 'wood', 'water'];

interface VerbHit {
  action: string;
  target: CompiledRule['target'];
  checkable: boolean;
}

/** The first verb phrase that carries a covenant action, if any. */
function readVerb(sentence: string, landmarks: Array<{ id: string; name: string }>): VerbHit | null {
  const landmarkIn = (): string | null => {
    for (const l of landmarks) {
      const words = l.name.toLowerCase().split(/\s+/).filter((w) => w !== 'the');
      if (words.some((w) => w.length > 3 && sentence.includes(w))) return l.id;
    }
    // landmarks are unique per kind, so the kind name itself may be spoken
    for (const l of landmarks) {
      const kindWords = l.id.split('_');
      if (kindWords.some((w) => w.length > 3 && sentence.includes(w))) return l.id;
    }
    return null;
  };
  const itemIn = (): string | null => ITEMS.find((i) => sentence.includes(i)) ?? null;
  const roleIn = (): string | null => ROLES.find((r) => sentence.includes(r)) ?? null;

  if (/\b(eat|taste|pick|harvest)\b/.test(sentence)) {
    const id = landmarkIn();
    if (id) return { action: 'EAT_FROM', target: LANDMARK(id), checkable: true };
    const item = itemIn();
    if (item) return { action: 'EAT_FROM', target: ITEM(item), checkable: true };
    return { action: 'EAT', target: ANY(), checkable: true };
  }
  if (/\b(kill|murder|slay)\b/.test(sentence)) {
    const role = roleIn();
    return { action: 'KILL', target: HUMAN(role), checkable: true };
  }
  if (/\b(harm|hurt|strike|hit|beat|fight)\b/.test(sentence)) {
    const role = roleIn();
    return { action: 'HARM', target: HUMAN(role), checkable: true };
  }
  if (/\b(worship|bow|kneel|serve)\b/.test(sentence)) {
    return { action: 'WORSHIP_OTHER', target: DEITY(), checkable: true };
  }
  if (/\b(lie|deceive|cheat|swear falsely)\b/.test(sentence)) {
    // No action matcher exists for a lie, so a lying rule can never be checked.
    return { action: 'LIE', target: HUMAN(roleIn()), checkable: false };
  }
  if (/\b(work|labour|labor|toil)\b/.test(sentence)) {
    return { action: 'WORK', target: ANY(), checkable: true };
  }
  if (/\b(pray|praise|thank|sing)\b/.test(sentence)) {
    return { action: 'PRAY', target: ANY(), checkable: true };
  }
  if (/\b(tell|retell|tell again)\b/.test(sentence)) {
    return { action: 'TELL_STORY', target: ANY(), checkable: true };
  }
  if (/\b(love|forgive|respect|honour|honor)\b/.test(sentence)) {
    return { action: 'HARM', target: HUMAN(roleIn()), checkable: false };
  }
  return null;
}

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;

export function compileCommandment(
  text: string,
  landmarks: Array<{ id: string; name: string }> = [],
): CompiledCommandment {
  const clean = text.trim().replace(/\s+/g, ' ');
  const lower = clean.toLowerCase();
  const sentence = ` ${lower} `;
  const forbid = /\b(do not|don't|dont|never|thou shalt not|you shall not|may not|must not)\b/.test(lower);
  const require = /\b(always|every|each|on every|thou shalt|you shall)\b/.test(lower);
  const mode: 'FORBID' | 'REQUIRE' = forbid ? 'FORBID' : require ? 'REQUIRE' : 'FORBID';
  const hit = readVerb(sentence, landmarks);
  const notes: string[] = [];
  if (!hit) {
    notes.push('No checkable deed was named.');
  }
  const nth = /\bevery\s+(\d{1,3})(?:st|nd|rd|th)?\s+day/.exec(lower);
  const season = SEASONS.find((s) => lower.includes(s)) ?? null;
  const night = /\b(night|dark|after sundown)\b/.test(lower);
  const day = /\b(day|daylight|sunrise)\b/.test(lower) && !night;
  const when =
    nth || season || night || day
      ? {
          season,
          everyNthDay: nth ? Math.max(2, Math.min(120, Number(nth[1]))) : null,
          timeOfDay: night ? ('night' as const) : day ? ('day' as const) : null,
        }
      : null;
  if (mode === 'REQUIRE' && nth) notes.push(`Counted every ${nth[1]} days.`);
  const rule: CompiledRule = {
    mode,
    action: hit?.action ?? 'PRAY',
    target: hit?.target ?? ANY(),
    when,
    frequency: null,
    text: clipText(clean, 160),
    // A REQUIRE rule without a recognised deed is not checkable either.
    checkable: Boolean(hit?.checkable) && (mode === 'FORBID' || Boolean(hit)),
    compiledBy: undefined as never,
    confidence: hit ? 0.7 : 0.2,
  } as CompiledRule;
  return {
    rules: [
      {
        mode: rule.mode,
        action: rule.action,
        target: rule.target,
        when: rule.when,
        frequency: rule.frequency,
        text: rule.text,
        checkable: rule.checkable,
        confidence: rule.confidence,
      },
    ],
    notes: notes.join(' '),
  };
}
