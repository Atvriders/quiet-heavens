import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { startAction, tickAction } from '../humans/actions.js';
import { biomeNameOf } from '../humans/path.js';
import { addItem, countItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';
import { nearRiver, createDeity } from './deities.js';
import { devotionTo } from './devotion.js';
import { claimProphecy, prophecyDaily } from './prophecy.js';
import { prayToAncestor, tombFor } from './ancestors.js';
import { getRegard, respectOf } from '../social/relationships.js';
import { faithDaily } from '../metrics/faith.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { ensureWeatherThrough, weatherDay } from '../weather/table.js';
import { addDevotion } from './devotion.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p53religion', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function landTile(sim: Sim, pred: (x: number, y: number) => boolean): [number, number] {
  const map = sim.state.map!;
  for (let y = 0; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      const name = biomeNameOf(map.biome[y * map.size + x]!);
      if (['ocean', 'shallows', 'lake', 'river'].includes(name)) continue;
      if (pred(x, y)) return [x, y];
    }
  }
  throw new Error('no tile matches');
}

function spawnAt(sim: Sim, name: string, x: number, y: number, ageYears = 30): Human {
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

const idle = () => false;

function work(sim: Sim, h: Human, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    sim.state.tick += 1;
    tickAction(sim.state, h, idle);
  }
}

function events(sim: Sim): Array<Record<string, unknown>> {
  return sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
}

describe('P5.3 S6: the first idol, its god, worship and the pin', () => {
  it('CARVE makes an idol, a NAME request names a river god, WORSHIP adds 0.05, the pin reads first idol · Year N', () => {
    const sim = makeSim();
    const [x, y] = landTile(sim, (tx, ty) => nearRiver(sim.state, tx, ty));
    const h = spawnAt(sim, 'Ash', x, y);
    h.knowledge.push('CARVING');
    addItem(sim.state, h, 'stone_knife', 1);
    addItem(sim.state, h, 'stone', 4);
    sim.state.tick = 10;
    expect(startAction(sim.state, h, 'CARVE', null)).toBe(true);
    work(sim, h, 24);
    const made = events(sim).filter((e) => e.type === 'artifact.made');
    expect(made).toHaveLength(1);
    expect(made[0]!.kind).toBe('idol');
    expect(sim.state.artifacts).toHaveLength(1);
    expect(countItem(h, 'stone')).toBe(0);
    const reqs = sim.drainMindRequests().filter((r) => r.kind === 'NAME');
    expect(reqs).toHaveLength(1);
    expect(reqs[0]!.payload.artifactId).toBe(1);
    expect(reqs[0]!.payload.nearRiver).toBe(true);
    // the Eco NAME result: river by the water (the domain the Eco rule picks)
    const applied = sim.applyMindResult({
      requestId: reqs[0]!.id,
      worldId: reqs[0]!.worldId,
      kind: 'NAME',
      ok: true,
      source: 'template',
      output: { name: 'Kara', gloss: 'a name by the river', domain: 'river' },
      memoriesWritten: [],
    }) as unknown as Array<Record<string, unknown>>;
    const born = applied.filter((e) => e.type === 'deity.born');
    expect(born).toHaveLength(1);
    expect(born[0]!.domain).toBe('river');
    expect(sim.state.deities[0]!.name).toBe('Kara');
    expect(sim.state.artifacts[0]!.deityId).toBe(sim.state.deities[0]!.id);
    // WORSHIP at the idol: +0.05 devotion
    expect(startAction(sim.state, h, 'WORSHIP', null)).toBe(true);
    work(sim, h, 6);
    expect(devotionTo(h, sim.state.deities[0]!.id)).toBeCloseTo(0.05, 12);
    // the map pin
    const pin = sim.views.pins().find((p) => p.kind === 'idol')!;
    expect(pin.label).toBe('first idol · Year 1');
  });

  it('an idol far from the river gets a sun, stone or sky god (religion stream)', () => {
    const sim = makeSim();
    const [x, y] = landTile(sim, (tx, ty) => !nearRiver(sim.state, tx, ty) && Math.abs(tx - sim.state.map!.meadow[0]) < 20 && Math.abs(ty - sim.state.map!.meadow[1]) < 20);
    const h = spawnAt(sim, 'Cedar', x, y);
    h.knowledge.push('CARVING');
    addItem(sim.state, h, 'stone_knife', 1);
    addItem(sim.state, h, 'stone', 4);
    expect(startAction(sim.state, h, 'CARVE', null)).toBe(true);
    work(sim, h, 24);
    const req = sim.drainMindRequests().find((r) => r.kind === 'NAME')!;
    expect(req.payload.nearRiver).toBe(false);
    // the Eco engine leaves a non-river domain to the sim's religion stream
    sim.applyMindResult({
      requestId: req.id,
      worldId: req.worldId,
      kind: 'NAME',
      ok: true,
      source: 'template',
      output: { name: 'Tova', gloss: 'a name', domain: null },
      memoriesWritten: [],
    });
    const domain = sim.state.deities[0]!.domain;
    expect(['sun', 'stone', 'sky']).toContain(domain);
  });
});

