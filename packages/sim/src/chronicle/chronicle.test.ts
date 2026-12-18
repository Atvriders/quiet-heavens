import {
  BIOMES,
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_YEAR,
  type ChronicleEntry,
  type MindResult,
  type WorldConfig,
} from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { foundPeople } from '../groups/peoples.js';
import { Sim } from '../sim.js';

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);

function conf(seed: number, size: 'S' | 'M' = 'S'): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `chron-${seed}` };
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
            name: ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch', 'Lark', 'Sage'][i % 8]!,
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

/** A deterministic stand-in for the P-CHRONICLE template, one sentence per event. */
function sampleOutput(payload: Record<string, unknown>): { title: string; text: string } {
  const fromYear = Number(payload.fromYear ?? 1);
  const toYear = Number(payload.toYear ?? fromYear);
  const events = (payload.events ?? []) as Array<{ year: number; text: string }>;
  const text = events.length
    ? events.map((e) => `In Year ${e.year}, ${e.text}.`).join(' ')
    : 'No event of note was written down in these years.';
  return { title: `Years ${fromYear}–${toYear}`, text };
}

function resultFor(sim: Sim, reqId: string, payload: Record<string, unknown>): MindResult {
  return {
    requestId: reqId,
    worldId: sim.state.worldId,
    kind: 'CHRONICLE',
    ok: true,
    source: 'template',
    output: sampleOutput(payload),
    memoriesWritten: [],
  };
}

