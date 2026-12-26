import type { Discovery } from './culture.js';
import type { SimEvent } from './events.js';
import type { DeathCause } from './human.js';
import type { Settings } from './settings.js';
import type { SpeedIndex } from './time.js';

// ext: r4 C-AUTOPAUSE

export type PauseTrigger = keyof Settings['ui']['autoPause'];

/** Why the world is paused, when it paused itself. */
export interface PauseNews {
  trigger: PauseTrigger;
  tick: number;
  /** who it is about */
  humanId: number | null;
  /** the prayer to open, when that is what it is about */
  prayerId: number | null;
  /** one sentence for the player: "Ash prayed to you." */
  text: string;
  /** the speed to go on at */
  resumeSpeed: SpeedIndex;
}

/** "Ash …" */
export const DEATH_NEWS: Record<DeathCause, string> = {
  starvation: 'has died of hunger',
  dehydration: 'has died of thirst',
  exposure: 'has died of the cold',
  injury: 'has died of an injury',
  illness: 'has died of an illness',
  old_age: 'has died of old age',
  violence: 'was killed',
  drowning: 'has drowned',
};

/** "Ash has worked out how to …" */
export const DISCOVERY_NEWS: Record<Discovery, string> = {
  FIRE: 'make fire',
  SHELTER: 'build a shelter',
  COOKING: 'cook food',
  STONE_TOOLS: 'make tools from stone',
  SPEAR: 'make a spear',
  FISHING: 'catch fish',
  BASKETRY: 'weave baskets',
  FARMING: 'grow grain',
  HUT: 'build a hut',
  POTTERY: 'make pots from clay',
  DOMESTICATION: 'keep animals',
  CARVING: 'carve figures',
  RAFT: 'build a raft',
  COUNTING: 'count with marks',
  MEDICINE: 'heal with herbs',
  ASTRONOMY: 'read the stars',
  WRITING: 'write',
  WEAVING: 'weave cloth',
  MASONRY: 'build with cut stone',
  TOMBS: 'build a tomb for the dead',
};

/** One plain sentence about an event, with names; null for events that are not news. The server's pauses and the page's notices both use it. */
export function newsText(ev: SimEvent, nameOf: (humanId: number) => string): string | null {
  switch (ev.type) {
    case 'prayer':
      return ev.to === 'creator' ? `${nameOf(ev.humanId)} prayed to you.` : null;
    case 'human.born':
      return `A child was born to ${nameOf(ev.motherId)}${ev.fatherId === null ? '' : ` and ${nameOf(ev.fatherId)}`}.`;
    case 'human.died':
      return `${nameOf(ev.humanId)} ${DEATH_NEWS[ev.cause]}.`;
    case 'human.discovered':
      return `${nameOf(ev.humanId)} has worked out how to ${DISCOVERY_NEWS[ev.discovery]}.`;
    case 'whisper':
      return ev.perceived ? `${nameOf(ev.targetId)} heard a whisper from the Murmur.` : null;
    case 'people.founded':
      return ev.parentId === null || ev.leaderId === null ? null : `${nameOf(ev.leaderId)} has led ${ev.memberIds.length} people away to live on their own.`;
    case 'follower.changed':
      return ev.status === 'follower' ? `${nameOf(ev.humanId)} now follows your messenger.` : null;
    case 'awareness.changed':
      if (ev.level === 0) return null;
      return `${nameOf(ev.humanId)} ${['has noticed the same sign in the world and wonders about it', 'thinks the sign in the world means something', 'believes that someone made the world'][ev.level - 1]}.`;
    // ext: r6 C-FLOOD
    case 'flood.phase':
      return { waiting: null, rising: 'The sea has begun to climb over the land.', high: 'The great water is at its highest.', falling: 'The great water is going back.' }[ev.phase];
    case 'flood.over':
      return `The great water has gone.${ev.lost === 0 ? ' Nobody was lost.' : ` It took ${ev.lost === 1 ? 'one life' : `${ev.lost} lives`}.`}`;
    case 'refuge.turned_away':
      return `${nameOf(ev.ownerId)} sent ${nameOf(ev.humanId)} away from the door.`;
    default:
      return null;
  }
}
