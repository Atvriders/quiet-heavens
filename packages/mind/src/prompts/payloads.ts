import type { MindRequest, PersonFacts } from '@qh/contracts';

/**
 * The kind-specific inputs carried in `MindRequest.payload`, as the sim builds
 * them (P3.5). Missing fields render as `unknown` (03-prompts.md).
 */

export interface ReactPayload {
  eventText: string;
}
export interface ScenePayload {
  names?: string[];
}
export interface TurnPayload {
  otherNames: string[];
  transcript: Array<{ speaker: string; text: string }>;
}
export interface ReflectPayload {
  sightings?: string[];
  oldMemories?: string[];
}
export interface DecidePayload {
  questionText: string;
  options: Array<{ id: string; label: string }>;
}
export interface ReplyPayload {
  creatorMessage: string;
  /** earlier exchanges, exact text, newest last (at most the newest 6 are used) */
  priorContacts?: string[];
  verification?: { fact: string; status: 'true' | 'pending' } | null;
  /** group thread: "{otherNames} also felt it." */
  otherNames?: string[];
  /** ext: r4 C-ASK: what is true about the listener, so that nothing has to be invented when the message asks */
  facts?: PersonFacts;
}
export interface NamePayload {
  nameQuestion: string;
  exampleWords?: string[];
}
export interface RetellPayload {
  listenerNames?: string[];
  storyTitle: string;
  tellerVersion: string;
  budgetWords: number;
}
export interface CompilePayload {
  text: string;
  landmarks?: Array<{ id: string; name: string }>;
}
export interface MurmurPlanPayload {
  murmurName?: string;
  forecastText?: string;
  peopleDigest?: string;
  /** P6.2 structured candidates for the Eco rule */
  people?: Array<{
    name: string; faith: number; knowsCreator: boolean; ageYears: number;
    situation?: 'crisis' | 'want' | 'doubt' | 'calm';
    latestAchievement?: string | null;
    unansweredPrayer?: string | null;
    grief?: boolean; scarcity?: boolean; grievance?: string | null; failedPrediction?: string | null;
    distrustedLeader?: string | null; doubt?: string | null; unansweredPrayers?: number; groupTension?: number;
    /** ext: r6 C-REFUGE §7: 'before' when they know that a great water is coming */
    water?: string;
  }>;
  groupConflicts?: string[];
  tacticHints?: string[];
  conflictingCommandments?: boolean;
  forecastHint?: string | null;
  mood?: string;
  publicEvents?: string;
  whisperHistory?: string;
  murmurNotes?: string;
  whispersAvailable?: number;
}
export interface MurmurChatPayload {
  creatorMessage: string;
  chatHistory?: string;
  murmurSummary?: string;
  /** ext: r3 C-HERALD */
  heraldKnown?: boolean;
}
export interface ChroniclePayload {
  scopeText: string;
  fromYear: number;
  toYear: number;
  eventsText: string;
}
export interface BiographyPayload {
  peopleName: string;
  peopleSummary?: string;
  personsText: string;
  peopleCreatorVersion?: string;
}

export type KindPayload =
  | ReactPayload | ScenePayload | TurnPayload | ReflectPayload | DecidePayload | ReplyPayload
  | NamePayload | RetellPayload | CompilePayload | MurmurPlanPayload | MurmurChatPayload
  | ChroniclePayload | BiographyPayload;

export function payloadOf<T extends object>(req: MindRequest): Partial<T> {
  return (req.payload ?? {}) as Partial<T>;
}
