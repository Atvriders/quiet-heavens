// P15.7 C-GOSSIP: what one villager can tell another of what happened lately.
import { Rng, TICKS_PER_DAY, type Moment, type MomentKind, type NewsKnown } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { humanById } from '../core/humansIndex.js';
import type { Human } from '../humans/model.js';
import { regardBetween } from '../social/relationships.js';
import { whereWords } from './facts.js';
import type { DiaryMoment } from './diary.js';

/** C-GOSSIP §2: nothing older than five days is news. */
export const NEWS_DAYS = 5;
/** C-GOSSIP §2: nobody tells the same kind of thing twice in two days. */
export const SAME_KIND_APART = 2 * TICKS_PER_DAY;
/** One in four talks has something to tell. */
export const NEWS_CHANCE = 0.25;
/** One in five talks with news is one the listener knows already. */
export const KNOWN_CHANCE = 0.2;
const KEEP_TOLD = 30 * TICKS_PER_DAY;

const named = (h: Human): { id: number; name: string } => ({ id: h.id, name: h.name });

function toMoment(state: WorldState, m: DiaryMoment): Moment {
  return {
    kind: m.kind,
    tick: m.tick,
    part: m.part,
    weight: m.w,
    who: m.who.flatMap((id) => {
      const o = humanById(state, id);
      return o ? [named(o)] : [];
    }),
    where: whereWords(state, m.x, m.y),
    thing: m.thing ?? null,
    count: m.qty ?? null,
  };
}

/** C-GOSSIP §4: somebody already has this moment in their diary. */
export function listenerKnowsMoment(h: Human | undefined, m: Moment): boolean {
  return Boolean(h?.diary?.life.some((x) => x.kind === m.kind && Math.abs(x.tick - m.tick) <= 1));
}

/** Remember that this teller has told this kind lately (C-GOSSIP §2). */
export function recordGossipTold(state: WorldState, teller: number, kind: MomentKind): void {
  const list = (state.gossipTold ??= []);
  if (!list.some((x) => x.teller === teller && x.kind === kind && x.tick === state.tick)) {
    list.push({ teller, kind, tick: state.tick });
  }
  state.gossipTold = list.filter((x) => state.tick - x.tick <= KEEP_TOLD);
}

/** One talk in four, drawn from the world and the pair, changes nothing. */
export function gossipDue(state: WorldState, a: Human, b: Human): boolean {
  const roll = Rng.fromSeed(state.worldSeed >>> 0, `gossip|${state.tick}|${a.id}|${b.id}`).next();
  return roll < NEWS_CHANCE;
}

/**
 * P15.7 C-GOSSIP §2: what one of these two could tell the other now, or null.
 * Only in Eco mode; only a moment at most five days old, weight four or more,
 * not about the listener; what happened to somebody else goes before what
 * happened to the teller, then the heaviest, then the freshest.
 */
export function newsFor(state: WorldState, a: Human, b: Human): NewsKnown | null {
  if (a.id === b.id) return null;
  const now = state.tick;
  interface Candidate {
    teller: Human;
    listener: Human;
    raw: DiaryMoment;
    moment: Moment;
    known: boolean;
  }
  const all: Candidate[] = [];
  const collect = (teller: Human, listener: Human): void => {
    for (const raw of teller.diary?.life ?? []) {
      if (raw.w < 4) continue;
      const age = now - raw.tick;
      if (age < 0 || age > NEWS_DAYS * TICKS_PER_DAY) continue;
      if (raw.who.includes(listener.id)) continue;
      if (state.gossipTold?.some((t) =>
        t.teller === teller.id && t.kind === raw.kind && now - t.tick < SAME_KIND_APART)) continue;
      const moment = toMoment(state, raw);
      all.push({ teller, listener, raw, moment, known: listenerKnowsMoment(listener, moment) });
    }
  };
  collect(a, b);
  collect(b, a);
  if (all.length === 0) return null;
  const known = all.filter((c) => c.known);
  const fresh = all.filter((c) => !c.known);
  // Whoever knows it already is a case of its own: one talk in five.
  const wantsKnown = known.length > 0 &&
    Rng.fromSeed(state.worldSeed >>> 0, `gossip-known|${now}|${a.id}|${b.id}`).next() < KNOWN_CHANCE;
  const pool = wantsKnown ? known : fresh;
  if (pool.length === 0) return null;
  const rank = (c: Candidate): readonly [number, number, number, number, number] => [
    c.raw.part === 'saw' && !c.raw.who.includes(c.teller.id) ? 0 : 1,
    -c.raw.w,
    -c.raw.tick,
    c.teller.id,
    c.listener.id,
  ];
  pool.sort((x, y) => {
    const rx = rank(x);
    const ry = rank(y);
    for (let i = 0; i < rx.length; i++) {
      if (rx[i] !== ry[i]) return rx[i]! - ry[i]!;
    }
    return 0;
  });
  const chosen = pool[0]!;
  const subjectId = chosen.raw.who[0] ?? (chosen.raw.part === 'saw' ? null : chosen.teller.id);
  const regard = subjectId === null ? undefined : regardBetween(state, chosen.listener.id, subjectId);
  const liking = regard ? Math.round(regard.affinity) : null;
  recordGossipTold(state, chosen.teller.id, chosen.raw.kind);
  return {
    teller: chosen.teller.id,
    moment: chosen.moment,
    known: chosen.known,
    liking,
  };
}
