import type { Discovery } from './culture.js';
import type { Lod, Role, Sex, LifeStage } from './human.js';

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
}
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
