import type { Discovery } from '@qh/contracts';
import type { EraEvent } from '../era/events.js';

/** One event as it rides in a CHRONICLE payload and the template read it. */
export interface ChronicleEventView {
  type: string;
  year: number;
  text: string;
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
      return `${nameOf(ev.peopleId)} learned ${DISCOVERY_WORDS[ev.discovery] ?? ev.discovery.toLowerCase()}`;
    case 'awareness':
      return `${ev.count} of ${nameOf(ev.peopleId)} came to see the pattern`;
    case 'notable_death':
      return ev.messenger
        ? `${ev.name}, the messenger, died`
        : `${ev.name}, a notable of ${nameOf(ev.peopleId)}, died`;
  }
}

/** Renders event views for the P-CHRONICLE prompt ("Year N: text" lines). */
export function chronicleEventsText(events: readonly ChronicleEventView[]): string {
  return events.map((e) => `Year ${e.year}: ${e.text}`).join('\n');
}
