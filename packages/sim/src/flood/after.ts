import type { StoryState, WorldState } from '../core/state.js';
import { ageOf } from '../humans/model.js';
import { waterMoment } from './moments.js';

/** ext: r6 C-FLOOD §10 — the words of the story the great water leaves behind. */
export function floodStoryText(lost: number, aboard: number, inside: number, high = 1): string {
  const parts = ['The great water came over the land.'];
  parts.push(lost > 0 ? (lost === 1 ? 'It took one of us.' : `It took ${lost} of us.`) : 'Nobody was lost.');
  if (aboard > 0) parts.push('Some of us lived on the great ship.');
  if (inside > 0) parts.push('Some of us lived in the high house.');
  const sheltered = aboard > 0 || inside > 0;
  if (high > 0) parts.push(`${sheltered ? 'The rest' : 'We'} went up to the high ground and waited until it went back.`);
  else parts.push(sheltered ? 'We waited there until it went back.' : 'It did not reach our homes, and then it went back.');
  return parts.join(' ');
}

/** ext: r6 C-FLOOD §10 — one story at fidelity 1 for every survivor over six, and land_back. */
export function rememberAfterFlood(state: WorldState, { lost, aboard, inside, high }: { lost: number; aboard: number; inside: number; high: number }): void {
  const survivors = state.humans.filter((h) => h.alive && ageOf(h, state.tick) > 6);
  const text = floodStoryText(lost, aboard, inside, high);
  state.counters.story = (state.counters.story ?? 0) + 1;
  const story: StoryState = {
    id: state.counters.story,
    originKind: 'event',
    originalText: text,
    originTick: state.tick,
    importance: 10,
    versions: survivors.map((h) => ({
      holderId: h.id,
      text,
      fidelity: 1,
      generation: h.generation,
      learnedTick: state.tick,
      fromId: null,
      written: false,
    })),
  };
  state.stories.push(story);
  for (const h of survivors) waterMoment(state, 'land_back', h);
}
