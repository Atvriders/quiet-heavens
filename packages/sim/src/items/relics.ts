import { Rng } from '@qh/contracts';
import type { ItemKind, RelicInfo } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { ArtifactState, WorldState } from '../core/state.js';
import type { Human, InventorySlot } from '../humans/model.js';
import { removeItem } from '../humans/items.js';
import { wholeSlot } from '../core/shapes.js';

/** C-RELICS constants. */
export const STONE_CHIP_CHANCE = 0.9;
export const PARTING_TOOL_CHANCE = 0.5;
export const RELIC_KIN_RANGE = 6;
export const RELIC_TOOL_KINDS = ['stone_knife', 'axe', 'spear', 'basket', 'pot'] as const;

function rngLife(state: WorldState): Rng {
  return new Rng([...state.rng.life!] as [number, number, number, number]);
}

function saveLife(state: WorldState, rng: Rng): void {
  state.rng.life = rng.s;
}

function within(x1: number, y1: number, x2: number, y2: number, r: number): boolean {
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)) <= r;
}

function isFollower(h: Human): boolean {
  return h.alive && h.belief.messenger.status === 'follower';
}

/** C-RELICS: an inscribed stele/tablet, or an idol whose story a follower holds. */
export function inscriptionStoryIdFor(state: WorldState, artifact: ArtifactState): number | null {
  if (artifact.storyId !== undefined && artifact.storyId !== null) return artifact.storyId;
  if (artifact.kind === 'stele' || artifact.kind === 'tablet') return artifact.storyId ?? null;
  if (artifact.kind === 'idol') {
    const deity = artifact.deityId !== null ? state.deities.find((d) => d.id === artifact.deityId) : undefined;
    for (const story of state.stories) {
      const heldByFollower = story.versions.some((v) => {
        const h = state.humans.find((x) => x.id === v.holderId);
        return h !== undefined && isFollower(h);
      });
      if (!heldByFollower) continue;
      const text = `${story.originalText} ${story.versions.map((v) => v.text).join(' ')}`.toLowerCase();
      if ((deity && text.includes(deity.name.toLowerCase())) || /\bidol\b/.test(text)) return story.id;
    }
  }
  return null;
}

function chipEligible(state: WorldState, artifact: ArtifactState): number | null {
  if (artifact.kind === 'figure') return null;
  if (artifact.kind === 'stele' || artifact.kind === 'tablet') {
    return artifact.storyId ?? inscriptionStoryIdFor(state, artifact);
  }
  if (artifact.kind === 'idol') return inscriptionStoryIdFor(state, artifact);
  return null;
}

export function hasRelicForStory(h: Human, storyId: number): boolean {
  return h.inventory.some((slot) => slot.relic?.storyId === storyId);
}

function makeRelicSlot(
  state: WorldState,
  holder: Human,
  item: string,
  relic: RelicInfo,
): InventorySlot {
  const id = ++state.counters.relic!;
  const slot = wholeSlot({
    item,
    qty: 1,
    acquiredTick: state.tick,
    id,
    relic: { ...relic, holders: [...new Set(relic.holders)] },
  });
  holder.inventory.push(slot);
  emit(state, 'relic.made', { itemId: id, holderId: holder.id, label: relic.label });
  return slot;
}

function firstFollowerNear(
  state: WorldState,
  x: number,
  y: number,
  radius: number,
  candidates?: number[],
): Human | null {
  const pool = state.humans
    .filter(
      (h) =>
        isFollower(h) &&
        within(h.x, h.y, x, y, radius) &&
        (candidates === undefined || candidates.includes(h.id)),
    )
    .sort((a, b) => a.id - b.id);
  return pool[0] ?? null;
}

/** C-RELICS rule 1: first follower within 6 takes a chip (Eco p 0.9). */
export function giveStoneChip(
  state: WorldState,
  artifact: ArtifactState,
  opts: { x?: number; y?: number; radius?: number; candidates?: number[]; chance?: number } = {},
): InventorySlot | null {
  const storyId = chipEligible(state, artifact);
  if (storyId === null) return null;
  const x = opts.x ?? artifact.x;
  const y = opts.y ?? artifact.y;
  const holder = firstFollowerNear(state, x, y, opts.radius ?? RELIC_KIN_RANGE, opts.candidates);
  if (!holder) return null;
  const rng = rngLife(state);
  const roll = rng.next();
  saveLife(state, rng);
  if (roll >= (opts.chance ?? STONE_CHIP_CHANCE)) return null;
  return makeRelicSlot(state, holder, 'stone', {
    kind: 'stone',
    label: `a chip of the ${artifact.kind}`,
    storyId,
    giverId: null,
    holders: [holder.id],
  });
}

/** A stele/tablet/idol is broken: chip first, then remove it. */
export function breakArtifactRelic(state: WorldState, artifact: ArtifactState): InventorySlot | null {
  const chip = giveStoneChip(state, artifact);
  state.artifacts = state.artifacts.filter((a) => a.id !== artifact.id);
  return chip;
}

