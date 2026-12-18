import {
  BIOMES,
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  type MindResult,
  type WorldConfig,
} from '@qh/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensurePhonology } from '../lexicon/phonology.js';
import { createDeity } from '../religion/deities.js';
import { rematerialize } from './rematerialize.js';
import { Sim } from '../sim.js';
import type { WorldState } from '../core/state.js';

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);

function conf(seed: number, size: 'S' | 'M' = 'S', extra: Partial<WorldConfig> = {}): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `remat-${seed}`, ...extra };
}

function spawn(sim: Sim, n: number): number[] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  const ids: number[] = [];
  for (let r = 0; r <= 10 && ids.length < n; r++) {
    for (let dy = -r; dy <= r && ids.length < n; dy++) {
      for (let dx = -r; dx <= r && ids.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (WATER.has(BIOMES[map.biome[y * map.size + x]!] ?? 'ocean')) continue;
        const i = ids.length;
        ids.push(
          sim.createHuman({
            name: ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch'][i % 6]!,
            sex: i % 2 === 0 ? 'F' : 'M',
            x,
            y,
            surprise: true,
            ageYears: 24,
          }).humanId,
        );
      }
    }
  }
  if (ids.length < n) throw new Error('no land near meadow');
  return ids;
}

const optionsCache = new Map<string, Map<string, string[]>>();
function phonKey(peopleId: number, phon: { consonants: string[]; vowels: string[] }): string {
  return `${peopleId}|${phon.consonants.join(',')}|${phon.vowels.join(',')}`;
}
function optionsFor(peopleId: number, phon: { consonants: string[]; vowels: string[] }): Map<string, string[]> {
  const cacheKey = phonKey(peopleId, phon);
  let byFirst = optionsCache.get(cacheKey);
  if (byFirst) return byFirst;
  byFirst = new Map();
  const add = (syl: string): void => {
    const k = syl[0]!;
    const arr = byFirst!.get(k) ?? [];
    arr.push(syl);
    byFirst!.set(k, arr);
  };
  for (const c of phon.consonants) {
    for (const v of phon.vowels) {
      add(c + v);
      for (const c2 of phon.consonants) add(c + v + c2);
    }
  }
  for (const v of phon.vowels) {
    add(v);
    for (const c of phon.consonants) add(v + c);
  }
  optionsCache.set(cacheKey, byFirst);
  return byFirst;
}

const wordCache = new Map<string, boolean>();
/** One word parse reaches the end within ≤ 3 syllables, using only the people's phonology. */
function parses(peopleId: number, phon: { consonants: string[]; vowels: string[] }, word: string): boolean {
  const key = `${phonKey(peopleId, phon)}|${word}`;
  const hit = wordCache.get(key);
  if (hit !== undefined) return hit;
  const byFirst = optionsFor(peopleId, phon);
  const n = word.length;
  let layer = new Set<number>([0]);
  let ok = false;
  for (let depth = 0; depth < 3 && !ok; depth++) {
    const next = new Set<number>();
    for (const i of layer) {
      for (const syl of byFirst.get(word[i] ?? '') ?? []) {
        if (!word.startsWith(syl, i)) continue;
        if (i + syl.length === n) ok = true;
        next.add(i + syl.length);
      }
    }
    layer = next;
  }
  wordCache.set(key, ok);
  return ok;
}

