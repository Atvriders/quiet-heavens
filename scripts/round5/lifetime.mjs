// Run after npm run build. Each tick uses the local Eco engine with recent
// responses, without database memories, interventions, forced skills or era skips.
import { performance } from 'node:perf_hooks';
import { LifetimeMetrics } from './metrics.mjs';
import { Sim } from '@qh/sim';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR, TICKS_PER_DAY } from '@qh/contracts';
import { EcoEngine, RecentUse, extractFeatures, SCHEMAS } from '@qh/mind';
import assert from 'node:assert/strict';

const [years = 25, founders = 6, seed = 3] = process.argv.slice(2).map(Number);
assert([years, founders, seed].every((n) => Number.isSafeInteger(n) && n > 0));
assert(founders <= 8);
const worldId = 'w_localbalance';
const names = ['Rowan', 'Ash', 'Crane', 'Heron', 'Bay', 'Pine', 'Ivy', 'Robin'];
const recent = new RecentUse(),
  engine = new EcoEngine();
let sim = Sim.create({ worldId, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed } });
const [x, y] = sim.state.map.meadow;
for (let i = 0; i < founders; i++)
  sim.createHuman({ name: names[i], sex: i % 2 ? 'M' : 'F', ageYears: 18 + i, x, y, surprise: true });
const metrics = new LifetimeMetrics(sim.state);
const tally = {},
  skills = new Set(),
  built = new Set(),
  causes = {};
const count = (obj, key) => {
  obj[key] = (obj[key] ?? 0) + 1;
};
function record(events) {
  for (const e of events) {
    count(tally, e.type);
    if (e.type === 'memory.write') metrics.read('memories', e.text);
    if (e.type === 'chronicle.written') {
      metrics.read('chronicle', e.title);
      metrics.read('chronicle', e.text);
    }
    if (e.type === 'human.died') count(causes, e.cause);
    if (e.type === 'human.discovered') skills.add(e.discovery);
    if (e.type === 'structure.built') built.add(e.kind);
  }
}
let restored = false;
for (let year = 1; year <= years; year++) {
  const start = performance.now();
  for (let t = 0; t < TICKS_PER_YEAR; t++) {
    record(sim.step(1));
    for (const req of sim.drainMindRequests()) {
      const answer = engine.complete(req, [], extractFeatures(req, [], seed, recent.view(req)));
      const output = SCHEMAS[req.kind].parse(answer);
      recent.record(req, answer);
      metrics.read('memories', output.memory?.text);
      for (const memory of output.memories ?? []) metrics.read('memories', memory.text);
      record(
        sim.applyMindResult({
          worldId,
          requestId: req.id,
          kind: req.kind,
          ok: true,
          source: 'template',
          output,
          memoriesWritten: [],
        }),
      );
    }
    metrics.observe(sim.state);
    if (sim.state.tick % TICKS_PER_DAY === 0) {
      for (const h of sim.state.humans) for (const k of h.knowledge) skills.add(k);
      for (const s of sim.state.structures) if (s.builtTick !== null) built.add(s.kind);
    }
  }
  const ticksPerSecond = Math.round(1000 * TICKS_PER_YEAR / (performance.now() - start));
  const alive = sim.state.humans.filter((h) => h.alive);
  const born = tally['human.born'] ?? 0,
    died = tally['human.died'] ?? 0;
  assert.equal(alive.length, founders + born - died);
  assert(alive.every((h) => Object.values(h.needs).every(Number.isFinite)));
  if (year === Math.ceil(years / 2)) {
    const bytes = sim.snapshot();
    sim = Sim.restore(bytes);
    assert.equal(sim.tick, year * TICKS_PER_YEAR);
    restored = true;
  }
  console.log(
    JSON.stringify({
      founders,
      seed,
      year,
      alive: alive.length,
      born,
      died,
      causes,
      generation: Math.max(...sim.state.humans.map((h) => h.generation)),
      pairs: tally['human.bonded'] ?? 0,
      hunted: tally['human.hunted'] ?? 0,
      escaped: tally['human.hunt_failed'] ?? 0,
      fished: tally['human.fished'] ?? 0,
      missed: tally['human.fish_failed'] ?? 0,
      skills: skills.size,
      buildings: built.size,
      restored,
      ticksPerSecond,
      ...metrics.report(sim.state),
    }),
  );
  if (!alive.length) break;
}
