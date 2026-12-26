import { TICKS_PER_DAY, newsText, type PauseNews, type PauseTrigger, type SimEvent } from '@qh/contracts';
import type { WorldState } from '@qh/sim';

// C-AUTOPAUSE: the one place that decides whether something that happened is worth stopping the world for.

/** A prayer, or a whisper someone heard, is news again after this long. */
export const NEWS_AGAIN_TICKS = 30 * TICKS_PER_DAY;
/** While this few people live, every death stops the world; later only the death of someone who leads. */
export const EVERY_DEATH_UP_TO = 20;
const LEADERS = ['messenger', 'chief', 'king', 'priest', 'prophet'] as const;
/** How many people have ever followed the messenger, when that is news. */
export const FOLLOWER_NEWS = [1, 2, 3, 10, 25, 50, 100, 250];

/** When several things happen in the same game hour, the first of these is the one shown. */
const ORDER: readonly PauseTrigger[] = ['flood', 'prayer', 'death', 'split', 'awareness', 'follower', 'whisper', 'discovery', 'birth'];

export type PauseSwitches = Record<PauseTrigger, boolean>;

/** Which trigger an event is, if it is news. Everything is read from the world, so a restart changes nothing. */
function triggerOf(state: WorldState, ev: SimEvent): PauseTrigger | null {
  const living = (id: number) => state.humans.find((h) => h.id === id && h.alive);
  switch (ev.type) {
    case 'prayer':
      if (ev.to !== 'creator') return null;
      // One waiting prayer is enough: the others are in the inbox when you open it.
      return state.prayers.some((p) => p.id !== ev.prayerId && p.status === 'open' && ev.tick - p.tick < NEWS_AGAIN_TICKS) ? null : 'prayer';
    case 'human.born':
      return 'birth';
    case 'human.died': {
      const who = state.humans.find((h) => h.id === ev.humanId);
      if (state.humans.filter((h) => h.alive).length < EVERY_DEATH_UP_TO) return 'death';
      return state.messengerId === ev.humanId || LEADERS.some((r) => who?.roles.includes(r)) ? 'death' : null;
    }
    case 'human.discovered':
      return (ev.first ?? !state.humans.some((h) => h.alive && h.id !== ev.humanId && h.knowledge.includes(ev.discovery))) ? 'discovery' : null;
    case 'whisper': {
      if (!ev.perceived) return null;
      const lately = state.murmur.whispers.some((w) => w.perceivedTick !== null && w.perceivedTick < ev.tick && ev.tick - w.perceivedTick < NEWS_AGAIN_TICKS);
      return lately ? null : 'whisper';
    }
    case 'people.founded':
      return ev.parentId === null ? null : 'split';
    case 'follower.changed': {
      if (ev.status !== 'follower' || state.messengerId === null) return null;
      const followed = (state.followerLog ?? []).filter((f) => f.messengerId === state.messengerId && f.status === 'follower');
      if (followed.some((f) => f.humanId === ev.humanId && f.tick < ev.tick)) return null;
      return FOLLOWER_NEWS.includes(new Set(followed.map((f) => f.humanId)).size) ? 'follower' : null;
    }
    case 'awareness.changed':
      return living(ev.humanId) && !state.humans.some((h) => h.alive && h.id !== ev.humanId && h.belief.awareness >= ev.level) ? 'awareness' : null;
    // ext: r6 C-FLOOD
    case 'flood.phase':
      return ev.phase === 'rising' ? 'flood' : null;
    case 'flood.over':
      return 'flood';
    default:
      return null;
  }
}

/** The news worth pausing for among these events, or null. `on` is the player's own choice of triggers. */
export function pauseFor(state: WorldState, events: readonly SimEvent[], on: Partial<PauseSwitches>): Omit<PauseNews, 'resumeSpeed'> | null {
  const nameOf = (id: number) => state.humans.find((h) => h.id === id)?.name ?? 'Someone';
  let best: Omit<PauseNews, 'resumeSpeed'> | null = null;
  for (const ev of events) {
    const trigger = triggerOf(state, ev);
    if (!trigger || !on[trigger]) continue;
    if (best && ORDER.indexOf(best.trigger) <= ORDER.indexOf(trigger)) continue;
    const text = newsText(ev, nameOf);
    if (!text) continue;
    best = {
      trigger,
      tick: ev.tick,
      humanId:
        'humanId' in ev && typeof ev.humanId === 'number'
          ? ev.humanId
          : ev.type === 'whisper'
            ? ev.targetId
            : ev.type === 'people.founded'
              ? ev.leaderId
              : null,
      prayerId: ev.type === 'prayer' ? ev.prayerId : null,
      text,
    };
  }
  return best;
}
