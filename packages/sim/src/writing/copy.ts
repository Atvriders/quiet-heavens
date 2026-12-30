import { Rng, calendarAt } from '@qh/contracts';
import type { ArtifactState, SettlementState, StoryState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, clamp01 } from '../humans/model.js';
import { countItem, removeItem } from '../humans/items.js';
import { emit } from '../core/events.js';
import { fidelity as fidelityOf } from '../story/fidelity.js';
import { receiveStory, versionOf } from '../story/stories.js';
import { adjustRespect, getRegardRaw } from '../social/relationships.js';

/** ext: r3 C-CANON: copy drift and checking constants. */
export const COPY_FIDELITY_BASE = 0.03;
export const COPY_FIDELITY_DILIGENCE = 0.05;
export const CHECK_COPY_RANGE = 2;
export const CHECK_COPY_WITNESS_TILES = 10;
export const RECITATION_RADIUS = 10;
export const RECITATION_CHANCE = 0.5;
export const SETTLEMENT_STELE_RANGE = 10;

/** C-CANON 2: f = parent fidelity − 0.03 − 0.05·(1 − diligence), clamped to [0,1]. */
export function copyFidelity(parentFidelity: number, diligence: number): number {
  return clamp01(parentFidelity - COPY_FIDELITY_BASE - COPY_FIDELITY_DILIGENCE * (1 - clamp01(diligence)));
}

/** A tablet's explicit fidelity, or F(text, original) for an original inscription. */
export function artifactFidelity(artifact: ArtifactState, story: StoryState): number {
  if (typeof artifact.fidelity === 'number') return clamp01(artifact.fidelity);
  return fidelityOf(artifact.text ?? '', story.originalText);
}

/**
 * C-CANON 2: dropped or swapped words follow C-STORY. The copy loses the word
 * at floor(len · 0.618) (the C-STORY removal index) and, unless very diligent,
 * two neighbours trade places.
 */
export function driftCopyText(text: string, diligence: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return text;
  const out = [...words];
  out.splice(Math.floor(out.length * 0.618), 1);
  if (out.length >= 4 && diligence < 0.85) {
    const si = Math.min(out.length - 2, Math.floor(out.length * 0.382));
    const tmp = out[si]!;
    out[si] = out[si + 1]!;
    out[si + 1] = tmp;
  }
  return out.join(' ');
}

function maxDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/** The nearest inscription (stele or tablet) with a story within range. */
export function copyableInscriptionNear(
  state: WorldState,
  h: Human,
  range: number,
): ArtifactState | null {
  let best: ArtifactState | null = null;
  let bestDist = Infinity;
  for (const a of state.artifacts) {
    if (a.kind !== 'stele' && a.kind !== 'tablet') continue;
    if (typeof a.text !== 'string' || a.text.length === 0) continue;
    if (a.storyId === undefined) continue;
    if (!state.stories.some((s) => s.id === a.storyId)) continue;
    const d = maxDist(a.x, a.y, h.x, h.y);
    if (d > range) continue;
    if (d < bestDist || (d === bestDist && best !== null && a.id < best.id)) {
      best = a;
      bestDist = d;
    }
  }
  return best;
}

/** C-CANON 2: COPY an inscription onto a tablet (clay 2, work 6). */
export function copyInscription(
  state: WorldState,
  h: Human,
  parent: ArtifactState,
): ArtifactState | null {
  if (!h.knowledge.includes('WRITING')) return null;
  if (typeof parent.text !== 'string' || parent.text.length === 0) return null;
  if (parent.storyId === undefined) return null;
  const story = state.stories.find((s) => s.id === parent.storyId);
  if (!story) return null;
  if (countItem(h, 'clay') < 2) return null;
  removeItem(h, 'clay', 2);
  const diligence = clamp01(h.traits.diligence ?? 0.5);
  const f = copyFidelity(artifactFidelity(parent, story), diligence);
  const text = driftCopyText(parent.text, diligence);
  const tablet: ArtifactState = {
    id: ++state.counters.artifact!,
    kind: 'tablet',
    makerId: h.id,
    x: h.x,
    y: h.y,
    createdTick: state.tick,
    deityId: null,
    text,
    storyId: story.id,
    copyOfArtifactId: parent.copyOfArtifactId ?? parent.id,
    fidelity: f,
    peopleId: h.peopleId,
    condition: 100,
  };
  state.artifacts.push(tablet);
  emit(state, 'artifact.made', { artifactId: tablet.id, kind: 'tablet', makerId: h.id });
  emit(state, 'inscription.made', { artifactId: tablet.id, text, makerId: h.id });
  return tablet;
}