/** The S12 post-era invariant sweep (checked every day for 30 days). */
function sweep(state: WorldState, where: string): void {
  const byId = new Map(state.humans.map((h) => [h.id, h]));
  const householdIds = new Set(state.households.map((hh) => hh.id));
  const structureIds = new Set(state.structures.map((s) => s.id));
  const peopleIds = new Set(state.people.map((p) => p.id));
  // every household member exists and is alive or properly dead; home hut exists
  for (const hh of state.households) {
    for (const id of hh.memberIds) {
      const m = byId.get(id);
      expect(m, `${where}: household ${hh.id} member ${id}`).toBeDefined();
      if (!m!.alive) expect(m!.deathTick, `${where}: dead member has deathTick`).not.toBeNull();
    }
    if (hh.homeStructureId !== null) {
      expect(structureIds.has(hh.homeStructureId), `${where}: home hut`).toBe(true);
    }
  }
  for (const h of state.humans) {
    if (h.householdId !== null) {
      expect(householdIds.has(h.householdId), `${where}: ${h.name} household exists`).toBe(true);
    }
    // every person's people exists
    expect(peopleIds.has(h.peopleId), `${where}: ${h.name} people exists`).toBe(true);
    // parents are older than their children and exist
    for (const pid of h.parents) {
      if (pid === null) continue;
      const parent = byId.get(pid);
      expect(parent, `${where}: parent ${pid} of ${h.name}`).toBeDefined();
      expect(parent!.birthTick, `${where}: parent older than ${h.name}`).toBeLessThan(h.birthTick);
    }
    // no NaN in needs, traits, faith
    for (const n of Object.values(h.needs)) expect(Number.isFinite(n), `${where}: need of ${h.name}`).toBe(true);
    for (const t of Object.values(h.traits)) expect(Number.isFinite(t), `${where}: trait of ${h.name}`).toBe(true);
    expect(Number.isFinite(h.belief.faith), `${where}: faith of ${h.name}`).toBe(true);
    expect(Number.isFinite(h.belief.components.T), `${where}: T of ${h.name}`).toBe(true);
    expect(Number.isFinite(h.belief.components.A), `${where}: A of ${h.name}`).toBe(true);
    expect(Number.isFinite(h.belief.components.X), `${where}: X of ${h.name}`).toBe(true);
    // lexicon words use only their people's phonology
    const people = state.people.find((p) => p.id === h.peopleId)!;
    const phon = { consonants: people.consonants, vowels: people.vowels };
    for (const [concept, word] of Object.entries(h.lexicon)) {
      expect(parses(h.peopleId, phon, word), `${where}: ${h.name} word ${concept}=${word}`).toBe(true);
    }
  }
}

