import { clipText } from '@qh/contracts';
import type { MindRequest } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { StoryState, WorldState } from '../core/state.js';
import { ageOf } from '../humans/model.js';
import type { Human } from '../humans/model.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import { fidelity as fidelityOf } from './fidelity.js';
import { cutToBudget, deterministicTruncate, retellBudget, retellRate } from './retell.js';
import { hasRelicForStory } from '../items/relics.js';
import { tellOfWater } from '../flood/warned.js';

/** Importance of the memory made when someone hears a story version. */
export const STORY_MEMORY_IMPORTANCE = 6;

export type StoryVersion = StoryState['versions'][number];

export function versionOf(story: StoryState, holderId: number): StoryVersion | undefined {
  return story.versions.find((v) => v.holderId === holderId);
}

/** A short title for prompts: the first words of the original text. */
export function storyTitle(story: StoryState): string {
  const full = story.originalText.trim();
  const words = full.split(/\s+/);
  if (words.length <= 6) return full;
  return `${words.slice(0, 6).join(' ')}…`;
}

/** The C-STORY budget one listener keeps of the teller's version. */
export function listenerBudget(state: WorldState, teller: Human, listener: Human, tellerText: string): number {
  const r = retellRate({
    memoryDecay: state.config.memoryDecay,
    tellerGeneration: teller.generation,
    listenerGeneration: listener.generation,
    tellerAge: ageOf(teller, state.tick),
    listenerAge: ageOf(listener, state.tick),
  });
  return retellBudget(tellerText, r);
}

/**
 * C-STORY: a person keeps the highest-fidelity version they have received. A
 * worse version heard later is stored as a memory but doesn't replace it.
 */
export function receiveStory(
  state: WorldState,
  story: StoryState,
  listener: Human,
  text: string,
  opts: { fidelity?: number; fromId: number | null; written: boolean; memory?: boolean },
): StoryVersion {
  const f = opts.fidelity ?? fidelityOf(text, story.originalText);
  const existing = versionOf(story, listener.id);
  let kept: StoryVersion;
  if (!existing) {
    kept = {
      holderId: listener.id,
      text,
      fidelity: f,
      generation: listener.generation,
      learnedTick: state.tick,
      fromId: opts.fromId,
      written: opts.written,
    };
    story.versions.push(kept);
  } else if (f > existing.fidelity || (opts.written && f >= existing.fidelity)) {
    existing.text = text;
    existing.fidelity = f;
    existing.generation = listener.generation;
    existing.learnedTick = state.tick;
    existing.fromId = opts.fromId;
    existing.written = opts.written;
    kept = existing;
  } else {
    kept = existing;
  }
  if (opts.memory !== false) {
    emitMemoryWrite(state, listener.id, {
      kind: 'story',
      text: `Heard a story: "${clipText(text, 200)}"`,
      importance: STORY_MEMORY_IMPORTANCE,
      people: opts.fromId !== null ? [opts.fromId] : [],
      tags: ['story'],
    });
  }
  emit(state, 'story.retold', { storyId: story.id, fromId: opts.fromId ?? 0, toId: listener.id, fidelity: f });
  return kept;
}

/** Listeners within range who lack the story or hold it at lower fidelity. */
export function listenersFor(state: WorldState, teller: Human, story: StoryState, radius = 3): Human[] {
  const tellerVersion = versionOf(story, teller.id);
  if (!tellerVersion) return [];
  return state.humans.filter((o) => {
    if (o.id === teller.id || !o.alive) return false;
    if (Math.max(Math.abs(o.x - teller.x), Math.abs(o.y - teller.y)) > radius) return false;
    const held = versionOf(story, o.id);
    return !held || held.fidelity < tellerVersion.fidelity;
  });
}

