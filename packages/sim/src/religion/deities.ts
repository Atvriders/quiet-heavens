import { Rng } from '@qh/contracts';
import type { DeityDomain } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { ArtifactState, DeityState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { sampleWords } from '../lexicon/coin.js';
import { createMindRequest } from '../mind/triggers.js';

/** C-RELIGION: an idol's site is "by the river" within this many tiles. */
export const IDOL_RIVER_RANGE = 5;
/** C-REVELATION: how far a carved idol looks for the stone it came from. */
export const IDOL_SOURCE_RANGE = 8;

export interface DeityInput {
  name: string;
  gloss: string;
  domain: DeityDomain;
  peopleId: number;
  origin: DeityState['origin'];
}

export function createDeity(state: WorldState, input: DeityInput): DeityState {
  const deity: DeityState = {
    id: ++state.counters.deity!,
    name: input.name,
    gloss: input.gloss,
    domain: input.domain,
    peopleId: input.peopleId,
    bornTick: state.tick,
    origin: input.origin,
    store: [],
  };
  state.deities.push(deity);
  emit(state, 'deity.born', {
    deityId: deity.id,
    name: deity.name,
    gloss: deity.gloss,
    domain: deity.domain,
  });
  return deity;
}

/** C-RELIGION: is the site within 5 tiles of the river? */
export function nearRiver(state: WorldState, x: number, y: number): boolean {
  const map = state.map;
  if (!map) return false;
  const size = map.size;
  for (let dy = -IDOL_RIVER_RANGE; dy <= IDOL_RIVER_RANGE; dy++) {
    for (let dx = -IDOL_RIVER_RANGE; dx <= IDOL_RIVER_RANGE; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      if (map.riverMask[ny * size + nx] === 1) return true;
    }
  }
  return false;
}

/** C-RELIGION Eco domain: river by the site, else sun | stone | sky with the religion stream. */
export function ecoDeityDomain(state: WorldState, x: number, y: number): DeityDomain {
  if (nearRiver(state, x, y)) return 'river';
  const rng = new Rng([...state.rng.religion!] as [number, number, number, number]);
  const pick = rng.pick(['sun', 'stone', 'sky'] as const);
  state.rng.religion = rng.s;
  return pick;
}

/** C-REVELATION: a stone's flaw maps onto the body of the idol carved from it. */
export const IDOL_FLAW_TEXT: Record<string, string> = {
  'a crack runs from its upper left to its centre': 'a crack runs inside from the left shoulder to the heart',
  'a pocket of red crystal sits at its heart': 'a pocket of red crystal sits inside its chest',
  'the stone is hollow where the rain got in': 'the figure is hollow inside, where the rain got in',
  'a vein of white quartz runs through its foot': 'a vein of white quartz runs through its left foot',
  'it split once and was mended by pressure, not by hands': 'a seam runs inside it, mended by pressure, not by hands',
  'a fossil shell is pressed into its face': 'a fossil shell is pressed into its face',
};

export function mapFlawToIdol(stoneFlaw: string): string {
  return IDOL_FLAW_TEXT[stoneFlaw] ?? stoneFlaw.replace(/\bits\b/g, 'its body');
}

function stoneFlawSource(state: WorldState, h: Human): { nodeId: number; text: string } | null {
  let best: { nodeId: number; text: string; d: number } | null = null;
  for (const fact of state.facts) {
    if (fact.kind !== 'flaw' || fact.object.kind !== 'node' || fact.object.id === undefined) continue;
    const node = state.nodes.find((n) => n.id === fact.object.id && n.kind === 'stone');
    if (!node) continue;
    const d = Math.max(Math.abs(node.x - h.x), Math.abs(node.y - h.y));
    if (d > IDOL_SOURCE_RANGE) continue;
    if (!best || d < best.d || (d === best.d && node.id < best.nodeId)) best = { nodeId: node.id, text: fact.text, d };
  }
  return best ? { nodeId: best.nodeId, text: best.text } : null;
}

/**
 * CARVE completion (C-RELIGION): an idol appears, the source stone's hidden
 * flaw moves onto its body (C-REVELATION), and the carver names the new deity
 * through a NAME request.
 */
export function carveIdol(state: WorldState, h: Human): ArtifactState {
  const artifact: ArtifactState = {
    id: ++state.counters.artifact!,
    kind: 'idol',
    makerId: h.id,
    x: h.x,
    y: h.y,
    createdTick: state.tick,
    deityId: null,
  };
  state.artifacts.push(artifact);
  emit(state, 'artifact.made', { artifactId: artifact.id, kind: 'idol', makerId: h.id });
  const source = stoneFlawSource(state, h);
  if (source) {
    artifact.sourceNodeId = source.nodeId;
    state.facts.push({
      id: ++state.counters.fact!,
      object: { kind: 'artifact', id: artifact.id },
      kind: 'flaw',
      text: mapFlawToIdol(source.text),
      revealBy: 'BREAK',
      revealed: false,
      revealedTick: null,
    });
  }
  createMindRequest(
    state,
    'NAME',
    [h],
    {
      artifactId: artifact.id, nearRiver: nearRiver(state, artifact.x, artifact.y),
      nameQuestion: 'You carved the figure of a god. Name the god.', exampleWords: sampleWords(state, h.peopleId, `god:${artifact.id}`),
    },
    { priority: 1 },
  );
  return artifact;
}
