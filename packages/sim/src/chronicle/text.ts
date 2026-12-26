import type { Discovery } from '@qh/contracts';
import type { EraEvent } from '../era/events.js';

/** One event as it rides in a CHRONICLE payload and the template read it. */
export interface ChronicleEventView {
  type: string;
  year: number;
  text: string;
  /** ext: r5 C-HISTORY — evidence that makes the event traceable */
  eventId?: number;
  /** r5: for the Eco chronicle: the kind of the history record, when it was, and whose it is. An AI does not see these three. */
  kind?: string;
  tick?: number;
  people?: string;
  who?: string[];
  where?: string;
  witnesses?: number;
  cause?: string;
  consequences?: string[];
  beliefEffects?: string[];
  relationshipEffects?: string[];
}

const DISCOVERY_WORDS: Partial<Record<Discovery, string>> = {
  FIRE: 'fire',
  SHELTER: 'shelter',
  COOKING: 'cooking',
  STONE_TOOLS: 'stone tools',
  SPEAR: 'the spear',
  FISHING: 'fishing',
  BASKETRY: 'basketry',
  FARMING: 'farming',
  HUT: 'huts',
  POTTERY: 'pottery',
  DOMESTICATION: 'herding',
  CARVING: 'carving',
  RAFT: 'the raft',
  COUNTING: 'counting',
  MEDICINE: 'medicine',
  ASTRONOMY: 'astronomy',
  WRITING: 'writing',
  WEAVING: 'weaving',
  MASONRY: 'masonry',
  TOMBS: 'tombs',
};

export function discoveryWords(discovery: Discovery): string {
  return DISCOVERY_WORDS[discovery] ?? discovery.toLowerCase().replaceAll('_', ' ');
}

/** Plain, concrete English for one era event (the chronicle's raw material). */
export function eraEventText(ev: EraEvent, nameOf: (peopleId: number) => string): string {
  switch (ev.type) {
    case 'drought':
      return `a drought held the land for ${ev.days} days`;
    case 'famine':
      return `food ran short among ${nameOf(ev.peopleId)}`;
    case 'epidemic':
      return `a sickness passed through ${nameOf(ev.peopleId)}`;
    case 'split':
      return `${nameOf(ev.peopleId)} parted from ${nameOf(ev.parentId)} and ${ev.count} people went with it`;
    case 'merge':
      return `the remnant of ${nameOf(ev.peopleId)} joined ${nameOf(ev.intoId)}`;
    case 'extinct':
      return `${nameOf(ev.peopleId)} was seen no more`;
    case 'idol':
      return `${nameOf(ev.peopleId)} carved its first idol`;
    case 'cult':
      return `a new cult arose among ${nameOf(ev.peopleId)}`;
    case 'temple':
      return `${nameOf(ev.peopleId)} raised a temple`;
    case 'prophet':
      return `a prophet spoke among ${nameOf(ev.peopleId)}`;
    case 'settlement':
      return `${nameOf(ev.peopleId)} founded a new settlement`;
    case 'technology':
      return `${nameOf(ev.peopleId)} learned ${discoveryWords(ev.discovery)}`;
    case 'awareness':
      return `${ev.count} of ${nameOf(ev.peopleId)} came to see the pattern`;
    case 'notable_death':
      return ev.messenger
        ? `${ev.name}, the messenger, died`
        : `${ev.name}, a notable of ${nameOf(ev.peopleId)}, died`;
  }
}

/** Renders event views for the P-CHRONICLE prompt ("Year N: text" lines), with their real evidence. */
export function chronicleEventsText(events: readonly ChronicleEventView[]): string {
  return events
    .map((e) => {
      const evidence: string[] = [];
      if (e.who && e.who.length > 0) evidence.push(`who: ${e.who.join(', ')}`);
      if (e.where) evidence.push(`where: ${e.where}`);
      if (e.cause) evidence.push(`cause: ${e.cause}`);
      if (e.witnesses !== undefined && e.witnesses > 0) evidence.push(`witnesses: ${e.witnesses}`);
      if (e.consequences && e.consequences.length > 0) evidence.push(`effects: ${e.consequences.join('; ')}`);
      if (e.beliefEffects && e.beliefEffects.length > 0) evidence.push(`belief: ${e.beliefEffects.join('; ')}`);
      if (e.relationshipEffects && e.relationshipEffects.length > 0) evidence.push(`relationships: ${e.relationshipEffects.join('; ')}`);
      return `Year ${e.year}: ${e.text}${evidence.length > 0 ? ` [${evidence.join(' | ')}]` : ''}`;
    })
    .join('\n');
}
