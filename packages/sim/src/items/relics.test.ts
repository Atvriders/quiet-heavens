import { DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_YEAR } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import type { StoryState } from '../core/state.js';
import type { ArtifactState } from '../core/state.js';
import { biomeNameOf } from '../humans/path.js';
import { kill } from '../humans/life.js';
import { applyRetellText, tellStoryDirect } from '../story/stories.js';
import { mostUsedTool, partingToolsAtExodus, relicsLeftByExodus, burnArtifactsAt, giveStoneChip } from './relics.js';

const LONG_TEXT =
  'The stone remembers the day the river rose and the people carried the words of the Maker across the water to the far shore where the fires were lit and the children listened until morning came and the elders wrote every promise down. '.repeat(
    4,
  );

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p105', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function spawn(sim: Sim, name: string, x: number, y: number): Human {
  const map = sim.state.map!;
  const ok = (px: number, py: number) =>
    px >= 0 && py >= 0 && px < map.size && py < map.size &&
    !['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[py * map.size + px]!));
  let tx = x;
  let ty = y;
  if (!ok(tx, ty)) {
    let best = Infinity;
    for (let py = 0; py < map.size; py++) {
      for (let px = 0; px < map.size; px++) {
        if (!ok(px, py)) continue;
        const d = Math.max(Math.abs(px - x), Math.abs(py - y));
        if (d < best) {
          best = d;
          tx = px;
          ty = py;
        }
      }
    }
  }
  const id = sim.createHuman({ name, sex: 'F', x: tx, y: ty, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function seedWithRng(preds: Array<(v: number) => boolean>, stream: string): [number, number, number, number] {
  for (let seed = 1; seed < 50000; seed++) {
    const rng = Rng.fromSeed(seed, stream);
    let ok = true;
    for (const p of preds) if (!p(rng.next())) ok = false;
    if (ok) return Rng.fromSeed(seed, stream).s;
  }
  throw new Error('no seed');
}

function addStory(sim: Sim, id: number, text = LONG_TEXT): StoryState {
  const story: StoryState = {
    id,
    originKind: 'event',
    originalText: text,
    originTick: sim.state.tick,
    importance: 8,
    versions: [],
  };
  sim.state.stories.push(story);
  return story;
}

function addStele(sim: Sim, storyId: number, x: number, y: number): ArtifactState {
  const id = ++sim.state.counters.artifact!;
  const artifact: ArtifactState = {
    id,
    kind: 'stele' as const,
    makerId: 1,
    x,
    y,
    createdTick: sim.state.tick,
    deityId: null,
    text: 'inscribed words',
    storyId,
  };
  sim.state.artifacts.push(artifact);
  return artifact;
}

function follower(sim: Sim, name: string, x: number, y: number, messengerId: number): Human {
  const h = spawn(sim, name, x, y);
  h.belief.messenger = { messengerId, status: 'follower' };
  return h;
}

describe('P10.5 C-RELICS', () => {
  it('a burned or abandoned inscription yields a chip to the first follower within 6', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const leader = spawn(sim, 'Ash', mx, my);
    sim.state.messengerId = leader.id;
    const f1 = follower(sim, 'Cedar', mx + 2, my, leader.id);
    const f2 = follower(sim, 'Birch', mx + 3, my, leader.id);
    const story = addStory(sim, 1);
    const stele = addStele(sim, story.id, f1.x, f1.y);
    sim.state.rng.life = seedWithRng([(v) => v < 0.9], 'chip');
    sim.state.eventBuffer.splice(0);
    const chips = burnArtifactsAt(sim.state, stele.x, stele.y, 1);
    expect(chips).toHaveLength(1);
    expect(sim.state.artifacts.some((a) => a.id === stele.id)).toBe(false);
    const slot = f1.inventory.find((i) => i.relic)!;
    expect(slot).toBeDefined();
    expect(slot.relic).toMatchObject({ kind: 'stone', storyId: story.id, giverId: null, holders: [f1.id] });
    expect(slot.relic!.label).toContain('chip of');
    expect(f2.inventory.some((i) => i.relic)).toBe(false);
    const made = sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
    expect(made.some((e) => e.type === 'relic.made' && e.holderId === f1.id)).toBe(true);
    // The inspector API shows the relic.
    const detail = sim.views.human(f1.id);
    expect(detail.inventory.find((i) => i.relic)?.relic?.label).toBe(slot.relic!.label);
    // Abandoned by an exodus: another stele leaves a chip and stays behind.
    const story2 = addStory(sim, 2);
    const left = addStele(sim, story2.id, f1.x, f1.y);
    sim.state.rng.life = seedWithRng([(v) => v < 0.9], 'left-chip');
    const leftChips = relicsLeftByExodus(sim.state, [f1.id, f2.id]);
    expect(leftChips).toHaveLength(1);
    expect(leftChips[0]!.relic?.storyId).toBe(story2.id);
    expect(sim.state.artifacts.some((a) => a.id === left.id)).toBe(true);
    expect(left.chipTaken).toBe(true);
    // Nobody within 6: no chip.
    f1.x += 20;
    f1.y += 20;
    f2.x += 20;
    f2.y += 20;
    expect(giveStoneChip(sim.state, addStele(sim, story2.id, mx + 2, my))).toBeNull();
  });

  it('a parent may give their most-used tool at parting or deathbed', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const parent = spawn(sim, 'Hazel', mx, my);
    const child = spawn(sim, 'Ivy', mx + 1, my);
    parent.children.push(child.id);
    child.parents = [parent.id, null];
    parent.inventory.push(
      { item: 'axe', qty: 1, acquiredTick: sim.state.tick },
      { item: 'spear', qty: 1, acquiredTick: sim.state.tick },
    );
    parent.actionCounts = { GATHER_WOOD: 5, BUILD: 2, HUNT: 1 };
    expect(mostUsedTool(parent)).toBe('axe');
    sim.state.rng.life = seedWithRng([(v) => v < 0.5], 'parting');
    sim.state.eventBuffer.splice(0);
    const gifts = partingToolsAtExodus(sim.state, [parent.id, child.id]);
    expect(gifts).toHaveLength(1);
    expect(parent.inventory.some((i) => i.item === 'axe')).toBe(false);
    const axe = child.inventory.find((i) => i.relic)!.relic!;
    expect(axe.kind).toBe('tool');
    expect(axe.giverId).toBe(parent.id);
    expect(axe.label).toBe('Hazel\'s axe');
    expect(axe.holders).toEqual([parent.id, child.id]);
    expect((sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>).some((e) => e.type === 'relic.made')).toBe(true);
    // Deathbed: a parent's spear passes to the child on death.
    const parent2 = spawn(sim, 'Jora', mx + 2, my);
    const child2 = spawn(sim, 'Kell', mx + 3, my);
    parent2.children.push(child2.id);
    child2.parents = [parent2.id, null];
    parent2.inventory.push({ item: 'spear', qty: 1, acquiredTick: sim.state.tick });
    parent2.actionCounts = { HUNT: 9 };
    sim.state.rng.life = seedWithRng([(v) => v < 0.5, (v) => v >= 0.0], 'deathbed');
    kill(sim.state, parent2, 'illness');
    const spear = child2.inventory.find((i) => i.relic)?.relic;
    expect(spear).toBeDefined();
    expect(spear!.label).toBe('Jora\'s spear');
    expect(spear!.kind).toBe('tool');
    expect(parent2.inventory.some((i) => i.item === 'spear')).toBe(false);
  });

  it('the holder\'s retelling of the linked story loses no fidelity', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const leader = spawn(sim, 'Ash', mx, my);
    sim.state.messengerId = leader.id;
    const holder = follower(sim, 'Cedar', mx + 1, my, leader.id);
    const story = addStory(sim, 10);
    story.versions.push({
      holderId: holder.id, text: LONG_TEXT, fidelity: 0.42, generation: holder.generation,
      learnedTick: sim.state.tick, fromId: null, written: true,
    });
    holder.inventory.push({
      item: 'stone', qty: 1, acquiredTick: sim.state.tick, id: 99,
      relic: { kind: 'stone', label: 'a chip of the stele', storyId: story.id, giverId: null, holders: [holder.id] },
    });
    const listeners = ['Dara', 'Enid', 'Fira'].map((n, i) => spawn(sim, n, mx + 2 + i, my));
    for (let round = 0; round < 3; round++) {
      const listener = listeners[round]!;
      applyRetellText(sim.state, holder, story, [listener.id], LONG_TEXT);
      const v = story.versions.find((x) => x.holderId === listener.id)!;
      expect(v.fidelity).toBe(0.42); // no loss from the holder's version
      expect(v.text).toBe(LONG_TEXT); // not cut to the ordinary budget
      // Repeat tells to the same listener keep the same fidelity.
      applyRetellText(sim.state, holder, story, [listener.id], LONG_TEXT);
      expect(story.versions.find((x) => x.holderId === listener.id)!.fidelity).toBe(0.42);
      const direct = tellStoryDirect(sim.state, holder, listener, story)!;
      expect(direct.fidelity).toBe(0.42);
    }
    // Without the relic the ordinary budget still applies.
    const uniqueText = Array.from({ length: 90 }, (_, i) => `token${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}${i}`).join(' ');
    const plainStory = addStory(sim, 11, uniqueText);
    const other = spawn(sim, 'Gale', mx + 5, my);
    plainStory.versions.push({
      holderId: other.id, text: uniqueText, fidelity: 1, generation: other.generation,
      learnedTick: sim.state.tick, fromId: null, written: true,
    });
    const plain = spawn(sim, 'Hazel', sim.state.map!.meadow[0] + 6, my);
    const v = tellStoryDirect(sim.state, other, plain, plainStory)!;
    expect(v.text.length).toBeLessThan(uniqueText.length);
    expect(v.fidelity).toBeLessThan(1);
  });

  it('relics pass to the closest kin at death', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const holder = spawn(sim, 'Ash', mx, my);
    const partner = spawn(sim, 'Cedar', mx + 1, my);
    const child = spawn(sim, 'Birch', mx + 2, my);
    holder.partnerId = partner.id;
    partner.partnerId = holder.id;
    holder.children.push(child.id);
    child.parents = [holder.id, null];
    holder.inventory.push({
      item: 'stone', qty: 1, acquiredTick: sim.state.tick, id: 50,
      relic: { kind: 'stone', label: 'a chip of the stele', storyId: 7, giverId: null, holders: [holder.id] },
    });
    kill(sim.state, holder, 'illness');
    expect(holder.inventory.some((i) => i.relic)).toBe(false);
    const passed = partner.inventory.find((i) => i.relic)!;
    expect(passed).toBeDefined();
    expect(passed.relic!.holders).toEqual([holder.id, partner.id]);
    expect(passed.relic!.storyId).toBe(7);
    expect(child.inventory.some((i) => i.relic)).toBe(false);
  });

  it('era fast-forward keeps relic counts per people', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const names = ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch'];
    const humans = names.map((n, i) => spawn(sim, n, mx + (i % 3), my + Math.floor(i / 3)));
    humans[0]!.inventory.push({
      item: 'stone', qty: 1, acquiredTick: sim.state.tick, id: 77,
      relic: { kind: 'stone', label: 'a chip of the stele', storyId: 42, giverId: null, holders: [humans[0]!.id] },
    });
    sim.runEra(5);
    const agg = sim.state.eraModel!.aggregates.find((a) => a.peopleId === humans[0]!.peopleId);
    expect(agg?.relics).toEqual([{ storyId: 42, count: 1 }]);
    const countAfter = sim.state.humans.filter(
      (h) => h.alive && h.inventory.some((i) => i.relic?.storyId === 42),
    ).reduce((n, h) => n + h.inventory.filter((i) => i.relic?.storyId === 42).length, 0);
    expect(countAfter).toBe(1);
    expect(TICKS_PER_YEAR).toBeGreaterThan(0);
  });
});
