import { Rng, TICKS_PER_DAY } from '@qh/contracts';
import type { StoryState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, clamp01 } from '../humans/model.js';
import { emit } from '../core/events.js';
import { createMindRequest } from '../mind/triggers.js';
import { incite } from '../mob/incite.js';

/** ext: r3 C-CANON 3 constants. */
export const CANON_HOLD_FIDELITY = 0.8;
export const CANON_ADULT_SHARE = 0.6;
export const CANON_DEVOTION_MIN = 0.6;
export const DENOUNCE_PRIDE_WEIGHT = 0.4;
export const DENOUNCE_DEVOTION_WEIGHT = 0.2;
export const DENOUNCE_BASE = 0.3;
export const DENOUNCE_FOLLOW_DAYS = 60;
export const DENOUNCE_FOLLOW_MULT = 0.3;
export const DENOUNCE_INCITE_CHANCE = 0.3;

/** ext: r3 C-CANON: devotion to a story, 0..1. */
export function storyDevotionOf(h: Human, storyId: number): number {
  return h.belief.storyDevotions?.find((d) => d.storyId === storyId)?.devotion ?? 0;
}

export function addStoryDevotion(h: Human, storyId: number, delta: number): number {
  const list = (h.belief.storyDevotions ??= []);
  let entry = list.find((d) => d.storyId === storyId);
  if (!entry) {
    entry = { storyId, devotion: 0 };
    list.push(entry);
  }
  entry.devotion = clamp01(entry.devotion + delta);
  return entry.devotion;
}

function isAdult(h: Human, tick: number): boolean {
  return h.alive && ageOf(h, tick) >= 16;
}

function isDeadMessengerStory(state: WorldState, story: StoryState): boolean {
  if (story.originKind !== 'creator_message') return false;
  if (story.messengerId === undefined) return true;
  const messenger = state.humans.find((h) => h.id === story.messengerId);
  return messenger === undefined || !messenger.alive;
}

/**
 * C-CANON 3: a people whose adults (≥ 60%) hold a dead messenger's story at
 * fidelity ≥ 0.8, and whose elder or priest has devotion ≥ 0.6 to that story.
 */
export function closedCanonStoryFor(state: WorldState, peopleId: number): StoryState | null {
  const adults = state.humans.filter((h) => isAdult(h, state.tick) && h.peopleId === peopleId);
  if (adults.length === 0) return null;
  for (const story of state.stories) {
    if (!isDeadMessengerStory(state, story)) continue;
    let holders = 0;
    for (const h of adults) {
      const v = story.versions.find((x) => x.holderId === h.id);
      if (v && v.fidelity >= CANON_HOLD_FIDELITY) holders += 1;
    }
    if (holders / adults.length < CANON_ADULT_SHARE - 1e-9) continue;
    const devoted = state.humans.some(
      (h) =>
        h.alive &&
        h.peopleId === peopleId &&
        (h.roles.includes('elder') || h.roles.includes('priest')) &&
        storyDevotionOf(h, story.id) >= CANON_DEVOTION_MIN,
    );
    if (devoted) return story;
  }
  return null;
}

/** C-CANON 3: set belief voiceFinished on every living member of a closed people. */
export function checkClosedCanon(state: WorldState): void {
  for (const people of state.people) {
    const story = closedCanonStoryFor(state, people.id);
    if (!story) continue;
    for (const h of state.humans) {
      if (h.alive && h.peopleId === people.id) {
        h.belief.voiceFinished = true;
        if (h.belief.closedCanonStoryId === undefined) h.belief.closedCanonStoryId = story.id;
      }
    }
  }
}

/** C-CANON 3: Eco p = clamp(0.3 + 0.4·pride + 0.2·devotion, 0, 0.95). */
export function denounceChanceFor(elder: Human, devotion: number): number {
  const p =
    DENOUNCE_BASE +
    DENOUNCE_PRIDE_WEIGHT * (elder.traits.pride ?? 0) +
    DENOUNCE_DEVOTION_WEIGHT * clamp01(devotion);
  return Math.max(0, Math.min(0.95, p));
}

/**
 * C-CANON 3: when a new messenger preaches to a closed people, each of its
 * elders gets DECIDE denounce_messenger.
 */