describe('P7.3 chronicle', () => {
  it('a live year creates one CHRONICLE request per season (smart tier, priority 5) and applying them adds 4 entries', () => {
    const sim = Sim.create({ worldId: 'w_live', config: conf(1, 'S') });
    spawn(sim, 6);
    sim.step(TICKS_PER_YEAR);
    const reqs = sim.state.mindRequests.filter((r) => r.kind === 'CHRONICLE');
    expect(reqs).toHaveLength(4);
    expect(reqs.map((r) => r.payload.tickFrom)).toEqual([0, 4284, 8604, 12924]);
    expect(reqs.map((r) => r.payload.tickTo)).toEqual([4283, 8603, 12923, 17243]);
    for (const r of reqs) {
      expect(r.tier).toBe('smart');
      expect(r.priority).toBe(5);
      expect(r.expiresTick).toBeNull();
      expect(r.subjects).toEqual([]);
      expect(r.payload.scope).toBe('world');
      expect(r.payload.peopleId).toBeNull();
      expect(r.payload.fromYear).toBe(1);
      expect(r.payload.toYear).toBe(1);
      expect(typeof r.payload.scopeText).toBe('string');
      expect(Array.isArray(r.payload.events)).toBe(true);
      // every event view comes from the public record (no private text)
      for (const ev of r.payload.events as Array<{ type: string; year: number; text: string }>) {
        expect(ev.type).toBe('event');
        expect(typeof ev.text).toBe('string');
        expect(ev.text).not.toMatch(/whisper|thought/i);
      }
    }
    // the second year adds four more
    sim.step(TICKS_PER_YEAR);
    const all = sim.state.mindRequests.filter((r) => r.kind === 'CHRONICLE');
    expect(all).toHaveLength(8);
    expect(all.slice(4).map((r) => r.payload.tickFrom)).toEqual([17244, 21564, 25884, 30204]);

    // apply the four (first-year) requests: 4 entries + chronicle.written events
    const events = [];
    for (const r of reqs) events.push(...sim.applyMindResult(resultFor(sim, r.id, r.payload)));
    expect(sim.state.chronicle).toHaveLength(4);
    expect(sim.state.chronicle.map((c: ChronicleEntry) => c.id)).toEqual([1, 2, 3, 4]);
    for (const c of sim.state.chronicle) {
      expect(c.scope).toBe('world');
      expect(c.peopleId).toBeNull();
      expect(c.source).toBe('template');
      expect(c.title).toBe('Years 1–1');
      expect(c.text.length).toBeGreaterThan(0);
    }
    const written = events.filter((e) => e.type === 'chronicle.written');
    expect(written).toHaveLength(4);
    // snapshot keeps the chronicle
    const restored = Sim.restore(sim.snapshot());
    expect(restored.state.chronicle).toHaveLength(4);
  }, 120_000);

  it('an era of 300 years with 2 peoples creates 6 people entries and 1 world entry', () => {
    const sim = Sim.create({ worldId: 'w_era', config: conf(3, 'S') });
    const ids = spawn(sim, 20);
    // a split at the start: the second people exists before the era begins
    foundPeople(sim.state, {
      parentId: 1,
      leaderId: ids[0]!,
      memberIds: ids.slice(0, 10),
      name: 'the River folk',
      gloss: 'the ones who left',
    });
    const res = sim.runEra(300);
    // rematerialization adds BIOGRAPHY requests; the chronicle ones are the 7 scheduled jobs
    const reqs = res.mindRequests.filter((r) => r.kind === 'CHRONICLE');
    expect(reqs).toHaveLength(7);
    expect(res.mindRequests.filter((r) => r.kind === 'BIOGRAPHY').length).toBeGreaterThanOrEqual(1);
    for (const r of reqs) {
      expect(r.kind).toBe('CHRONICLE');
      expect(r.tier).toBe('smart');
      expect(r.priority).toBe(5);
      expect(r.expiresTick).toBeNull();
    }
    const people = reqs.filter((r) => r.payload.scope === 'people');
    const world = reqs.filter((r) => r.payload.scope === 'world');
    expect(people).toHaveLength(6);
    expect(world).toHaveLength(1);
    const ranges = people.map((r) => `${r.payload.peopleId}:${r.payload.fromYear}-${r.payload.toYear}`);
    expect(ranges.sort()).toEqual(['1:1-100', '1:101-200', '1:201-300', '2:1-100', '2:101-200', '2:201-300'].sort());
    expect(world[0]!.payload.fromYear).toBe(1);
    expect(world[0]!.payload.toYear).toBe(300);
    // chunk ticks line up with the era years
    for (const r of people) {
      const y0 = Number(r.payload.fromYear);
      const y1 = Number(r.payload.toYear);
      expect(r.payload.tickFrom).toBe((y0 - 1) * TICKS_PER_YEAR);
      expect(r.payload.tickTo).toBe(y1 * TICKS_PER_YEAR - 1);
    }
    // events in the payload are drawn from the era event list (traceable), never invented
    const eraTypes = new Set(sim.state.eraEvents.map((e) => e.type));
    for (const r of reqs) {
      for (const ev of r.payload.events as Array<{ type: string; year: number; text: string }>) {
        expect(eraTypes.has(ev.type as never)).toBe(true);
        expect(ev.year).toBeGreaterThanOrEqual(Number(r.payload.fromYear));
        expect(ev.year).toBeLessThanOrEqual(Number(r.payload.toYear));
      }
    }
    expect((world[0]!.payload.events as unknown[]).length).toBeGreaterThan(0);
    // the requests are returned, not left in the drain queue
    expect(sim.drainMindRequests().filter((r) => r.kind === 'CHRONICLE' || r.kind === 'BIOGRAPHY')).toHaveLength(0);

    // apply all seven: 6 people entries + 1 world entry
    for (const r of reqs) sim.applyMindResult(resultFor(sim, r.id, r.payload));
    expect(sim.state.chronicle).toHaveLength(7);
    expect(sim.state.chronicle.filter((c) => c.scope === 'people')).toHaveLength(6);
    expect(sim.state.chronicle.filter((c) => c.scope === 'world')).toHaveLength(1);
    const worldEntry = sim.state.chronicle.find((c) => c.scope === 'world')!;
    expect(worldEntry.fromYear).toBe(1);
    expect(worldEntry.toYear).toBe(300);
    expect(worldEntry.title).toBe('Years 1–300');
  }, 120_000);
});
