import { BIOMES, TICKS_PER_DAY, type SignObjectView } from '@qh/contracts';
import type { ArtifactState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { fromHome } from '../core/places.js';
import { invalidateNodeGrid } from '../core/nodesIndex.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import { recordIntervention } from './interventions.js';

const signMoved = 'a sign moved';

/** Summarize the move relative to its start, keeping the exact tiles in Ledger details. */
export function signMoveSummary({ fromX, fromY, toX, toY }: Record<string, unknown>): string {
  if (typeof fromX !== 'number' || typeof fromY !== 'number' || typeof toX !== 'number' || typeof toY !== 'number') {
    return signMoved;
  }
  return `${signMoved} ${fromHome(toX, toY, fromX, fromY, 'its old place')}`;
}

/** ext: r3 C-SIGNS — how the Creator names an object (and how it is refused). */
export type SignTargetKind = 'artifact' | 'node' | 'relic' | 'human';

/** C-SIGNS: how far a person recognises a moved sign. */
export const SIGN_RANGE = 3;
/** C-SIGNS: a prayer for a sign counts for this many days. */
export const SIGN_PRAYER_DAYS = 30;
const SIGN_PRAYER_RE = /\b(sign|omen|token|proof|prove|show me|show us)\b/i;

export class SignError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'SignError';
  }
}

/** C-SIGNS: land or the shallows (never deep water or a river). */
export function signDestinationAllowed(state: WorldState, x: number, y: number): boolean {
  const map = state.map;
  if (!map || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  const biome = BIOMES[map.biome[y * map.size + x]!] ?? '';
  return biome !== 'ocean' && biome !== 'lake' && biome !== 'river';
}

function factsAbout(
  state: WorldState,
  kind: 'artifact' | 'node',
  id: number,
): WorldState['facts'] {
  return state.facts.filter((f) => f.object.kind === kind && f.object.id === id);
}

function artifactHasHistory(state: WorldState, a: ArtifactState): boolean {
  if (a.kind === 'figure') return false;
  if (a.kind === 'idol') return true;
  return (
    a.text !== undefined ||
    a.storyId !== undefined ||
    factsAbout(state, 'artifact', a.id).length > 0
  );
}

function artifactLabel(state: WorldState, a: ArtifactState): string {
  if (a.kind === 'idol') {
    const deity =
      a.deityId !== null ? state.deities.find((d) => d.id === a.deityId) : undefined;
    return deity ? `an idol of ${deity.name}` : 'an idol';
  }
  if (a.kind === 'stele') return 'an inscribed stele';
  if (a.kind === 'tablet') return 'a clay tablet';
  return 'a figure';
}

/** C-SIGNS: the objects the Creator may move (the UI lists these). */
export function listMovableSigns(state: WorldState): SignObjectView[] {
  const out: SignObjectView[] = [];
  for (const a of state.artifacts) {
    if (!artifactHasHistory(state, a)) continue;
    out.push({
      kind: 'artifact',
      id: a.id,
      x: a.x,
      y: a.y,
      label: artifactLabel(state, a),
      facts: factsAbout(state, 'artifact', a.id).map((f) => f.text),
    });
  }
  for (const n of state.nodes) {
    if (n.kind !== 'stone') continue;
    const facts = factsAbout(state, 'node', n.id);
    if (facts.length === 0) continue;
    out.push({
      kind: 'node',
      id: n.id,
      x: n.x,
      y: n.y,
      label: 'a stone with a hidden flaw',
      facts: facts.map((f) => f.text),
    });
  }
  return out;
}

function addSighting(h: Human, kind: 'artifact' | 'node', id: number, tick: number): void {
  const seen = (h.seenSigns ??= []);
  const existing = seen.find((s) => s.kind === kind && s.id === id);
  if (existing) {
    existing.tick = tick;
  } else {
    seen.push({ kind, id, tick });
  }
  if (seen.length > 64) seen.splice(0, seen.length - 64);
}

/** C-SIGNS "saw it before": anyone near an object remembers having seen it. */
function recordSignSightings(state: WorldState): void {
  const objects = listMovableSigns(state);
  if (objects.length === 0) return;
  for (const h of state.humans) {
    if (!h.alive) continue;
    for (const obj of objects) {
      if (Math.max(Math.abs(h.x - obj.x), Math.abs(h.y - obj.y)) <= SIGN_RANGE) {
        addSighting(h, obj.kind, obj.id, state.tick);
      }
    }
  }
}

/** C-SIGNS daily pass: people notice the signs they stand beside. */
export function signsDaily(state: WorldState): void {
  recordSignSightings(state);
}

function holdsStory(state: WorldState, h: Human, storyId: number | undefined): boolean {
  if (storyId === undefined) return false;
  const story = state.stories.find((s) => s.id === storyId);
  return story !== undefined && story.versions.some((v) => v.holderId === h.id);
}

function holdsVoiceStory(state: WorldState, h: Human): boolean {
  return state.stories.some(
    (s) =>
      (s.originKind === 'creator_message' || s.originKind === 'commandment') &&
      s.versions.some((v) => v.holderId === h.id),
  );
}

function knowsFact(state: WorldState, h: Human, factIds: readonly number[]): boolean {
  if (factIds.length === 0) return false;
  const known = h.belief.knownFactIds ?? [];
  if (factIds.some((id) => known.includes(id))) return true;
  return h.belief.pendingFacts.some((p) => factIds.includes(p.factId));
}

function sawSignBefore(h: Human, kind: 'artifact' | 'node', id: number): boolean {
  return (h.seenSigns ?? []).some((s) => s.kind === kind && s.id === id);
}

function knewSignObject(
  state: WorldState,
  h: Human,
  kind: 'artifact' | 'node',
  id: number,
  artifact: ArtifactState | undefined,
): boolean {
  if (sawSignBefore(h, kind, id)) return true;
  const factIds = factsAbout(state, kind, id).map((f) => f.id);
  if (knowsFact(state, h, factIds)) return true;
  if (kind === 'artifact' && artifact !== undefined) {
    if (holdsStory(state, h, artifact.storyId)) return true;
  }
  return false;
}

function prayedForSign(state: WorldState, h: Human): boolean {
  return state.prayers.some(
    (p) =>
      p.humanId === h.id &&
      p.tick <= state.tick &&
      state.tick - p.tick <= SIGN_PRAYER_DAYS * TICKS_PER_DAY &&
      SIGN_PRAYER_RE.test(p.text),
  );
}

function recognise(
  state: WorldState,
  kind: 'artifact' | 'node',
  objectId: number,
  artifact: ArtifactState | undefined,
  x: number,
  y: number,
): void {
  const noun =
    kind === 'node'
      ? 'stone'
      : artifact?.kind === 'idol'
        ? 'idol'
        : artifact?.kind === 'tablet'
          ? 'tablet'
          : 'stele';
  const eventText = `The old ${noun} moved in the night. It stands here now.`;
  const memoryText = `The ${noun} I knew was somewhere else at dusk. It had moved in the night.`;
  const seenLog = (state.signSeenLog ??= []);
  for (const h of state.humans) {
    if (!h.alive) continue;
    if (Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) > SIGN_RANGE) continue;
    if (knewSignObject(state, h, kind, objectId, artifact)) {
      seenLog.push({ humanId: h.id, tick: state.tick });
      createMindRequest(
        state,
        'REACT',
        [h],
        { eventText, eventClass: 'sign_seen', salience: 9 },
        { priority: 0 },
      );
      emitMemoryWrite(state, h.id, {
        kind: 'observation',
        text: memoryText,
        importance: 9,
        people: [],
        tags: ['sign', 'sign_seen'],
      });
      if (prayedForSign(state, h) || holdsVoiceStory(state, h)) {
        h.belief.trustInVoice = Math.min(1, h.belief.trustInVoice + 0.3);
        h.belief.faith = Math.min(100, h.belief.faith + 10);
      }
      if (h.belief.awareness >= 1 && h.belief.awareness < 3) {
        const next = (h.belief.awareness + 1) as 2 | 3;
        h.belief.awareness = next;
        emit(state, 'awareness.changed', { humanId: h.id, level: next });
      }
    } else {
      createMindRequest(
        state,
        'REACT',
        [h],
        { eventText: 'A stone where none was.', eventClass: 'sign_seen', salience: 3 },
        { priority: 2 },
      );
    }
  }
}

