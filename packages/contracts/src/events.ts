import type { DeathCause } from './human.js';
import type { Discovery } from './culture.js';
import type { WeatherDay, MemoryKind } from './world.js';
import type { MindKind } from './mind.js';
import type { DoorRule, FloodPhase, FloodSize, InterventionAct, WarnedBy, WonderId } from './wonders.js';
import type { ForetoldKind, QuarrelCause } from './talk.js';

export type SimEvent =
  | E<'day.started', { dayIndex: number }>
  | E<'weather.day', { day: WeatherDay }>
  | E<'human.created', { humanId: number }>
  | E<'human.born', { humanId: number; motherId: number; fatherId: number | null }>
  | E<'human.died', { humanId: number; cause: DeathCause }>
  | E<'human.bonded', { a: number; b: number }>
  /** `first` (ext: r4): nobody else alive knew it. Being taught is `human.discovered` too. */
  | E<'human.discovered', { humanId: number; discovery: Discovery; first?: boolean }>
  | E<'human.taught', { from: number; to: number; discovery: Discovery }>
  | E<'speech', { speakerId: number; toIds: number[]; english: string; native: string }>
  | E<'thought', { humanId: number; text: string }>
  | E<'words.coined', { peopleId: number; humanId: number; concept: string; word: string }>
  | E<'prayer', { prayerId: number | null; humanId: number; text: string; to: 'creator' | number }>
  | E<'creator.message', { threadId: number; messageId: number; toIds: number[]; text: string; kind: 'speech' | 'commandment'; factId: number | null }>
  | E<'creator.reply', { threadId: number; messageId: number; humanId: number; text: string; native: string }>
  | E<'covenant.compiled', { messageId: number; ruleIds: number[] }>
  | E<'covenant.violated', { ruleId: number; humanId: number; knowing: boolean }>
  | E<'murmur.awake', Record<string, never>>
  | E<'murmur.reply', { threadId: number; messageId: number; text: string; mood: string }>
  | E<'whisper', { targetId: number; text: string; perceived: boolean }>
  | E<'structure.built', { structureId: number; kind: string; x: number; y: number }>
  | E<'artifact.made', { artifactId: number; kind: 'idol' | 'figure' | 'tablet' | 'stele'; makerId: number }>
  | E<'deity.born', { deityId: number; name: string; gloss: string; domain: string }>
  | E<'prophecy.claimed', { prophecyId: number; claimantId: number; text: string; dueTick: number }>
  | E<'prophecy.resolved', { prophecyId: number; fulfilled: boolean | null }>
  // ext: r2 C-CONTEST
  | E<'prophecy.contested', { prophecyId: number; contesterId: number }>
  // ext: r2 C-PERSECUTION / C-EXODUS / C-RELICS / C-HAVEN
  | E<'persecution.list', { persecutionId: number; persecutorId: number; counterId: number | null; targetIds: number[] }>
  | E<'persecution.marked', { persecutionId: number; targetId: number; structureId: number }>
  | E<'persecution.burned', { persecutionId: number; targetId: number; structureId: number }>
  | E<'persecution.ended', { persecutionId: number; reason: 'list_done' | 'persecutor_dead' | 'targets_gone' | 'timeout' }>
  | E<'exodus.departed', { leaderId: number; memberIds: number[]; toX: number; toY: number }>
  | E<'exodus.arrived', { leaderId: number; memberIds: number[]; settlementId: number | null; peopleId: number | null }>
  | E<'relic.made', { itemId: number; holderId: number; label: string }>
  | E<'haven.granted', { havenWorldId: string; humanIds: number[] }>
  | E<'story.retold', { storyId: number; fromId: number; toId: number; fidelity: number }>
  | E<'signature.sighted', { humanId: number; where: 'sky' | 'riverbed' | 'summit' }>
  | E<'awareness.changed', { humanId: number; level: 0 | 1 | 2 | 3 }>
  | E<'people.founded', { peopleId: number; parentId: number | null; leaderId: number | null; memberIds: number[] }>
  | E<'mob.incited', { inciterId: number; targetId: number }>
  | E<'mob.formed', { mobId: number; memberIds: number[]; targetId: number }>
  | E<'mob.dispersed', { mobId: number; reason: 'defended' | 'timeout' | 'target_dead' | 'too_few' | 'target_gone' }>
  | E<'preaching.heard', { messengerId: number; listenerIds: number[] }>
  | E<'messenger.chosen', { humanId: number; ageIndex: number }>
  | E<'follower.changed', { humanId: number; status: 'heard' | 'follower' | 'rejecter' | 'undecided' | 'recanted' }>
  | E<'inscription.made', { artifactId: number; text: string; makerId: number }>
  | E<'revelation.verified', { humanId: number; factId: number }>
  | E<'fact.revealed', { factId: number; byHumanId: number | null }>
  /** `x`, `y`: wonders at a place. `witnesses`, `prayersAnswered`, `promisesKept`: what came of it at once (ext: r6 C-COUNTER). */
  | E<'miracle', { kind: WonderId; targetId: number | null; x?: number; y?: number; witnesses?: number; prayersAnswered?: number; promisesKept?: number }>
  | E<'vow.changed', { vow: 'noWonders' | 'addressMode' | 'worldNotPeople'; from: string; to: string }>
  | E<'era.started', { fromYear: number; toYear: number }>
  | E<'era.finished', { fromYear: number; toYear: number; population: number }>
  // ext: r3 C-INTERVENTIONS / C-SIGNS / C-HERALD / C-CANON / C-KINGDOM
  /** `act` (ext: r6 C-COUNTER): what exactly it was; missing in events from before version 2.1. */
  | E<'intervention.counted', { kind: 'miracle' | 'sign' | 'herald' | 'herald_idea'; refId: number; act?: InterventionAct }>
  | E<'sign.moved', { objectId: number; fromX: number; fromY: number; toX: number; toY: number }>
  | E<'herald.created', Record<string, never>>
  | E<'herald.delivered', { targetId: number; perceived: boolean }>
  | E<'herald.dissolved', { targetId: number }>
  | E<'recitation', { settlementId: number; storyId: number; attendeeIds: number[] }>
  | E<'copy_error_found', { checkerId: number; tabletId: number }>
  | E<'messenger_denounced', { elderId: number; messengerId: number }>
  | E<'rescued', { targetId: number; rescuerIds: number[] }>
  | E<'kingdom.founded', { peopleId: number; kingId: number }>
  | E<'made_servants', { kingdomPeopleId: number; servantPeopleId: number }>
  | E<'taken_to_serve', { priestId: number; personId: number }>
  | E<'missionary_preached', { missionaryId: number; peopleId: number }>
  | E<'hunt.started', { kingId: number; targetId: number }>
  | E<'household_punished', { householdIds: number[]; huntId: number }>
  | E<'hunt.ended', { huntId: number; reason: 'found' | 'timeout' | 'king_dead' }>
  // ext: P3.5 — the sim never stores memory text; the server inserts these rows.
  | E<'memory.write', { humanId: number; kind: MemoryKind; text: string; importance: number; people: number[]; tags: string[]; core: boolean }>
  | E<'mind.expired', { requestId: string; kind: MindKind }>
  | E<'chronicle.written', { id: number; tickFrom: number; tickTo: number; scope: 'world' | 'people'; peopleId: number | null; fromYear: number; toYear: number; title: string; text: string; source: 'llm' | 'template' }>
  // r4: no longer sent. Pauses are decided by the server and travel with the speed (C-AUTOPAUSE, news.ts).
  | E<'autopause', { reason: string }>
  // ext: r5 C-ACTIONS / C-CONSTRUCTION / C-FOOD — significant action outcomes
  | E<'human.courted', { fromId: number; toId: number; affinity: number; familiarity: number }>
  | E<'human.climbed', { humanId: number; landmarkId: string | null; x: number; y: number }>
  | E<'human.crossed', { humanId: number; fromX: number; fromY: number; toX: number; toY: number }>
  | E<'human.migrated', { humanId: number; fromX: number; fromY: number; toX: number; toY: number }>
  | E<'human.inspected', { humanId: number; targetKind: string | null; targetId: number | string | null; x: number; y: number }>
  | E<'human.dug', { humanId: number; x: number; y: number }>
  | E<'human.explored', { humanId: number; x: number; y: number }>
  | E<'human.broke_open', { humanId: number; targetKind: string; targetId: number }>
  | E<'human.hunted', { humanId: number; herdId: number; kind: string; meat: number; x: number; y: number }>
  | E<'human.hunt_failed', { humanId: number; herdId: number | null; kind: string | null }>
  | E<'human.fished', { humanId: number; nodeId: number; qty: number; x: number; y: number }>
  | E<'human.fish_failed', { humanId: number }>
  | E<'human.cooked', { humanId: number; item: string; x: number; y: number }>
  // ext: r7 C-QUARREL: `cause`
  | E<'human.fought', { a: number; b: number; humanId: number; otherId: number; damage: number; cause?: QuarrelCause }>
  | E<'human.argued', { a: number; b: number; humanId: number; otherId: number; damage: number; cause?: QuarrelCause }>
  // ext: r7 C-FORETOLD: what the voice announced to this person has come, or its time is over
  | E<'foretold.resolved', { humanId: number; what: ForetoldKind; whoId: number | null; came: boolean }>
  | E<'mob.joined', { humanId: number; pending?: boolean; mobId?: number | null }>
  | E<'structure.planned', { structureId: number; kind: string; x: number; y: number; required: Array<{ item: string; qty: number }> }>
  | E<'structure.delivered', { structureId: number; kind: string; builderId: number; qty: number; legacy?: boolean }>
  | E<'structure.abandoned', { structureId: number; kind: string; x: number; y: number }>
  | E<'food.stored', { humanId: number; structureId: number; qty: number }>
  | E<'food.withdrawn', { humanId: number; structureId: number; item: string; qty: number; seed?: boolean }>
  | E<'food.shared', { fromId?: number; structureId?: number; toId: number; item: string; qty: number; household?: boolean; seed?: boolean }>
  | E<'food.spoiled', { structureId?: number; humanId?: number; item: string; qty: number; stored?: boolean }>
  // ext: r5 C-FAMILY — relationships, family history and traditions
  | E<'relationship.friends', { a: number; b: number; affinity: number; familiarity: number }>
  | E<'relationship.rivals', { a: number; b: number; affinity: number; trust: number }>
  | E<'relationship.reconciled', { a: number; b: number; affinity: number }>
  | E<'relationship.jealousy', { humanId: number; partnerId: number; otherId: number }>
  | E<'family.remembrance', { humanId: number; deceasedId: number; anniversary: boolean }>
  | E<'family.tradition', { traditionId: number; kind: string; label: string; passedTo: number | null; familyId: number | null }>
  | E<'family.beliefs_inherited', { humanId: number; parentIds: number[] }>
  | E<'family.adopted', { humanId: number; carerId: number; householdId: number | null }>
  | E<'story.inherited', { storyId: number; fromId: number; toId: number; fidelity: number }>
  | E<'family.taught', { fromId: number; toId: number; discovery: Discovery }>
  // ext: r5 C-CONVERSATION — promises made, kept and broken by the voice
  | E<'promise.made', { promiseId: number; humanId: number; text: string }>
  | E<'promise.kept', { promiseId: number; humanId: number; text: string }>
  | E<'promise.broken', { promiseId: number; humanId: number; text: string }>
  // ext: r5 C-RELIGION — answered prayers, conflicting commandments and conversions
  | E<'prayer.answered', { prayerId: number; humanId: number; text: string }>
  | E<'covenant.conflict', { ruleA: number; ruleB: number; action: string }>
  | E<'deity.converted', { humanId: number; deityId: number }>
  // ext: r5 C-SOCIETY — exchange, territory, division of labour and culture
  | E<'trade.exchange', {
      fromHouseholdId: number; toHouseholdId: number; fromItem: string; toItem: string; fromQty: number; toQty: number;
      peopleA: number; peopleB: number; x: number; y: number; crossSettlement?: boolean; crossPeople?: boolean;
    }>
  | E<'territory.dispute', { disputeId: number; aPeopleId: number; bPeopleId: number; aSettlementId: number; bSettlementId: number; x: number; y: number; overlap: number }>
  | E<'territory.resolved', { disputeId: number; winnerPeopleId: number | null; reason: 'treaty' | 'abandoned' | 'timeout' }>
  | E<'labour.changed', { peopleId: number; occupations: Array<{ occupation: string; count: number }> }>
  | E<'culture.identity', { peopleId: number; summary: string; values: string[]; customs: string[]; lawCount: number; languageWords: number; writtenRecords: number; institutions: number }>
  // ext: r6 C-FLOOD / C-REFUGE — the great water, who knows of it, and the doors of ships and high houses
  | E<'flood.called', { size: FloodSize; riseTick: number }>
  | E<'flood.phase', { phase: FloodPhase }>
  | E<'flood.over', { days: number; lost: number; aboard: number; inside: number; high: number }>
  | E<'flood.warned', { humanId: number; by: WarnedBy; fromId: number | null }>
  | E<'home.lost', { humanId: number; x: number; y: number }>
  | E<'refuge.rule', { structureId: number; ownerId: number; rule: DoorRule }>
  | E<'refuge.entered', { structureId: number; humanId: number }>
  | E<'refuge.turned_away', { structureId: number; humanId: number; ownerId: number }>
  | E<'refuge.left', { structureId: number; humanId: number }>
  | E<'ship.landed', { structureId: number; x: number; y: number }>;
type E<T extends string, P> = { seq: number; tick: number; type: T } & P;

/** The Ledger is the subset with these types (plus server-side rows). */
export const LEDGER_EVENT_TYPES = [
  'creator.message', 'creator.reply', 'murmur.reply', 'covenant.compiled', 'miracle', 'vow.changed', 'messenger.chosen', 'era.started',
  'era.finished',
  // ext: r3 C-INTERVENTIONS / C-SIGNS / C-HERALD
  'intervention.counted',
  'sign.moved',
  'herald.created',
  'herald.delivered',
  'herald.dissolved',
  // ext: r6 C-FLOOD
  'flood.called',
  'flood.over',
] as const;

export type SimEventType = SimEvent['type'];
export type EventOf<T extends SimEventType> = Extract<SimEvent, { type: T }>;
