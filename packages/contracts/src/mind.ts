import type { WaterTime } from './wonders.js';
import type { ActionKind } from './actions.js';
import type { Discovery } from './culture.js';
import type { Lod, Needs, Role, Sex, LifeStage } from './human.js';
import type { Biome } from './world.js';

export const MIND_KINDS = ['PLAN', 'REACT', 'CONVERSE_SCENE', 'CONVERSE_TURN', 'REFLECT', 'DECIDE', 'REPLY', 'NAME',
  'RETELL', 'COMPILE', 'MURMUR_PLAN', 'MURMUR_CHAT', 'CHRONICLE', 'BIOGRAPHY'] as const;
export type MindKind = (typeof MIND_KINDS)[number];
/** smart = talks with the Creator, the Murmur, commandments, chronicle; fast = FOCAL/ACTIVE minds;
 *  bulk = BACKGROUND minds, names, retellings, biographies */
export type Tier = 'smart' | 'fast' | 'bulk';
export const KIND_TIER: Record<MindKind, Tier> = {
  PLAN: 'fast', REACT: 'fast', CONVERSE_SCENE: 'fast', CONVERSE_TURN: 'fast', REFLECT: 'fast', DECIDE: 'fast',
  REPLY: 'smart', NAME: 'bulk', RETELL: 'bulk', COMPILE: 'smart', MURMUR_PLAN: 'smart', MURMUR_CHAT: 'smart',
  CHRONICLE: 'smart', BIOGRAPHY: 'bulk',
};
/** fast-tier work whose subjects are all BACKGROUND runs on the bulk tier; MindRequest.tier = tierFor(...) */
export function tierFor(kind: MindKind, lods: readonly Lod[]): Tier {
  const t = KIND_TIER[kind];
  return t === 'fast' && lods.length > 0 && lods.every((l) => l === 'BACKGROUND') ? 'bulk' : t;
}
export type Priority = 0 | 1 | 2 | 3 | 4 | 5;

export interface PersonContext {
  id: number; name: string; sex: Sex; ageYears: number; stage: LifeStage; peopleName: string;
  traitsText: string;            // e.g. "very curious, proud, rarely afraid" (built by sim, deterministic)
  needsText: string;             // e.g. "thirsty, a little cold"
  mood: number;
  knowledge: Discovery[]; roles: Role[]; inventoryText: string;
  planText: string | null;
  creatorText: string;           // what they believe about the voice, incl. known commandments (their versions)
  deitiesText: string;           // other gods they honor
  relationshipsText: string;     // top 6, e.g. "Ner (partner, trusts deeply)"
  sharedWords: Array<{ concept: string; word: string }>; // their lexicon, max 40, most used first
  lifeSummary: string;           // ≤ 400 chars
  /** P6.3 C-MURMUR proxy idea hint (only on the next PLAN or REACT) */
  ideaHint?: string | null;
  /** ext: r4 C-ECO-R4 §7: what anybody alive in their people knows how to do; Eco lines about anything else are not said */
  peopleKnowledge?: Discovery[];
  /** ext: r6 C-ECO-R6 §3 — missing when there is no great water for them */
  water?: WaterTime;
}
/** ext: r4 C-ASK: somebody by name, and whether they still live. */
export interface NamedPerson { name: string; alive: boolean }
export type FactTie = 'self' | 'partner' | 'child' | 'parent' | 'sibling' | 'friend' | 'known' | 'rival' | 'stranger';
/** ext: r4 C-ASK: a spot on the map, the way people speak of it. */
export interface PlaceFacts { biome: Biome; landmark: string | null }
/**
 * ext: r4 C-ASK: what is true about a person when the Creator speaks to them. It goes with every REPLY request as
 * payload.facts, so a plain question gets a true answer from the Eco engine and from an AI model alike.
 */