describe('P5.3 prophecy', () => {
  function prophetSim(): { sim: Sim; claimant: Human; witnesses: Human[] } {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const claimant = spawnAt(sim, 'Ash', mx, my);
    const w1 = spawnAt(sim, 'Cedar', mx + 1, my);
    const w2 = spawnAt(sim, 'Birch', mx + 2, my);
    return { sim, claimant, witnesses: [w1, w2] };
  }

  it('rain within 3 days, claimed before a front in 2 days, resolves fulfilled at dueTick', () => {
    const { sim, claimant, witnesses } = prophetSim();
    ensureWeatherThrough(sim.state, 40);
    let claimDay = -1;
    for (let d = 0; d <= 30; d++) {
      if (weatherDay(sim.state, d).frontInDays === 2) {
        claimDay = d;
        break;
      }
    }
    expect(claimDay).toBeGreaterThanOrEqual(0);
    sim.state.tick = claimDay * 144 + 10;
    const deity = createDeity(sim.state, { name: 'Kara', gloss: 'a name', domain: 'river', peopleId: 1, origin: { kind: 'idol', artifactId: 1 } });
    const p = claimProphecy(sim.state, claimant, { kind: 'rain_within', deityId: deity.id });
    expect(p.text).toBe('rain within 3 days');
    expect(p.witnessIds.sort()).toEqual(witnesses.map((w) => w.id).sort());
    events(sim);
    sim.state.tick = p.dueTick;
    prophecyDaily(sim.state, claimDay + 3);
    const resolved = events(sim).filter((e) => e.type === 'prophecy.resolved');
    expect(resolved).toHaveLength(1);
    expect(resolved[0]!.fulfilled).toBe(true);
    for (const w of witnesses) {
      expect(devotionTo(w, deity.id)).toBeCloseTo(0.1, 12);
      expect(getRegard(sim.state, w.id, claimant.id).respect).toBe(10);
    }
  });

  it('a false claim costs the claimant 15 respect and 0.05 devotion', () => {
    const { sim, claimant, witnesses } = prophetSim();
    ensureWeatherThrough(sim.state, 400);
    let claimDay = -1;
    for (let d = 0; d <= 60; d++) {
      // a day with no rain in the 3-day window
      const dry = [0, 1, 2, 3].every((k) => weatherDay(sim.state, d + k).precipMm === 0);
      if (dry) {
        claimDay = d;
        break;
      }
    }
    expect(claimDay).toBeGreaterThanOrEqual(0);
    sim.state.tick = claimDay * 144 + 10;
    const deity = createDeity(sim.state, { name: 'Kara', gloss: 'a name', domain: 'river', peopleId: 1, origin: { kind: 'idol', artifactId: 1 } });
    for (const w of witnesses) {
      getRegard(sim.state, w.id, claimant.id).respect = 50;
      addDevotion(sim.state, w, deity.id, 0.2);
    }
    const p = claimProphecy(sim.state, claimant, { kind: 'rain_within', deityId: deity.id });
    events(sim);
    sim.state.tick = p.dueTick;
    prophecyDaily(sim.state, claimDay + 3);
    const resolved = events(sim).filter((e) => e.type === 'prophecy.resolved');
    expect(resolved[0]!.fulfilled).toBe(false);
    for (const w of witnesses) {
      expect(getRegard(sim.state, w.id, claimant.id).respect).toBe(35); // 50 - 15
      expect(devotionTo(w, deity.id)).toBeCloseTo(0.15, 12); // 0.2 - 0.05
    }
  });
});

describe('P5.3 ancestor deities', () => {
  it('an entombed person with mean respect >= 70, prayed to by 3 distinct people, becomes an ancestor deity', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const elder = spawnAt(sim, 'Ash', mx, my, 40);
    const p1 = spawnAt(sim, 'Cedar', mx + 1, my, 30);
    const p2 = spawnAt(sim, 'Birch', mx + 2, my, 30);
    const p3 = spawnAt(sim, 'Rowan', mx + 3, my, 30);
    elder.alive = false;
    elder.deathTick = 100;
    sim.state.structures.push({
      id: ++sim.state.counters.structure!,
      kind: 'tomb',
      x: mx,
      y: my,
      condition: 100,
      progress: 100,
      builtTick: 100,
      data: { bodyId: elder.id },
    } as never);
    expect(tombFor(sim.state, elder.id)).not.toBeNull();
    for (const p of [p1, p2, p3]) getRegard(sim.state, p.id, elder.id).respect = 80;
    expect(respectOf(sim.state, elder.id)).toBe(80);
    expect(prayToAncestor(sim.state, p1, elder.id).deityId).toBeNull();
    expect(prayToAncestor(sim.state, p2, elder.id).deityId).toBeNull();
    const third = prayToAncestor(sim.state, p3, elder.id);
    expect(third.deityId).toBe(sim.state.deities[0]!.id);
    expect(sim.state.deities[0]!.domain).toBe('ancestor');
    expect(sim.state.deities[0]!.origin).toEqual({ kind: 'ancestor', humanId: elder.id });
    expect(prayToAncestor(sim.state, p1, elder.id).deityId).toBe(third.deityId); // only one ancestor deity
  });

  it('respect below 70 never makes an ancestor deity', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const elder = spawnAt(sim, 'Ash', mx, my, 40);
    const p1 = spawnAt(sim, 'Cedar', mx + 1, my, 30);
    const p2 = spawnAt(sim, 'Birch', mx + 2, my, 30);
    const p3 = spawnAt(sim, 'Rowan', mx + 3, my, 30);
    elder.alive = false;
    sim.state.structures.push({
      id: ++sim.state.counters.structure!,
      kind: 'tomb',
      x: mx,
      y: my,
      condition: 100,
      progress: 100,
      builtTick: 100,
      data: { bodyId: elder.id },
    } as never);
    for (const p of [p1, p2, p3]) getRegard(sim.state, p.id, elder.id).respect = 69;
    for (const p of [p1, p2, p3]) expect(prayToAncestor(sim.state, p, elder.id).deityId).toBeNull();
    expect(sim.state.deities).toHaveLength(0);
  });
});

