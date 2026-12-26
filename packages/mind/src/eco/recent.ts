import type { MindRequest } from '@qh/contracts';

/** C-ECO-R4 §5: a line counts as recent for 30 days. */
export const RECENT_TICKS = 30 * 144;
/** C-ECO-R4 §5: and a line anyone of the people said is still in the air for 3 days. */
export const IN_THE_AIR_TICKS = 3 * 144;
/** Old uses are swept out once in this many. */
const SWEEP_EVERY = 5000;

/** What the engine may ask about the lines used lately, while it answers one request. */
export interface RecentLines {
  /** When this person last used the line, as a place in the order of all uses; undefined if not in the last 30 days. */
  own(personId: number, fragmentId: string): number | undefined;
  /** Did someone of the speaker's people use it in the last 30 days? */
  people(fragmentId: string): boolean;
  /** Did someone of the speaker's people use it in the last 3 days? */
  air(fragmentId: string): boolean;
}

export const NOTHING_RECENT: RecentLines = { own: () => undefined, people: () => false, air: () => false };

interface Use {
  tick: number;
  place: number;
}
type Uses = Map<number, Map<string, Use>>;

/**
 * C-ECO-R4 §5: who said which written line in the last 30 days. The server keeps one per world and the quality
 * script keeps one for its run, so what is measured is what players get.
 */
export class RecentUse {
  private byPerson: Uses = new Map();
  private byPeople: Uses = new Map();
  private uses = 0;

  /** The lines used lately, as this request sees them. */
  view(req: MindRequest): RecentLines {
    const now = req.createdTick;
    const peopleId = peopleOf(req);
    const theirs = peopleId === null ? undefined : this.byPeople.get(peopleId);
    const within = (use: Use | undefined, ticks: number): use is Use => use !== undefined && use.tick >= now - ticks;
    return {
      own: (personId, fragmentId) => {
        const use = this.byPerson.get(personId)?.get(fragmentId);
        return within(use, RECENT_TICKS) ? use.place : undefined;
      },
      people: (fragmentId) => within(theirs?.get(fragmentId), RECENT_TICKS),
      air: (fragmentId) => within(theirs?.get(fragmentId), IN_THE_AIR_TICKS),
    };
  }

  /** Remembers every written line in an answer, under the person who said it. */
  record(req: MindRequest, output: unknown): void {
    const first = req.subjects[0];
    if (first === undefined) return;
    const peopleId = peopleOf(req);
    const add = (personId: number, value: unknown): void => {
      for (const fragmentId of fragmentIds(value)) {
        const use = { tick: req.createdTick, place: ++this.uses };
        put(this.byPerson, personId, fragmentId, use);
        if (peopleId !== null) put(this.byPeople, peopleId, fragmentId, use);
        if (this.uses % SWEEP_EVERY === 0) this.sweep(req.createdTick - RECENT_TICKS);
      }
    };
    const { lines, outcomes } = (output ?? {}) as { lines?: unknown; outcomes?: unknown };
    if (Array.isArray(lines)) {
      const idOf = (name?: string): number => req.persons.find((p) => p.name === name)?.id ?? first;
      for (const line of lines as Array<{ speaker?: string }>) add(idOf(line.speaker), line);
      if (Array.isArray(outcomes)) for (const outcome of outcomes as Array<{ name?: string }>) add(idOf(outcome.name), outcome);
    } else add(first, output);
  }

  private sweep(before: number): void {
    for (const uses of [this.byPerson, this.byPeople]) {
      for (const [id, lines] of uses) {
        for (const [fragmentId, use] of lines) if (use.tick < before) lines.delete(fragmentId);
        if (lines.size === 0) uses.delete(id);
      }
    }
  }
}

function put(uses: Uses, id: number, fragmentId: string, use: Use): void {
  let lines = uses.get(id);
  if (!lines) uses.set(id, (lines = new Map()));
  lines.set(fragmentId, use);
}

function peopleOf(req: MindRequest): number | null {
  const id = (req.payload.belief as { peopleId?: unknown } | undefined)?.peopleId;
  return typeof id === 'number' ? id : null;
}

function fragmentIds(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) for (const v of value) fragmentIds(v, out);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'fragmentId' && typeof v === 'string') out.add(v);
      else fragmentIds(v, out);
    }
  }
  return out;
}