export interface PersonFacts extends ConversationFacts {
  /** 0 (worst) to 100, whole numbers */
  needs: Needs;
  ill: boolean;
  pregnant: boolean;
  /** what they are doing and with whom; null between two acts */
  doing: { act: ActionKind; who: string | null } | null;
  at: PlaceFacts;
  /** `village` only when it has a name of its own */
  home: PlaceFacts & { roof: boolean; village: string | null };
  partner: NamedPerson | null;
  mother: NamedPerson | null;
  father: NamedPerson | null;
  children: NamedPerson[];
  siblings: NamedPerson[];
  /** the living, the closest first, without their family */
  friends: string[];
  rivals: string[];
  /** the living of their people, themselves included */
  peopleCount: number;
  /** is there food in their hands? */
  food: boolean;
  /** whoever the message names, in that order, at most two; `near`: they can see them */
  about: Array<NamedPerson & { tie: FactTie; near: boolean }>;
}

/** ext: r5 C-CONVERSATION: an optional set of deeper, state-backed answers. Every field is optional so older
 * PersonFacts literals stay valid and older saves never fail. */
export interface PromiseFact {
  text: string;
  status: 'open' | 'kept' | 'broken';
}
export interface PredictionFact {
  text: string;
  status: 'open' | 'fulfilled' | 'failed';
}
export interface BeliefFacts {
  heardVoice: boolean;
  faith: number;
  trust: number;
  stance: number;
  doubtReason: string | null;
  unansweredPrayers: number;
}
export interface ConversationFacts {
  todayText?: string | null;
  tomorrowText?: string | null;
  ambitionText?: string | null;
  fearText?: string | null;
  eventText?: string | null;
  creatorToldText?: string | null;
  teacherText?: string | null;
  occupation?: string | null;
  skills?: string[];
  dead?: string[];
  /** ext: r5 C-CONVERSATION: where close kin are, in the words people use */
  kinWhere?: Partial<Record<'mother' | 'father' | 'parents' | 'partner' | 'child' | 'children' | 'siblings' | 'family', string>>;
  promise?: PromiseFact | null;
  prediction?: PredictionFact | null;
  belief?: BeliefFacts;
}

export type PersonFactsWithConversation = PersonFacts;
export interface Situation {
  tick: number; calendarText: string; weatherText: string; placeText: string;
  nearbyText: string;            // people/animals/structures within 6 tiles
  recentEventsText: string[];    // ≤ 8 lines, newest last
}
export interface MindRequest {
  id: string; worldId: string; kind: MindKind; tier: Tier; priority: Priority;
  createdTick: number; expiresTick: number | null;
  subjects: number[];            // human ids (empty for MURMUR/CHRONICLE)
  persons: PersonContext[];      // one per subject, same order
  situation: Situation | null;
  payload: Record<string, unknown>; // kind-specific inputs, typed per kind in P-SCHEMAS
  memoryQuery: string;           // used by the mind package for retrieval
}
export interface MindTags {
  mentionsCreator: boolean;
  stanceToCreator: number;       // -1..1; 0 when !mentionsCreator
  thinksOfCreator: boolean;
  signature: 'none' | 'pattern' | 'meaningful' | 'maker';
  emotions: Array<'joy' | 'gratitude' | 'awe' | 'love' | 'grief' | 'fear' | 'anger' | 'shame' | 'doubt' | 'loneliness' | 'hope'>;
}
export interface MindResult {
  requestId: string; worldId: string; kind: MindKind;
  ok: boolean; source: 'llm' | 'template';
  output: unknown;               // validated against P-SCHEMAS[kind] when ok
  error?: 'invalid' | 'refusal' | 'error' | 'timeout' | 'budget' | 'expired';
  memoriesWritten: number[];     // MemoryItem ids written by the mind package
}

// ext: r2 — shared C-ECO conversation contact state (mind, sim deliver).
export type ContactState = 'first' | 'repeat' | 'after_silence' | 'after_unanswered';

export interface ThreadStateInput {
  /** how many Creator messages this person received before this one */
  priorMessages?: number;
  /** game days since the voice last spoke to them */
  silentDays?: number;
  /** open prayers this person left unanswered for at least a day */
  unansweredPrayers?: number;
}

export const SILENCE_DAYS = 30;

export function contactState(input: ThreadStateInput): ContactState {
  if ((input.priorMessages ?? 0) === 0) return 'first';
  if ((input.unansweredPrayers ?? 0) > 0) return 'after_unanswered';
  if ((input.silentDays ?? 0) >= SILENCE_DAYS) return 'after_silence';
  return 'repeat';
}