describe('P5.3 devotion does not touch Creator faith', () => {
  it('two runs with the same tags differ only in devotion and give identical faith', () => {
    const setup = (devoted: boolean): Sim => {
      const sim = makeSim();
      const [mx, my] = sim.state.map!.meadow;
      const h = spawnAt(sim, 'Ash', mx, my);
      h.belief.heardVoice = true;
      sim.state.tick = 3 * TICKS_PER_DAY;
      const day = Math.floor((36 + sim.state.tick) / 144) - 1;
      sim.state.mindTagsDaily[`${day}:${h.id}`] = {
        count: 2,
        stanceSum: 0.6,
        mentions: 2,
        thinks: 1,
        emotions: {},
        signatures: {},
      };
      if (devoted) h.belief.devotions.push({ deityId: 1, devotion: 0.9 });
      return sim;
    };
    const a = setup(true);
    const b = setup(false);
    const fa = faithDaily(a.state, 2);
    const fb = faithDaily(b.state, 2);
    expect(fa).toEqual(fb);
    expect(a.state.faithLedger).toEqual(b.state.faithLedger);
    expect(a.state.humans[0]!.belief.devotions[0]!.devotion).toBe(0.9);
  });
});

describe('P5.3 S10 (full): an idol inherits its stone flaw, the Creator tells, BREAK verifies', () => {
  it('carving maps the stone flaw onto the idol; telling and BREAKing it verifies the word', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    // find a stone node near the meadow and give it the crack flaw
    const stone = sim.state.nodes
      .filter((n) => n.kind === 'stone')
      .sort((a, b) => Math.max(Math.abs(a.x - mx), Math.abs(a.y - my)) - Math.max(Math.abs(b.x - mx), Math.abs(b.y - my)) || a.id - b.id)[0]!;
    expect(Math.max(Math.abs(stone.x - mx), Math.abs(stone.y - my))).toBeLessThanOrEqual(8);
    sim.state.facts.push({
      id: ++sim.state.counters.fact!,
      object: { kind: 'node', id: stone.id },
      kind: 'flaw',
      text: 'a crack runs from its upper left to its centre',
      revealBy: 'BREAK',
      revealed: false,
      revealedTick: null,
    });
    const h = spawnAt(sim, 'Ash', mx, my);
    h.knowledge.push('CARVING');
    addItem(sim.state, h, 'stone_knife', 1);
    addItem(sim.state, h, 'stone', 4);
    expect(startAction(sim.state, h, 'CARVE', null)).toBe(true);
    work(sim, h, 24);
    expect(sim.state.artifacts).toHaveLength(1);
    const idolFact = sim.state.facts.find((f) => f.kind === 'flaw' && f.object.kind === 'artifact')!;
    expect(idolFact).toBeDefined();
    expect(idolFact.text).toBe('a crack runs inside from the left shoulder to the heart');
    // the Creator tells the messenger-to-be about the idol's flaw
    events(sim);
    sim.drainMindRequests();
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 1,
      toIds: [h.id],
      text: 'There is a crack in the idol you carved.',
      kind: 'speech',
      factId: idolFact.id,
    });
    expect(h.belief.pendingFacts.some((p) => p.factId === idolFact.id)).toBe(true);
    events(sim);
    // the person BREAKs the idol and the word is verified
    const idol = sim.state.artifacts[0]!;
    h.needs = { satiety: 90, hydration: 90, energy: 90, warmth: 90, health: 90, social: 90, safety: 90 };
    h.traits.diligence = 0.9;
    h.action = null;
    expect(startAction(sim.state, h, 'BREAK', { kind: 'artifact', id: idol.id })).toBe(true);
    work(sim, h, 12);
    const verified = events(sim).filter((e) => e.type === 'revelation.verified');
    expect(verified).toHaveLength(1);
    expect(verified[0]!.humanId).toBe(h.id);
    expect(verified[0]!.factId).toBe(idolFact.id);
    expect(h.belief.trustInVoice).toBeGreaterThanOrEqual(0.3);
  });
});