describe('P7.4 rematerialization', () => {
  describe('S12 continued: the world steps 30 days after a 500-year era', () => {
    let sim: Sim;
    let state: WorldState;
    beforeAll(() => {
      sim = Sim.create({ worldId: 'w_s12', config: conf(1, 'M') });
      spawn(sim, 6);
      sim.runEra(500);
      state = sim.state;
      const livingAfterEra = state.humans.filter((h) => h.alive);
      expect(livingAfterEra.length).toBeGreaterThan(50);
      expect(livingAfterEra.length).toBeLessThanOrEqual(300);
      sweep(state, 'day 0');
    }, 60_000);
    // Three tests of ten days each: a single 30-day test ran past vitest's
    // 60 s worker RPC window under the full parallel suite.
    const runDays = async (from: number, to: number): Promise<void> => {
      for (let day = from; day <= to; day++) {
        // one game day, hour by hour; requests are answered instantly (no mind in this sim-only sweep)
        for (let h = 0; h < TICKS_PER_DAY / 6; h++) {
          sim.step(6);
          state.mindRequests = [];
          state.newMindRequests = [];
          await new Promise<void>((r) => setTimeout(r, 0));
        }
        sweep(state, `day ${day}`);
      }
    };
    it('days 1–10 keep every invariant', async () => {
      await runDays(1, 10);
    }, 120_000);
    it('days 11–20 keep every invariant', async () => {
      await runDays(11, 20);
    }, 120_000);
    it('days 21–30 keep every invariant and the final caps hold', async () => {
      await runDays(21, 30);
      expect(state.humans.filter((h) => h.alive).length).toBeLessThanOrEqual(300);
      expect(state.people.length).toBeGreaterThanOrEqual(2);
    }, 120_000);
  });

  it('total population is capped at 300 and scaled peoples are flagged represented', () => {
    // M seed 1: the model population (~367) exceeds the cap
    const big = Sim.create({ worldId: 'w_big', config: conf(1, 'M') });
    spawn(big, 6);
    big.runEra(500);
    const total = big.state.eraModel!.aggregates.reduce((s, a) => s + a.pop, 0);
    expect(total).toBeGreaterThan(300);
    const alive = big.state.humans.filter((h) => h.alive).length;
    expect(alive).toBeLessThanOrEqual(300);
    const scaled = big.state.people.filter((p) => p.represented === true);
    expect(scaled.length).toBeGreaterThanOrEqual(1);
    for (const agg of big.state.eraModel!.aggregates) {
      const people = big.state.people.find((p) => p.id === agg.peopleId)!;
      const n = big.state.humans.filter((h) => h.alive && h.peopleId === people.id).length;
      expect(n).toBeLessThanOrEqual(agg.pop);
      if (n < agg.pop) expect(people.represented, `${people.name} scaled`).toBe(true);
      else expect(people.represented).toBe(false);
    }
    // the people view carries the flag (additive)
    const views = big.views.peoples();
    expect(views.some((v) => v.represented === true)).toBe(true);

    // small world (5-year era): nobody is scaled and no people is flagged
    const small = Sim.create({ worldId: 'w_small', config: conf(2, 'S') });
    spawn(small, 6);
    small.runEra(5);
    const aliveSmall = small.state.humans.filter((h) => h.alive).length;
    expect(aliveSmall).toBe(small.state.eraModel!.aggregates.reduce((s, a) => s + a.pop, 0));
    expect(small.state.people.every((p) => p.represented !== true)).toBe(true);
  }, 120_000);

  it('rematerializes beliefs, households, roles, structures and shared cultural memory', () => {
    const sim = Sim.create({ worldId: 'w_bits', config: conf(4, 'S') });
    const ids = spawn(sim, 12);
    // half the founders know the Maker, so κ > 0 and beliefs can be sampled
    for (const id of ids.slice(0, 6)) {
      const h = sim.state.humans.find((x) => x.id === id)!;
      h.belief.heardVoice = true;
      h.belief.firstHeardTick = 0;
      h.belief.faith = 60;
    }
    // a Creator story held by one founder, and an idol + ancestor deity to lay out
    sim.state.stories.push({
      id: ++sim.state.counters.story!,
      originKind: 'creator_message',
      originalText: 'Keep the ford clean.',
      originTick: 0,
      importance: 10,
      versions: [
        { holderId: ids[0]!, text: 'Keep the ford clean.', fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false },
      ],
    });
    const res = sim.runEra(20);
    const state = sim.state;
    const alive = state.humans.filter((h) => h.alive);
    expect(alive.length).toBeGreaterThanOrEqual(12);

    // belief shape: knowers have T = A = X = faith/100, n = 10; non-knowers 0
    let knowers = 0;
    for (const h of alive) {
      const b = h.belief;
      if (b.heardVoice) {
        knowers += 1;
        const t = b.faith / 100;
        expect(b.components.T).toBeCloseTo(t, 9);
        expect(b.components.A).toBeCloseTo(t, 9);
        expect(b.components.X).toBeCloseTo(t, 9);
        expect(b.counts).toEqual({ T: 10, A: 10, X: 10 });
        expect(b.conception).toBe('Keep the ford clean.');
      } else {
        expect(b.faith).toBe(0);
        expect(b.components).toEqual({ T: 0, A: 0, X: 0 });
      }
    }
    expect(knowers).toBeGreaterThan(0);
    expect(knowers).toBeLessThan(alive.length); // with κ < 1 some are non-knowers

    // shared cultural memory: memory.write events carry the Maker's words and a history line
    const writes = res.events.filter((e) => e.type === 'memory.write') as Array<{
      humanId: number;
      kind: string;
      text: string;
      importance: number;
      tags: string[];
    }>;
    const aliveIds = new Set(alive.map((h) => h.id));
    expect(writes.length).toBeGreaterThanOrEqual(alive.length);
    for (const h of alive) {
      const mine = writes.filter((w) => w.humanId === h.id);
      expect(mine.length).toBeGreaterThanOrEqual(2);
      expect(mine.some((w) => w.text.includes('Keep the ford clean.'))).toBe(true);
      expect(mine.some((w) => w.tags.includes('history'))).toBe(true);
    }
    expect(writes.some((w) => !aliveIds.has(w.humanId))).toBe(false);

    // households: huts = households, homeStructureId points at a built hut, households group people
    const households = state.households;
    expect(households.length).toBeGreaterThanOrEqual(1);
    const huts = state.structures.filter((s) => s.kind === 'hut');
    expect(huts.length).toBe(households.length);
    for (const hh of households) {
      expect(hh.memberIds.length).toBeGreaterThanOrEqual(1);
      expect(hh.homeStructureId).not.toBeNull();
      const hut = state.structures.find((s) => s.id === hh.homeStructureId)!;
      expect(hut.kind).toBe('hut');
      expect(hut.builtTick).not.toBeNull();
      expect(hut.condition).toBeGreaterThan(0);
    }
    // households never mix peoples
    for (const hh of households) {
      const peoples = new Set(hh.memberIds.map((id) => state.humans.find((h) => h.id === id)!.peopleId));
      expect(peoples.size).toBe(1);
    }
    // roles: one chief per people; priests when the aggregate has them
    for (const p of state.people) {
      const members = alive.filter((h) => h.peopleId === p.id);
      if (members.length === 0) continue;
      const chiefs = members.filter((h) => h.roles.includes('chief'));
      expect(chiefs.length, `${p.name} chief`).toBe(1);
    }
    // BIOGRAPHY requests: ≤ 6 notables per people, returned, not in the drain queue
    const bios = res.mindRequests.filter((r) => r.kind === 'BIOGRAPHY');
    expect(bios.length).toBe(state.people.filter((p) => alive.some((h) => h.peopleId === p.id)).length);
    for (const r of bios) {
      expect(r.tier).toBe('bulk');
      expect(r.subjects.length).toBeGreaterThanOrEqual(1);
      expect(r.subjects.length).toBeLessThanOrEqual(6);
      expect(r.persons.length).toBe(r.subjects.length);
      const payload = r.payload as { peopleName?: string; personsText?: string; persons?: Array<{ key: string }>; peopleCreatorVersion?: string };
      expect(payload.peopleName).toBeTruthy();
      expect(payload.personsText).toBeTruthy();
      expect((payload.persons ?? []).map((p) => Number(p.key))).toEqual(r.subjects);
    }
    expect(sim.drainMindRequests().filter((r) => r.kind === 'BIOGRAPHY')).toHaveLength(0);

    // scripted BIOGRAPHY output changes a notable's lifeSummary, conception and memories
    const bio = bios[0]!;
    const subject = state.humans.find((h) => h.id === bio.subjects[0])!;
    expect(subject.lifeSummary).toBe('');
    const before = res.events.length;
    const out = {
      people: [
        {
          key: String(subject.id),
          lifeSummary: 'A steady hand in a hard century, keeper of the ford.',
          memories: [{ text: 'I kept the ford clean as my mother asked.', importance: 6 }],
          conception: 'The Maker watches the river.',
        },
      ],
    };
    const result: MindResult = {
      requestId: bio.id,
      worldId: 'w_bits',
      kind: 'BIOGRAPHY',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    };
    const applied = sim.applyMindResult(result);
    expect(subject.lifeSummary).toBe('A steady hand in a hard century, keeper of the ford.');
    expect(subject.belief.conception).toBe('The Maker watches the river.');
    const memEv = applied.filter((e) => e.type === 'memory.write') as Array<{ humanId: number; text: string; tags: string[] }>;
    expect(memEv.some((e) => e.humanId === subject.id && e.text.includes('I kept the ford clean') && e.tags.includes('biography'))).toBe(true);
    void before;
  }, 120_000);

  it('lays out the temple, idols and ancestor tombs, and carries knowledge and awareness', () => {
    const sim = Sim.create({ worldId: 'w_lay', config: conf(4, 'S') });
    spawn(sim, 12);
    sim.runEra(20);
    const state = sim.state;
    const model = state.eraModel!;
    const agg = model.aggregates.find((a) => a.pop > 0)!;
    // give the aggregate a temple, two idols, two known crafts and an ancestor
    agg.hasTemple = true;
    agg.idols = 2;
    agg.knowledge = ['CARVING', 'FARMING'];
    const ancestorHumanId = state.humans.find((h) => h.alive)!.id;
    const ancestor = createDeity(state, {
      name: 'Old Root',
      gloss: 'an ancestor',
      domain: 'river',
      peopleId: agg.peopleId,
      origin: { kind: 'ancestor', humanId: ancestorHumanId },
    });
    rematerialize(state, model);
    const alive = state.humans.filter((h) => h.alive && h.peopleId === agg.peopleId);
    expect(alive.length).toBeGreaterThan(0);
    const huts = state.structures.filter((s) => s.kind === 'hut');
    expect(huts.length).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < huts.length; i++) {
      for (let j = i + 1; j < huts.length; j++) {
        const dist = Math.max(Math.abs(huts[i]!.x - huts[j]!.x), Math.abs(huts[i]!.y - huts[j]!.y));
        expect(dist, `huts ${i}/${j} spaced`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(state.structures.filter((s) => s.kind === 'temple')).toHaveLength(1);
    const tombs = state.structures.filter((s) => s.kind === 'tomb');
    expect(tombs.some((t) => t.data.bodyId === ancestorHumanId)).toBe(true);
    expect(state.deities.some((d) => d.id === ancestor.id)).toBe(true);
    const idols = state.artifacts.filter((a) => a.kind === 'idol' && a.peopleId === agg.peopleId);
    expect(idols).toHaveLength(2);
    for (const idol of idols) {
      const deity = state.deities.find((d) => d.id === idol.deityId)!;
      expect(deity.origin).toEqual({ kind: 'idol', artifactId: idol.id });
      expect(deity.peopleId).toBe(agg.peopleId);
    }
    expect(alive.some((h) => h.roles.includes('carver'))).toBe(true);
    expect(alive.some((h) => h.roles.includes('farmer'))).toBe(true);
    for (const h of alive) {
      expect(h.knowledge).toEqual(['CARVING', 'FARMING']);
      expect(h.belief.awareness).toBeGreaterThanOrEqual(0);
      expect(h.belief.awareness).toBeLessThanOrEqual(3);
    }
  }, 60_000);

  it('a surviving messenger is rematerialized as a named person and the age stays active', () => {
    const sim = Sim.create({ worldId: 'w_msg', config: conf(1, 'S') });
    const ids = spawn(sim, 6);
    sim.setAddressMode('messenger');
    sim.chooseMessenger(ids[0]!);
    const name = sim.state.humans.find((h) => h.id === ids[0])!.name;
    sim.runEra(10);
    expect(sim.state.messengerId).not.toBeNull();
    const messenger = sim.state.humans.find((h) => h.id === sim.state.messengerId)!;
    expect(messenger.alive).toBe(true);
    expect(messenger.name).toBe(name);
    expect(messenger.roles).toContain('messenger');
    expect(sim.state.age.endTick).toBeNull();
    expect(messenger.belief.messenger).toEqual({ messengerId: messenger.id, status: 'follower' });
    expect(ensurePhonology(sim.state, messenger.peopleId).consonants.length).toBeGreaterThanOrEqual(10);
  }, 60_000);
});
