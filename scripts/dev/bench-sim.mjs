#!/usr/bin/env node
// C-PERF simulator throughput.
//
// Default (P1 row 1, no humans):
//   node scripts/dev/bench-sim.mjs --seed 1 --size M --ticks 20000
//   -> >= 2,400 ticks/s on an M map with no humans.
//
// P8.3 rows (AI excluded: mind requests are drained between chunks as the
// server does; chunk 6 is the server pump's game-hour cadence unless --chunk
// is given):
//   node scripts/dev/bench-sim.mjs --humans 30 --animals 200 --ticks 720 --chunk 6
//   node scripts/dev/bench-sim.mjs --humans 300 --ticks 720 --chunk 6
//
// Defaults with humans: 720 measured ticks after a 5-game-day warm-up, chunk 6;
// target auto-selects 600 ticks/s for >= 300 humans and 2,400 otherwise.
import { Sim } from '../../packages/sim/dist/sim.js';
import { DEFAULT_WORLD_CONFIG, BIOMES } from '../../packages/contracts/dist/index.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const seed = Number(arg('seed', '1'));
const size = arg('size', 'M');
const humans = Number(arg('humans', '0'));
const animals = Number(arg('animals', '0'));
const chunkArg = arg('chunk', null);
const ticks = Number(arg('ticks', humans > 0 ? '720' : '20000'));
const targetArg = arg('target', null);
const chunk = Number(chunkArg ?? (humans > 0 ? '6' : String(Math.min(1000, ticks))));
const target = targetArg !== null ? Number(targetArg) : humans >= 300 ? 600 : 2400;
const WARMUP_DAYS = Number(arg('warmup-days', humans > 0 ? '5' : '0'));
const trials = Math.max(1, Number(arg('trials', humans > 0 ? '3' : '1')));
const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
const TICKS_PER_DAY = 144;

function lcg(s0) {
  let s = s0 >>> 0;
  return () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}
function personName(i) {
  // letters only, unique, <= 24 chars
  let n = i;
  let out = '';
  do { out += String.fromCharCode(97 + (n % 26)); n = Math.floor(n / 26); } while (n > 0);
  return `P${out}`;
}

const sim = Sim.create({ worldId: 'w_bench0000000', config: { ...DEFAULT_WORLD_CONFIG, seed, size, name: 'bench' } });
const map = sim.state.map;
const land = [];
for (let y = 0; y < map.size; y++) for (let x = 0; x < map.size; x++) {
  if (!WATER.has(BIOMES[map.biome[y * map.size + x]])) land.push({ x, y });
}
const rnd = lcg(777);
for (let i = 0; i < humans; i++) {
  const p = land[Math.floor(rnd() * land.length)];
  sim.createHuman({ name: personName(i), sex: i % 2 === 0 ? 'F' : 'M', x: p.x, y: p.y, surprise: true });
}
if (animals > 0) {
  sim.state.herds = [];
  let left = animals;
  let id = 1;
  while (left > 0) {
    const groupSize = Math.min(left, 10);
    const p = land[(id * 7) % land.length];
    sim.state.herds.push({ id, kind: id % 3 === 0 ? 'goat' : 'deer', x: p.x + 0.5, y: p.y + 0.5, size: groupSize, state: 'graze', lastKillTick: null, lastDrinkTick: null });
    left -= groupSize;
    id++;
  }
}
sim.state.eventBuffer.splice(0);

const drain = () => {
  sim.state.mindRequests = [];
  sim.state.newMindRequests = [];
};
for (let d = 0; d < WARMUP_DAYS; d++) {
  for (let t = 0; t < TICKS_PER_DAY; t += chunk) {
    sim.step(Math.min(chunk, TICKS_PER_DAY - t));
    if (humans > 0) drain();
  }
}

const label = humans > 0 ? `${humans} humans${animals > 0 ? ` + ${animals} animals` : ''}` : 'no humans';
const rates = [];
for (let trial = 1; trial <= trials; trial++) {
  const start = process.hrtime.bigint();
  let done = 0;
  while (done < ticks) {
    const c = Math.min(chunk, ticks - done);
    sim.step(c);
    if (humans > 0) drain();
    done += c;
  }
  const elapsedS = Number(process.hrtime.bigint() - start) / 1e9;
  const rate = ticks / elapsedS;
  rates.push(rate);
  if (trials > 1) {
    console.log(`bench: trial ${trial}/${trials} ${ticks} ticks, seed ${seed}, size ${size}, ${label}, chunk ${chunk} -> ${rate.toFixed(0)} ticks/s (${elapsedS.toFixed(2)} s)`);
  } else {
    console.log(`bench: ${ticks} ticks, seed ${seed}, size ${size}, ${label}, chunk ${chunk} -> ${rate.toFixed(0)} ticks/s (${elapsedS.toFixed(2)} s)`);
  }
}
const sorted = [...rates].sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)];
if (trials > 1) {
  console.log(`bench: median of ${trials} trials, ${label}, chunk ${chunk} -> ${median.toFixed(0)} ticks/s (min ${Math.min(...rates).toFixed(0)}, max ${Math.max(...rates).toFixed(0)})`);
}
if (median < target) {
  console.error(`BELOW C-PERF target of ${target} ticks/s`);
  process.exit(1);
}
