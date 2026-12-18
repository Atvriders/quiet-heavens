#!/usr/bin/env node
// Eco soak.
// Default (P2 gate): two founders, N years, sim only, no AI anywhere. Prints
// population, births, deaths, bonds, discoveries and ticks/s.
// --server (P7.6): the full server pipeline (SQLite, WorldRegistry, Eco
// MindService) at Max speed driven by a synthetic clock, 30 founders spread
// across the map, for --days game days (default 3). Prints ticks/s, DB size,
// RSS and the population.
import { Sim } from '../../packages/sim/dist/sim.js';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR, BIOMES, TICKS_PER_DAY } from '@qh/contracts';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const str = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const seed = opt('seed', 1);
const founders = opt('founders', 2);
const years = opt('years', 40);
const size = str('size', 'M');

if (!args.includes('--server')) {
  const sim = Sim.create({ worldId: 'w_soak0000000', config: { ...DEFAULT_WORLD_CONFIG, seed, size, name: `soak-${seed}` } });
  const [mx, my] = sim.state.map.meadow;
  const names = ['Ash', 'Birch', 'Cedar', 'Dune', 'Elm', 'Fern', 'Gale', 'Hazel'];
  for (let i = 0; i < founders; i++) {
    sim.createHuman({ name: names[i] ?? `Founder${i}`, sex: i % 2 === 0 ? 'F' : 'M', x: mx + i, y: my, surprise: true });
  }
  const t0 = Date.now();
  const counts = {};
  const events = [];
  for (let y = 0; y < years; y++) {
    for (const ev of sim.step(TICKS_PER_YEAR)) {
      events.push(ev);
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
    }
  }
  const ms = Date.now() - t0;
  const alive = sim.state.humans.filter((h) => h.alive);
  const knowledge = [...new Set(sim.state.humans.flatMap((h) => h.knowledge))].sort();
  console.log(`seed ${seed} · ${founders} founders · ${years} years · ${size}`);
  console.log(`population ${alive.length} (born ${counts['human.born'] ?? 0}, died ${counts['human.died'] ?? 0})`);
  console.log(`bonds ${counts['human.bonded'] ?? 0} · households ${sim.state.households.length} · taught ${counts['human.taught'] ?? 0}`);
  console.log(`discoveries ${knowledge.join(', ') || '(none)'}`);
  console.log(`structures ${sim.state.structures.map((s) => s.kind).join(', ') || '(none)'}`);
  console.log(`deaths ${sim.state.humans.filter((h) => !h.alive).map((h) => `${h.name}:${h.deathCause}@${Math.round(h.deathTick / 144)}d ${JSON.stringify(h.needs)}`).join(' ') || '(none)'}`);
  console.log(`ticks/s ${Math.round((years * TICKS_PER_YEAR) / (ms / 1000))}`);
  if (alive.length < 4) {
    console.error('GATE FAIL: population below 4');
    process.exitCode = 1;
  }
} else {
  const { openDb } = await import('../../packages/server/dist/db/db.js');
  const { migrate } = await import('../../packages/server/dist/db/migrate.js');
  const { SettingsStore } = await import('../../packages/server/dist/settings/store.js');
  const { MindService } = await import('../../packages/server/dist/ai/mindService.js');
  const { WorldRegistry } = await import('../../packages/server/dist/world/registry.js');
  const days = opt('days', 3);
  const n = opt('founders', 30);
  const seedEdge = opt('seed', 1);
  const dir = mkdtempSync(join(tmpdir(), 'qh-soak-'));
  const db = openDb(join(dir, 'quiet-heavens.db'));
  migrate(db);
  try {
    const store = new SettingsStore(db, Buffer.alloc(32, 1));
    store.applyAiInput({ preset: 'eco' });
    const cur = store.get();
    store.put({ ai: { ...cur.ai, eco: { ...cur.ai.eco, everyoneFocal: false } } });
    const mind = new MindService({ db, settings: () => store.get(), decryptKey: () => null });
    let now = 1_700_000_000_000;
    const host = { db, now: () => now, mind };
    const registry = new WorldRegistry(host);
    const runner = registry.create({ ...DEFAULT_WORLD_CONFIG, seed: seedEdge, size, name: `soak-${seedEdge}` });
    const map = runner.sim.state.map;
    const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
    const land = [];
    for (let y = 0; y < map.size; y++) {
      for (let x = 0; x < map.size; x++) {
        if (!WATER.has(BIOMES[map.biome[y * map.size + x]])) land.push([x, y]);
      }
    }
    let s = 12345 >>> 0;
    const rnd = () => {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    const chosen = [];
    for (let gap = 12; gap >= 1 && chosen.length < n; gap--) {
      chosen.length = 0;
      let tries = 0;
      while (chosen.length < n && tries < 60000) {
        tries += 1;
        const c = land[Math.floor(rnd() * land.length)];
        if (!c) break;
        if (chosen.some((p) => Math.max(Math.abs(p[0] - c[0]), Math.abs(p[1] - c[1])) < gap)) continue;
        chosen.push(c);
      }
    }
    chosen.forEach(([x, y], i) => {
      const name = `${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + (i % 26))}so`;
      const res = runner.sim.createHuman({ name, sex: i % 2 === 0 ? 'F' : 'M', x, y, surprise: true });
      runner.recordEvents(res.events);
    });
    runner.snapshot('soak-start');
    runner.setSpeed(5);
    const target = TICKS_PER_DAY * days;
    const t0 = Date.now();
    while (runner.sim.tick < target) {
      now += 50;
      runner.pump(now);
    }
    const ms = Date.now() - t0;
    const ticks = runner.sim.tick;
    const dbBytes = statSync(join(dir, 'quiet-heavens.db')).size;
    const rssMb = process.memoryUsage().rss / 1024 / 1024;
    const pop = runner.sim.state.humans.filter((h) => h.alive).length;
    console.log(
      `server soak: seed ${seedEdge} · ${n} founders · ${days} days at Max (Eco) · ${ticks} ticks in ${(ms / 1000).toFixed(1)} s`,
    );
    console.log(`ticks/s ${(ticks / (ms / 1000)).toFixed(1)} · population ${pop} · db ${dbBytes} bytes · rss ${rssMb.toFixed(0)} MB`);
    console.log('C-PERF row 1 (sim, AI excluded) and the 100-year retained-growth projection are asserted by packages/server/test/soak.test.ts.');
    runner.stop();
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