/**
 * C-SIGNS: move an object with a history to a land/shallows tile. The object
 * keeps its facts and stories; people nearby recognise it (or see a stone).
 */
export function moveSign(
  state: WorldState,
  objectId: number,
  x: number,
  y: number,
  kind?: SignTargetKind,
): void {
  if (state.config.vows.noWonders) throw new SignError('vow_no_wonders');
  if (!signDestinationAllowed(state, x, y)) throw new SignError('sign_bad_destination');

  let artifact: ArtifactState | undefined;
  let node: WorldState['nodes'][number] | undefined;

  if (kind === 'human') {
    const h = state.humans.find((o) => o.id === objectId && o.alive);
    if (h) throw new SignError('sign_living');
    throw new SignError('sign_not_object');
  }
  if (kind === 'relic') {
    const holder = state.humans.find((h) =>
      h.inventory.some((slot) => slot.id === objectId && slot.relic !== undefined),
    );
    if (holder) throw new SignError('sign_carried');
    throw new SignError('sign_not_object');
  }
  if (kind === 'artifact') {
    artifact = state.artifacts.find((a) => a.id === objectId);
  } else if (kind === 'node') {
    node = state.nodes.find((n) => n.id === objectId);
  } else {
    // C-SIGNS body has only objectId: resolve an artifact, then a stone node,
    // then a living person or a carried thing so the refusal says why.
    artifact = state.artifacts.find((a) => a.id === objectId);
    if (!artifact) node = state.nodes.find((n) => n.id === objectId);
    if (!artifact && !node) {
      const h = state.humans.find((o) => o.id === objectId && o.alive);
      if (h) throw new SignError('sign_living');
      const holder = state.humans.find((p) =>
        p.inventory.some((slot) => slot.id === objectId && slot.relic !== undefined),
      );
      if (holder) throw new SignError('sign_carried');
      throw new SignError('sign_not_object');
    }
  }
  if (!artifact && !node) throw new SignError('sign_not_object');
  if (artifact) {
    if (!artifactHasHistory(state, artifact)) throw new SignError('sign_no_history');
  } else if (node) {
    if (node.kind !== 'stone' || factsAbout(state, 'node', node.id).length === 0) {
      throw new SignError('sign_no_history');
    }
  }

  // Remember who stood near the old place before it moves.
  recordSignSightings(state);

  const fromX = artifact ? artifact.x : node!.x;
  const fromY = artifact ? artifact.y : node!.y;
  if (artifact) {
    artifact.x = x;
    artifact.y = y;
  } else {
    node!.x = x | 0;
    node!.y = y | 0;
    invalidateNodeGrid(state);
  }
  emit(state, 'sign.moved', { objectId, fromX, fromY, toX: x, toY: y });
  const near = state.humans.filter((h) => h.alive && Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) <= 10).length;
  recordIntervention(state, 'sign', objectId, { place: { x, y }, witnesses: near });
  recognise(state, artifact ? 'artifact' : 'node', objectId, artifact, x, y);
}