export function requestDenouncementsForPreach(
  state: WorldState,
  speaker: Human,
  listeners: readonly Human[],
): void {
  checkClosedCanon(state);
  const closedPeoples = new Set<number>();
  for (const l of listeners) if (l.belief.voiceFinished) closedPeoples.add(l.peopleId);
  for (const peopleId of [...closedPeoples].sort((a, b) => a - b)) {
    const story = closedCanonStoryFor(state, peopleId);
    const fallbackStoryId = state.humans.find(
      (h) =>
        h.alive &&
        h.peopleId === peopleId &&
        h.belief.voiceFinished === true &&
        h.belief.closedCanonStoryId !== undefined,
    )?.belief.closedCanonStoryId;
    const storyId = story?.id ?? fallbackStoryId ?? null;
    const elders = state.humans
      .filter(
        (h) =>
          h.alive &&
          h.peopleId === peopleId &&
          h.roles.includes('elder') &&
          h.id !== speaker.id,
      )
      .sort((a, b) => a.id - b.id);
    for (const elder of elders) {
      if (
        state.mindRequests.some(
          (r) =>
            r.kind === 'DECIDE' &&
            r.payload.decision === 'denounce_messenger' &&
            r.subjects.includes(elder.id) &&
            r.payload.messengerId === speaker.id,
        )
      ) {
        continue;
      }
      const devotion = storyId !== null ? storyDevotionOf(elder, storyId) : 0;
      createMindRequest(
        state,
        'DECIDE',
        [elder],
        {
          decision: 'denounce_messenger',
          messengerId: speaker.id,
          messengerName: speaker.name,
          storyId,
          devotion,
          denounceChance: denounceChanceFor(elder, devotion),
          questionText: `${speaker.name} says the voice speaks again, to them. Your people keep the old words. What do you tell them?`,
          options: [
            { id: 'denounce', label: 'denounce' },
            { id: 'listen', label: 'listen' },
            { id: 'say_nothing', label: 'say nothing' },
          ],
          deadlineTick: state.tick + 24,
        },
        { priority: 2 },
      );
    }
  }
}

/**
 * C-CANON 3: a denounced messenger: event messenger_denounced; p_follow × 0.3
 * for 60 days (read in followChance); one witness may INCITE a mob (p 0.3).
 */
export function denounceMessenger(state: WorldState, elder: Human, messenger: Human): void {
  emit(state, 'messenger_denounced', { elderId: elder.id, messengerId: messenger.id });
  (state.denouncements ??= []).push({
    elderId: elder.id,
    messengerId: messenger.id,
    peopleId: elder.peopleId,
    tick: state.tick,
  });
  // one witness (a listener of the preaching, else any adult of the people)
  const lastPreach = [...(state.preachingLog ?? [])]
    .reverse()
    .find((p) => p.speakerId === messenger.id);
  const listenerIds = new Set(lastPreach?.listenerIds ?? []);
  const candidates = state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== elder.id &&
        h.id !== messenger.id &&
        h.peopleId === elder.peopleId &&
        ageOf(h, state.tick) >= 16,
    )
    .sort((a, b) => a.id - b.id);
  const witness = candidates.find((h) => listenerIds.has(h.id)) ?? candidates[0];
  if (!witness) return;
  const rng = new Rng([...(state.rng.social ?? [0, 0, 0, 0])] as [number, number, number, number]);
  const rolls = rng.next() < DENOUNCE_INCITE_CHANCE;
  state.rng.social = rng.s;
  if (rolls) incite(state, witness, messenger);
}

/** DECIDE denounce_messenger result. */
export function resolveDenounce(
  state: WorldState,
  elder: Human,
  messengerId: number,
  choice: string,
): void {
  if (!/denounce/i.test(choice) || /\b(keep|silent|refuse|decline|no|not)\b/i.test(choice)) return;
  const messenger = state.humans.find((h) => h.id === messengerId && h.alive);
  if (!messenger) return;
  denounceMessenger(state, elder, messenger);
}

/** C-CANON 3: x 0.3 for 60 days after an elder of the listener's people denounced. */
export function denounceMultiplier(state: WorldState, listener: Human, messengerId: number): number {
  const cutoff = state.tick - DENOUNCE_FOLLOW_DAYS * TICKS_PER_DAY;
  const active = (state.denouncements ?? []).some(
    (d) =>
      d.messengerId === messengerId &&
      d.peopleId === listener.peopleId &&
      d.tick > cutoff,
  );
  return active ? DENOUNCE_FOLLOW_MULT : 1;
}
