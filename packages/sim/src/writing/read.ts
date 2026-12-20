import type { ArtifactState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { fidelity as fidelityOf } from '../story/fidelity.js';
import { receiveStory, versionOf } from '../story/stories.js';

/** The nearest tablet or stele with a text within range. */
export function inscriptionNear(state: WorldState, h: Human, range: number): ArtifactState | null {
  return (
    state.artifacts.find(
      (a) =>
        (a.kind === 'tablet' || a.kind === 'stele') &&
        typeof a.text === 'string' &&
        a.text.length > 0 &&
        Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) <= range,
    ) ?? null
  );
}

/**
 * READ (C-STORY): only a WRITING-capable reader can read; the version is
 * marked written and carries the inscription's fidelity (F of its exact text).
 */
export function readInscription(state: WorldState, h: Human, artifact: ArtifactState): boolean {
  if (!h.knowledge.includes('WRITING')) return false;
  if (typeof artifact.text !== 'string' || artifact.text.length === 0) return false;
  const story = artifact.storyId !== undefined ? state.stories.find((s) => s.id === artifact.storyId) : undefined;
  if (!story) return false;
  const f = artifact.fidelity ?? fidelityOf(artifact.text, story.originalText);
  receiveStory(state, story, h, artifact.text, { fidelity: f, fromId: artifact.makerId, written: true });
  return true;
}

/** Convenience for tests: is this person WRITING-capable and did they already read it? */
export function hasReadInscription(state: WorldState, h: Human, artifact: ArtifactState): boolean {
  if (artifact.storyId === undefined) return false;
  const story = state.stories.find((s) => s.id === artifact.storyId);
  if (!story) return false;
  const v = versionOf(story, h.id);
  return v !== undefined && v.written === true;
}
