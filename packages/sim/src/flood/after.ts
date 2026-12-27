import type { StoryState, WorldState } from '../core/state.js';
import { ageOf } from '../humans/model.js';
import { waterMoment } from './moments.js';

/** ext: r6 C-FLOOD §10 — the words of the story the great water leaves behind. */
export function floodStoryText(lost: number, aboard: number, inside: number): string {
  const parts = ['The great water came over the land.'];
  parts.push(lost > 0 ? (lost === 1 ? 'It took one of us.' : `It took ${lost} of us.`) : 'Nobody was lost.');
  if (aboard > 0) parts.push('Some of us lived on the great ship.');
  if (inside > 0) parts.push('Some of us lived in the high house.');
  parts.push(
    aboard > 0 || inside > 0
      ? 'The rest went up to the high ground and waited until it went back.'
      : 'We went up to the high ground and waited until it went back.',
  );
  return parts.join(' ');
}

/** ext: r6 C-FLOOD §10 — one story at fidelity 1 for every survivor over six, and land_back. */
export function rememberAfterFlood(state: WorldState, lost: number, aboard: number, inside: number): void {
  const survivors = state.humans.filter((h) => h.alive && ageOf(h, state.tick) > 6);
  const text = floodStoryText(lost, aboard, inside);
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
