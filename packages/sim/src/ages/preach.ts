import type { WorldState, StoryState } from '../core/state.js';
import { emit } from '../core/events.js';
import { ageOf, type Human } from '../humans/model.js';
import { createMindRequest } from '../mind/triggers.js';
import { receiveStory } from '../story/stories.js';
import { PREACH_RADIUS, followChance, rollEcoFollow, setFollowerStatus } from './follow.js';
import { requestDenouncementsForPreach } from '../story/canon.js';
import { maybeRequestHuntDecisions } from '../groups/kingdom.js';
import { tellOfWater } from '../flood/warned.js';

const DEFAULT_MESSAGE = 'The voice speaks through me.';

function messengerMessage(state: WorldState, speaker: Human): { message: string; story: StoryState } {
  const held = state.stories
    .filter((s) => s.versions.some((v) => v.holderId === speaker.id))
    .sort((a, b) => b.importance - a.importance || a.id - b.id)[0];
  if (held) {
    const version = held.versions.find((v) => v.holderId === speaker.id)!;
    return { message: version.text, story: held };
  }
  const story: StoryState = {
    id: ++state.counters.story!,
    originKind: 'event',
    originalText: DEFAULT_MESSAGE,
    originTick: state.tick,
    importance: 5,
    versions: [
      { holderId: speaker.id, text: DEFAULT_MESSAGE, fidelity: 1, generation: speaker.generation, learnedTick: state.tick, fromId: null, written: false },
    ],
  };
  state.stories.push(story);
  return { message: DEFAULT_MESSAGE, story };
}

/**
 * C-MESSENGER PREACH: listeners within 6 tiles hear the message (salience 7),
 * receive a story version of it, and decide whether to follow. FOCAL/ACTIVE
 * listeners get a DECIDE follow_messenger; the rest roll the Eco rule.
 */
export function preach(state: WorldState, speaker: Human): void {
  const listeners = state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== speaker.id &&
        ageOf(h, state.tick) >= 12 &&
        Math.max(Math.abs(h.x - speaker.x), Math.abs(h.y - speaker.y)) <= PREACH_RADIUS,
    )
    .sort((a, b) => a.id - b.id);
  if (listeners.length === 0) return;
  const { message, story } = messengerMessage(state, speaker);
  for (const l of listeners) {
    receiveStory(state, story, l, message, { fromId: speaker.id, written: false, memory: true });
    tellOfWater(state, speaker, l);
    setFollowerStatus(state, l, speaker.id, 'heard');
  }
  emit(state, 'preaching.heard', { messengerId: speaker.id, listenerIds: listeners.map((l) => l.id) });
  (state.preachingLog ??= []).push({ speakerId: speaker.id, listenerIds: listeners.map((l) => l.id), tick: state.tick });
  // ext: r3 C-CANON 3: a closed people's elders decide about the new messenger.
  requestDenouncementsForPreach(state, speaker, listeners);
  // ext: r3 C-KINGDOM 5: preaching against a king's claim near his settlement.
  maybeRequestHuntDecisions(state, speaker);
  for (const l of listeners) {
    if (l.lod === 'FOCAL' || l.lod === 'ACTIVE') {
      createMindRequest(
        state,
        'DECIDE',
        [l],
        {
          decision: 'follow_messenger',
          messengerId: speaker.id,
          messengerName: speaker.name,
          joinChance: followChance(state, l, speaker),
          options: [
            { id: 'follow', label: 'follow' },
            { id: 'refuse', label: 'refuse' },
          ],
          deadlineTick: state.tick + 24,
        },
        { priority: 2 },
      );
    } else {
      rollEcoFollow(state, l, speaker);
    }
  }
}