/** A tablet copy within range of the checker and its original (both ≤ 2 tiles). */
export function checkableCopyNear(
  state: WorldState,
  h: Human,
  range: number,
): { tablet: ArtifactState; original: ArtifactState } | null {
  for (const tablet of state.artifacts) {
    if (tablet.kind !== 'tablet') continue;
    if (tablet.copyOfArtifactId === undefined) continue;
    if (typeof tablet.text !== 'string' || tablet.text.length === 0) continue;
    if (maxDist(tablet.x, tablet.y, h.x, h.y) > range) continue;
    const original = state.artifacts.find((a) => a.id === tablet.copyOfArtifactId);
    if (!original || typeof original.text !== 'string' || original.text.length === 0) continue;
    if (maxDist(tablet.x, tablet.y, original.x, original.y) > range) continue;
    return { tablet, original };
  }
  return null;
}

/**
 * C-CANON 2: CHECK_COPY. If the tablet differs from its original, emit
 * copy_error_found, the checker gains curiosity +0.05 and respect +5 from
 * witnesses, and the copy is corrected to 1.0. A clean check emits nothing.
 */
export function checkCopy(
  state: WorldState,
  h: Human,
  tablet: ArtifactState,
  original: ArtifactState,
): boolean {
  if (typeof tablet.text !== 'string' || typeof original.text !== 'string') return false;
  if (tablet.text === original.text) return false;
  tablet.text = original.text;
  tablet.fidelity = 1;
  emit(state, 'copy_error_found', { checkerId: h.id, tabletId: tablet.id });
  h.traits.curiosity = clamp01((h.traits.curiosity ?? 0.5) + 0.05);
  const witnessIds: number[] = [];
  for (const o of state.humans) {
    if (!o.alive || o.id === h.id) continue;
    if (maxDist(o.x, o.y, h.x, h.y) > CHECK_COPY_WITNESS_TILES) continue;
    const r = getRegardRaw(state, o.id, h.id);
    const before = r.respect;
    r.respect = Math.min(100, (r.respect ?? 0) + 5);
    adjustRespect(state, r, before);
    witnessIds.push(o.id);
  }
  (state.copyCheckLog ??= []).push({
    checkerId: h.id,
    tabletId: tablet.id,
    tick: state.tick,
    witnessIds,
  });
  return true;
}

function isRecitationStele(state: WorldState, a: ArtifactState, settlement: SettlementState): boolean {
  if (a.kind !== 'stele') return false;
  if (typeof a.text !== 'string' || a.text.length === 0) return false;
  if (a.storyId === undefined) return false;
  const story = state.stories.find((s) => s.id === a.storyId);
  if (!story) return false;
  if (story.originKind !== 'creator_message' && story.originKind !== 'commandment') return false;
  if (a.peopleId !== undefined && a.peopleId !== settlement.peopleId) return false;
  return maxDist(a.x, a.y, settlement.x, settlement.y) <= SETTLEMENT_STELE_RANGE;
}

/**
 * C-CANON 1: at dawn adults within 10 tiles of a settlement's inscribed stele
 * of a dead messenger's or Creator message gather (p 0.5 each) and hear it
 * read; their fidelity for that story is set to 1.0. At most once per
 * settlement per day.
 */
export function recitationDawn(state: WorldState): void {
  const dayIndex = calendarAt(state.tick).dayIndex;
  for (const settlement of [...state.settlements].sort((a, b) => a.id - b.id)) {
    if (settlement.lastRecitationDay === dayIndex) continue;
    const candidates = state.artifacts
      .filter((a) => isRecitationStele(state, a, settlement))
      .sort(
        (a, b) =>
          maxDist(a.x, a.y, settlement.x, settlement.y) -
            maxDist(b.x, b.y, settlement.x, settlement.y) || a.id - b.id,
      );
    const stele = candidates[0];
    if (!stele) continue;
    const story = state.stories.find((s) => s.id === stele.storyId)!;
    const adults = state.humans
      .filter(
        (h) =>
          h.alive &&
          ageOf(h, state.tick) >= 16 &&
          maxDist(h.x, h.y, stele.x, stele.y) <= RECITATION_RADIUS,
      )
      .sort((a, b) => a.id - b.id);
    if (adults.length === 0) continue;
    const rng = new Rng([...(state.rng.utility ?? [0, 0, 0, 0])] as [number, number, number, number]);
    const attendees: Human[] = [];
    for (const h of adults) {
      if (rng.next() < RECITATION_CHANCE) attendees.push(h);
    }
    state.rng.utility = rng.s;
    if (attendees.length === 0) continue;
    const attendeeIds: number[] = [];
    for (const h of attendees) {
      receiveStory(state, story, h, story.originalText, {
        fidelity: 1,
        fromId: stele.makerId,
        written: true,
        memory: false,
      });
      const v = versionOf(story, h.id);
      if (v) {
        v.fidelity = 1;
        v.text = story.originalText;
        v.written = true;
        v.learnedTick = state.tick;
      }
      attendeeIds.push(h.id);
    }
    settlement.lastRecitationDay = dayIndex;
    emit(state, 'recitation', { settlementId: settlement.id, storyId: story.id, attendeeIds });
  }
}