/** A story this teller holds that this one listener lacks or holds worse (importance first, then id). */
export function bestStoryForListener(state: WorldState, teller: Human, listener: Human): StoryState | null {
  const tellerBest: Array<{ story: StoryState; fidelity: number }> = [];
  for (const story of state.stories) {
    const tell = versionOf(story, teller.id);
    if (!tell) continue;
    const held = versionOf(story, listener.id);
    if (!held || held.fidelity < tell.fidelity) tellerBest.push({ story, fidelity: tell.fidelity });
  }
  if (tellerBest.length === 0) return null;
  tellerBest.sort((a, b) => b.story.importance - a.story.importance || a.story.id - b.story.id);
  return tellerBest[0]!.story;
}

/** The best story to tell within range, with the listeners who need it. */
export function bestStoryToTell(
  state: WorldState,
  teller: Human,
  radius = 3,
): { story: StoryState; listeners: Human[] } | null {
  const candidates: Array<{ story: StoryState; listeners: Human[] }> = [];
  for (const story of state.stories) {
    if (!versionOf(story, teller.id)) continue;
    const listeners = listenersFor(state, teller, story, radius);
    if (listeners.length > 0) candidates.push({ story, listeners });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.story.importance - a.story.importance || a.story.id - b.story.id);
  return candidates[0]!;
}

/**
 * Tell a story without a RETELL call (C-HABITS storyTold): the listener
 * receives the speaker's version through the C-STORY budget rule, using
 * deterministic truncation.
 */
export function tellStoryDirect(state: WorldState, teller: Human, listener: Human, story: StoryState): StoryVersion | null {
  const tell = versionOf(story, teller.id);
  if (!tell) return null;
  const version = hasRelicForStory(teller, story.id)
    ? receiveStory(state, story, listener, tell.text, {
        fidelity: tell.fidelity,
        fromId: teller.id,
        written: false,
      })
    : receiveStory(state, story, listener, deterministicTruncate(tell.text, listenerBudget(state, teller, listener, tell.text)), {
        fromId: teller.id,
        written: false,
      });
  tellOfWater(state, teller, listener);
  return version;
}

/**
 * TELL_STORY: ask for a RETELL of the teller's version for these listeners.
 * budgetWords is the largest listener budget; applyRetell cuts each copy to
 * that listener's own budget (C-STORY).
 */
export function requestRetell(state: WorldState, teller: Human, story: StoryState, listeners: Human[]): MindRequest | null {
  const tell = versionOf(story, teller.id);
  if (!tell || listeners.length === 0) return null;
  const budgetWords = Math.max(...listeners.map((l) => listenerBudget(state, teller, l, tell.text)));
  return createMindRequest(
    state,
    'RETELL',
    [teller],
    {
      storyId: story.id,
      storyTitle: storyTitle(story),
      tellerVersion: tell.text,
      listenerIds: listeners.map((l) => l.id),
      listenerNames: listeners.map((l) => l.name),
      budgetWords,
    },
    { priority: 3 },
  );
}

/**
 * Apply a RETELL output: every listener gets the output cut to their own
 * C-STORY budget (online output longer than the budget is cut at the budget).
 */
export function applyRetellText(
  state: WorldState,
  teller: Human,
  story: StoryState,
  listenerIds: number[],
  outputText: string,
  opts: { budgetOverrideText?: string } = {},
): void {
  const tell = versionOf(story, teller.id);
  const basis = opts.budgetOverrideText ?? tell?.text ?? outputText;
  for (const id of listenerIds) {
    const listener = state.humans.find((o) => o.id === id && o.alive);
    if (!listener) continue;
    if (hasRelicForStory(teller, story.id)) {
      receiveStory(state, story, listener, outputText, {
        fidelity: tell?.fidelity,
        fromId: teller.id,
        written: false,
      });
      tellOfWater(state, teller, listener);
      continue;
    }
    const budget = listenerBudget(state, teller, listener, basis);
    receiveStory(state, story, listener, cutToBudget(outputText, budget), { fromId: teller.id, written: false });
    tellOfWater(state, teller, listener);
  }
}
