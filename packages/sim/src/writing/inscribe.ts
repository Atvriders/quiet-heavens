import { emit } from '../core/events.js';
import type { ArtifactState, StoryState, WorldState } from '../core/state.js';
import { countItem, removeItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';
import { versionOf } from '../story/stories.js';

const WRITTEN_NEAR = 12;

/** ext: r6 C-STORY: the stories this person could write down, the weightiest first. What they have written themselves, or what stands in
 * stone or clay within 12 tiles, comes last: a warned village once carved the same sentence 57 times. */
function storiesToWrite(state: WorldState, h: Human): { story: StoryState; written: boolean }[] {
  const written = new Set(
    state.artifacts
      .filter((a) => (a.kind === 'stele' || a.kind === 'tablet') && (a.makerId === h.id || Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) <= WRITTEN_NEAR))
      .map((a) => a.storyId),
  );
  return state.stories
    .filter((s) => versionOf(s, h.id) !== undefined)
    .map((story) => ({ story, written: written.has(story.id) }))
    .sort((a, b) => Number(a.written) - Number(b.written) || b.story.importance - a.story.importance || a.story.id - b.story.id);
}

/** The weightiest story this person holds a version of; one that is not written near them yet goes before the others. */
export function bestStoryToWrite(state: WorldState, h: Human): StoryState | null {
  return storiesToWrite(state, h)[0]?.story ?? null;
}

/** Does this person hold a story of importance 8 or more that is not written near them yet? */
export function hasStoryToWrite(state: WorldState, h: Human): boolean {
  const best = storiesToWrite(state, h)[0];
  return best !== undefined && !best.written && best.story.importance >= 8;
}

/**
 * WRITE (C-STORY written versions): a stele (stone 4) or tablet (clay 2)
 * carries the writer's version exactly, emits inscription.made, and records
 * the story it preserves.
 */
export function writeInscription(state: WorldState, h: Human): ArtifactState | null {
  const story = bestStoryToWrite(state, h);
  if (!story) return null;
  const version = versionOf(story, h.id);
  if (!version) return null;
  const kind: 'stele' | 'tablet' | null = countItem(h, 'stone') >= 4 ? 'stele' : countItem(h, 'clay') >= 2 ? 'tablet' : null;
  if (!kind) return null;
  if (kind === 'stele') removeItem(h, 'stone', 4);
  else removeItem(h, 'clay', 2);
  const artifact: ArtifactState = {
    id: ++state.counters.artifact!,
    kind,
    makerId: h.id,
    x: h.x,
    y: h.y,
    createdTick: state.tick,
    deityId: null,
    text: version.text,
    storyId: story.id,
  };
  state.artifacts.push(artifact);
  emit(state, 'artifact.made', { artifactId: artifact.id, kind, makerId: h.id });
  emit(state, 'inscription.made', { artifactId: artifact.id, text: artifact.text, makerId: h.id });
  return artifact;
}
