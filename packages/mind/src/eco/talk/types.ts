import type { ActionKind, Discovery, Facet, TalkFacts, TalkLeft } from '@qh/contracts';
import type { EcoPartRecord } from '../types.js';

/** One thing that can be true about a matter when somebody asks for one facet of it: it has its own written lines. */
export interface Cell {
  /** "self.mood/why/hunger" */
  key: string;
  matter: string;
  facet: Facet;
  state: string;
  /** how many lines this cell should have in the first round of writing */
  wanted: number;
  /** the words that are always there for a line of this cell: {did}, {who} */
  slots: string[];
  /** those of them without which a line says nothing: {did!} */
  must: string[];
  /** words that are only sometimes there: {who?}; a line with one of them waits until it is */
  maybe: string[];
  /** for whoever writes the lines */
  note: string;
}
export interface Matter {
  id: string;
  /** what people call it: "the sea"; {subject} in the lines that fit any matter */
  title: string;
  /** how people stand to it: 'scary', 'sweet' or 'even' decides how many like or fear it */
  taste: 'scary' | 'sweet' | 'even';
  /** words that point to it, and words that only hint at it */
  words: string[];
  weak: string[];
  cells: Map<string, Cell>;
  /** no code answers it yet; the reader leaves it alone */
  todo: string | null;
  /** how it feels to hear it from the voice: 0.5 for warm words, −0.9 for cruel ones, 0 for most (C-ATTITUDE) */
  tone: number;
  /** a request that can be done: with which act, what one must know for it, and what it is aimed at */
  act: { kind: ActionKind; skill: string | null; aim: 'person' | 'place' | null } | null;
}
export interface Line {
  id: string;
  text: string;
  /** who says this, and in what mood: 'child', 'old', 'sad' …; empty for anybody */
  tags: readonly string[];
  slots: readonly string[];
  words: number;
  /** a riddle's answers: "a river, a stream"; the first one is what they tell */
  answer: string | null;
  /** what a village must have found out before anybody can say it: "soup" (see known.ts) */
  needs: ReadonlyArray<readonly Discovery[]>;
}
export interface Way {
  /** "self.name/who" */
  cell: string;
  matter: string;
  facet: Facet;
  text: string;
}
export interface TalkData {
  matters: Map<string, Matter>;
  cells: Map<string, Cell>;
  ways: Way[];
  /** same meaning, one word: "mum" -> "mother" */
  same: Map<string, string>;
  /** things no islander has ever seen */
  strange: Set<string>;
  /** real words that look like a slip of another one: "plane" is no mistyped "plan" */
  known: ReadonlySet<string>;
  /** the written lines of a cell; empty while nobody has written any */
  lines(cell: string): readonly Line[];
  /** how many lines there are for each cell, without reading them all */
  count(cell: string): number;
  /** the cell whose lines fit every request, every kind of work, every event: "ask.any/what/no"; null when there is none */
  shared(cell: string): Cell | null;
}

/** What a sentence of the voice was taken to mean. */
export interface Understood {
  /** where it came from: which part of the reader was sure enough */
  by: 'waits' | 'way' | 'follow' | 'order' | 'words' | 'claim' | 'tells' | 'lost' | 'ask';
  matter: string;
  facet: Facet;
  /** 0 to 1 */
  sure: number;
  /** whoever it is about, in the order they were named */
  who: number[];
  /** a word that nobody here knows, or the word the question hangs on ("brave") */
  word: string | null;
  /** the place it names: "the Elder Oak" */
  place?: string | null;
  /** what the voice said about itself or the world, turned round */
  said: string | null;
  /** days ago, when it asks about a day */
  day: number | null;
  /** the sentence itself */
  text: string;
  /** word for word one of the written ways to ask */
  exact?: boolean;
  /** which sentence of a message is answered first */
  rank: number;
  /** the things it offers to choose from, and the matter each of them points to: "the sea or the mountains?" */
  pair?: Array<{ text: string; matter: string | null }>;
  /** what it can just as well mean: whichever of them is true is answered */
  or?: Array<{ matter: string; facet: Facet }>;
}

/** What somebody has to say: which cell, and the true words for its slots. */
export interface Thought {
  matter: string;
  facet: Facet;
  state: string;
  slots: Record<string, string>;
  who?: number[];
  moment?: TalkFacts['life'][number] | null;
  day?: number | null;
  /** what it is about, by name: a place, a strange word, the kind of relative they do not have */
  thing?: string | null;
  /** something they agree to do; `ask` is the matter of the request */
  errand?: { act: ActionKind; target: string | null; later: boolean; ask: string; then?: 'peace' | 'gift' | null } | null;
  /** 'sad' and the like, when the matter itself has a mood */
  mood?: string;
  /** something the voice told about itself or a word it explained, to keep */
  keep?: { name?: string; you?: string; word?: { word: string; means: string } };
}

export interface Answered {
  /** empty when the older lines have the better answer (a prophecy, a rule) */
  text: string;
  parts: EcoPartRecord[];
  left: TalkLeft;
  /** how they stand to the voice after this message, −1 to 1 (C-ATTITUDE) */
  stance: number;
}
