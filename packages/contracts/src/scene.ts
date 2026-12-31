// ext: r4 C-VIEW-R4: what a picture of the world needs beyond the lists in `hello` and `delta`.
// Nothing here decides anything. A page must also work without it.
import type { ItemKind } from './culture.js';
import type { SimEventType } from './events.js';

/** Beyond HumanView. */
export interface ScenePerson {
  id: number;
  /** 0–100, in steps of 10 */
  mood: number;
  /** mother, father */
  parents: [number | null, number | null];
  partnerId: number | null;
  householdId: number | null;
  /** who carries this child */
  carerId: number | null;
  /** the tile they are walking to, in map tiles like HumanView's x and y; null when they are not walking */
  target: [number, number] | null;
  /**
   * What they are doing it to: the id is the one in `hello`, `delta` or this message, or the landmark's on the map.
   * Null when they do nothing, or do it to nothing in particular.
   */
  aim: { kind: 'human' | 'node' | 'structure' | 'artifact'; id: number } | { kind: 'landmark'; id: string } | null;
  /** what they carry most of; null with empty hands */
  holding: ItemKind | null;
  ill: boolean;
  pregnant: boolean;
  servant: boolean;
}

export interface ScenePeople { id: number; name: string; /** degrees, 0–359 */ hue: number }

/** A plant, a stone or a place where food is found. */
export interface SceneNode {
  id: number; kind: string; x: number; y: number;
  /** 0 nothing left, 1 up to half, 2 more than half */
  fill: 0 | 1 | 2;
}

/** Beyond StructureView. */
export interface SceneStructure {
  id: number;
  /** the people it belongs to: its owner's, its builder's or that of the settlement around it */
  peopleId: number | null;
  /** a fire burns in it */
  lit: boolean;
  /** null while it is being built */
  builtTick: number | null;
  /** what grows on a field, 0–100 in steps of 10, ripe at 100; null for bare soil and everything that is no field */
  crop: number | null;
}

/** Beyond AnimalView: an AnimalView is one herd. */
export interface SceneHerd { id: number; size: number }

export interface SceneArtifact {
  id: number; kind: 'idol' | 'figure' | 'tablet' | 'stele'; x: number; y: number;
  deityId: number | null;
  /** 0–100 */
  condition: number;
}

/** A tile on fire. */
export interface SceneFire { x: number; y: number }

export interface SceneRows {
  people: ScenePerson[];
  peoples: ScenePeople[];
  nodes: SceneNode[];
  structures: SceneStructure[];
  herds: SceneHerd[];
  artifacts: SceneArtifact[];
  wildfires: SceneFire[];
}

/** The lists whose rows have an id that never changes. */
export type SceneList = Exclude<keyof SceneRows, 'wildfires'>;

/**
 * Sent once whole after `hello` (`full`), then at most once a second with only what changed, and at once when the world
 * is paused. A row is always complete and replaces the row with its id; `removed` lists the ids of rows that are no more.
 * `wildfires` has no ids: when it is there, it is the whole list, and it is empty when the last fire has gone out.
 */
export type SceneMsg = { t: 'scene'; tick: number; full: boolean } & Partial<SceneRows> & {
  removed?: Partial<Record<SceneList, number[]>>;
};

/** The events the page is told about as they happen. */
export const PAGE_EVENT_TYPES = [
  'speech', 'thought', 'whisper', 'prayer', 'human.born', 'human.died', 'human.discovered', 'era.started', 'era.finished',
  'human.bonded', 'people.founded', 'structure.built', 'artifact.made', 'relic.made', 'deity.born', 'miracle', 'sign.moved',
  'signature.sighted', 'awareness.changed', 'prophecy.claimed', 'prophecy.resolved', 'messenger.chosen', 'preaching.heard',
  'follower.changed', 'herald.created', 'herald.delivered', 'herald.dissolved', 'mob.incited', 'mob.formed', 'mob.dispersed',
  'rescued', 'persecution.list', 'persecution.marked', 'persecution.burned', 'persecution.ended', 'exodus.departed',
  'exodus.arrived', 'recitation', 'messenger_denounced', 'kingdom.founded', 'made_servants', 'taken_to_serve',
  'missionary_preached', 'hunt.started', 'hunt.ended', 'household_punished',
  // ext: r5 C-PAGE-R5 — ordinary fights, relationships, faith and society events for the visual layer
  'human.fought', 'human.argued', 'human.courted', 'relationship.friends', 'relationship.rivals',
  'relationship.reconciled', 'relationship.jealousy', 'family.remembrance', 'family.tradition', 'family.adopted',
  'promise.made', 'promise.kept', 'promise.broken', 'prayer.answered', 'covenant.conflict', 'deity.converted',
  'trade.exchange', 'territory.dispute', 'territory.resolved', 'labour.changed', 'culture.identity',
  // ext: r6 C-FLOOD / C-REFUGE
  'flood.called', 'flood.phase', 'flood.over', 'refuge.rule', 'refuge.entered', 'refuge.turned_away', 'ship.landed',
  // Round 7: the page gathers the recipients into a single notice.
  'foretold.resolved',
] as const satisfies readonly SimEventType[];