/** Artifacts at/inside a burning structure: chip first, then removed. */
export function burnArtifactsAt(state: WorldState, x: number, y: number, radius = 1): InventorySlot[] {
  const chips: InventorySlot[] = [];
  for (const artifact of [...state.artifacts]) {
    if (!within(artifact.x, artifact.y, x, y, radius)) continue;
    if (chipEligible(state, artifact) === null) continue;
    const chip = giveStoneChip(state, artifact);
    if (chip) chips.push(chip);
    state.artifacts = state.artifacts.filter((a) => a.id !== artifact.id);
  }
  return chips;
}

/** C-RELICS rule 1: inscriptions left behind by an exodus give a chip to a follower near them. */
export function relicsLeftByExodus(state: WorldState, memberIds: number[]): InventorySlot[] {
  const chips: InventorySlot[] = [];
  for (const artifact of state.artifacts) {
    if (artifact.chipTaken) continue;
    if (chipEligible(state, artifact) === null) continue;
    if (!memberIds.some((id) => {
      const h = state.humans.find((x) => x.id === id && x.alive);
      return h !== undefined && within(h.x, h.y, artifact.x, artifact.y, RELIC_KIN_RANGE);
    })) continue;
    const chip = giveStoneChip(state, artifact, { candidates: memberIds });
    if (chip) {
      chips.push(chip);
      artifact.chipTaken = true;
    }
  }
  return chips;
}

/** The tool a person used most (action counts map onto tools). */
export function mostUsedTool(h: Human): string | null {
  const owned = RELIC_TOOL_KINDS.filter((t) => h.inventory.some((slot) => slot.item === t && slot.qty > 0));
  if (owned.length === 0) return null;
  const c = h.actionCounts;
  const score: Record<string, number> = {
    axe: (c.GATHER_WOOD ?? 0) + (c.BUILD ?? 0) + (c.CRAFT ?? 0),
    spear: (c.HUNT ?? 0) + (c.FISH ?? 0),
    stone_knife: (c.CARVE ?? 0) + (c.CRAFT ?? 0) + (c.BREAK ?? 0),
    basket: (c.FORAGE ?? 0) + (c.FISH ?? 0),
    pot: (c.COOK ?? 0),
  };
  return [...owned].sort((a, b) => (score[b] ?? 0) - (score[a] ?? 0))[0] ?? null;
}

function livingChildren(state: WorldState, parent: Human): Human[] {
  return parent.children
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined)
    .sort((a, b) => a.id - b.id);
}

function giftTool(
  state: WorldState,
  giver: Human,
  child: Human,
  tool: string,
  roll: number,
): InventorySlot | null {
  if (roll >= PARTING_TOOL_CHANCE) return null;
  if (!removeItem(giver, tool as ItemKind, 1)) return null;
  return makeRelicSlot(state, child, tool, {
    kind: 'tool',
    label: `${giver.name}'s ${tool.replaceAll('_', ' ')}`,
    storyId: null,
    giverId: giver.id,
    holders: [giver.id, child.id],
  });
}

/** C-RELICS rule 2: at an exodus departure, a parent may give their most-used tool. */
export function partingToolsAtExodus(state: WorldState, memberIds: number[]): InventorySlot[] {
  const out: InventorySlot[] = [];
  const rng = rngLife(state);
  const parents = memberIds
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined)
    .sort((a, b) => a.id - b.id);
  for (const parent of parents) {
    const children = livingChildren(state, parent);
    if (children.length === 0) continue;
    const tool = mostUsedTool(parent);
    if (!tool) continue;
    const child = children.find((c) => memberIds.includes(c.id)) ?? children[0]!;
    const roll = rng.next();
    const relic = giftTool(state, parent, child, tool, roll);
    if (relic) out.push(relic);
  }
  saveLife(state, rng);
  return out;
}

/** C-RELICS rule 2/3: deathbed tool gift, then relics pass to the closest living kin. */
export function passRelicsAtDeath(state: WorldState, h: Human): InventorySlot[] {
  const passed: InventorySlot[] = [];
  const rng = rngLife(state);
  const children = livingChildren(state, h);
  const tool = mostUsedTool(h);
  if (children.length > 0 && tool) {
    const roll = rng.next();
    const gift = giftTool(state, h, children[0]!, tool, roll);
    if (gift) passed.push(gift);
  }
  saveLife(state, rng);

  const partner = h.partnerId !== null ? state.humans.find((x) => x.id === h.partnerId && x.alive) : undefined;
  const parent = h.parents
    .map((id) => (id !== null ? state.humans.find((x) => x.id === id && x.alive) : undefined))
    .find((x) => x !== undefined);
  const siblings = state.humans.filter(
    (o) =>
      o.alive &&
      o.id !== h.id &&
      h.parents.some((p) => p !== null && o.parents.includes(p)),
  );
  const kin = partner ?? children[0] ?? parent ?? siblings.sort((a, b) => a.id - b.id)[0];
  if (!kin) return passed;
  const moving: InventorySlot[] = [];
  const remaining: InventorySlot[] = [];
  for (const slot of h.inventory) {
    if (slot.relic) moving.push(slot);
    else remaining.push(slot);
  }
  h.inventory = remaining;
  for (const slot of moving) {
    const relic = slot.relic!;
    const next = wholeSlot({
      ...slot,
      acquiredTick: state.tick,
      relic: { ...relic, holders: [...new Set([...relic.holders, kin.id])] },
    });
    kin.inventory.push(next);
    passed.push(next);
  }
  return passed;
}
