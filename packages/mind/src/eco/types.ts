import type { MindKind } from '@qh/contracts';
import type { EcoAnswer } from './ask.js';
import type { RecentLines } from './recent.js';

export type EcoPart =
  | 'opener' | 'surprise' | 'answer' | 'aside' | 'core' | 'followup' | 'echo' | 'ground' | 'situation' | 'line' | 'thought' | 'prayer' | 'memory'
  | 'insight' | 'whisper' | 'sentence' | 'reason' | 'closer' | 'response' | 'beat'
  | 'connective' | 'role' | 'lineage' | 'faith' | 'version' | 'conception' | 'doubt';

export interface EcoTags {
  mentionsCreator?: boolean;
  stance?: [number, number];
  thinksOfCreator?: boolean;
  emotions?: string[];
  signature?: number;
}

export interface EcoFragment {
  id: string;
  kind: MindKind;
  part: EcoPart;
  when: Record<string, string | number | boolean | Array<string | number>>;
  text: string;
  tags: EcoTags;
  joins: string[];
  weight: number;
  /** round-2 authoring batch marker (e.g. "r2") */
  added?: string;
}

/** round-2 provenance: one rendered corpus fragment used in a displayed unit. */
export interface EcoPartRecord {
  fragmentId: string;
  text: string;
  slots: Record<string, string>;
}

export interface EcoCorpus {
  fragments: EcoFragment[];
  grammar: Record<string, string[]>;
}

/** Everything the engine may use about the moment; built from the request. */
export interface EcoWorldView {
  worldSeed: number;
  personId: number;
  personName: string;
  peopleId: number;
  profile: string;
  faithBand: string;
  /** numeric C-FAITH faith 0..100 (P8.6 consistency) */
  faith: number;
  stance: number;
  awareness: number;
  need: string;
  moodBand: string;
  weather: string;
  season: string;
  timeOfDay: string;
  stage: string;
  role: string;
  era: string;
  eventClass: string;
  /** r5: 'to_me' or 'by_me' when the event happened to them or was their own doing */
  eventSide?: string;
  intent: string;
  contact: string;
  creatorMessage: string;
  /** C-ASK: the true answers to the plain questions in the message, and what kind of message the rest of it is ('' for no rest) */
  answers: readonly EcoAnswer[];
  restIntent: string;
  /** P8.6: living names, landmarks and concept nouns the Creator message names */
  creatorEntities: string[];
  slots: Record<string, string>;
  /** C-ECO-R4 §5: which written lines were used lately, and by whom */
  recent: RecentLines;
  /** lines these people have already said; never repeat one verbatim */
  recentLines: string[];
  /** the people's voice name for the Creator ("Voice", "Maker", …) */
  voiceName: string;
  /** sample words of the people's phonology, for NAME */
  exampleWords: string[];
  /** P5.9: topics this person has on their mind today (idol, messenger, prophecy, …) */
  hotTopics: string[];
  /** ext: r3 C-ECO-R3 §5: the speaker's most recent situation (marked, burned, exiled, …) or absent */
  situation?: string;
  /** C-ECO-R6 §3 and §4: what the great water is to them now; what the Creator's message says about it ('' for neither) */
  water?: string;
  about?: string;
  /** ext: r6 C-ECO-R6: the contract sentence of a REACT request, and the
   * decision and its chances for a DECIDE request */
  eventText?: string;
  decision?: string;
  chances?: Readonly<Record<string, number>>;
  /** C-ECO-R4 §7: discoveries named by what is happening here, and all that the speaker can talk about (absent: anything) */
  named: ReadonlySet<string>;
  known?: ReadonlySet<string>;
  /** C-DAYS §4: how much of each thing they carry */
  carries?: Readonly<Record<string, number>>;
}
