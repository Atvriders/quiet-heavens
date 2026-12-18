import { emit } from '../core/events.js';
import type { ArtifactState, StoryState, WorldState } from '../core/state.js';
import { countItem, removeItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';
import { versionOf } from '../story/stories.js';

/** The highest-importance story this person holds a version of. */
export function bestStoryToWrite(state: WorldState, h: Human): StoryState | null {
  const held = state.stories.filter((s) => versionOf(s, h.id) !== undefined);
  if (held.length === 0) return null;
  held.sort((a, b) => b.importance - a.importance || a.id - b.id);
  return held[0]!;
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
