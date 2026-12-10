#!/usr/bin/env node
// C-PERF row 1: sim throughput without humans. Usage: node scripts/dev/bench-sim.mjs --seed 1 --size M --ticks 20000
import { Sim } from '../../packages/sim/dist/sim.js';
import { DEFAULT_WORLD_CONFIG } from '../../packages/contracts/dist/index.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const seed = Number(arg('seed', '1'));
const size = arg('size', 'M');
const ticks = Number(arg('ticks', '20000'));

const sim = Sim.create({ worldId: 'w_bench0000000', config: { ...DEFAULT_WORLD_CONFIG, seed, size, name: 'bench' } });
const start = process.hrtime.bigint();
let done = 0;
while (done < ticks) {
  const chunk = Math.min(1000, ticks - done);
  sim.step(chunk);
  done += chunk;
}
const elapsedS = Number(process.hrtime.bigint() - start) / 1e9;
const rate = ticks / elapsedS;
console.log(`bench: ${ticks} ticks, seed ${seed}, size ${size} -> ${rate.toFixed(0)} ticks/s (${elapsedS.toFixed(2)} s)`);
if (rate < 2400) {
  console.error('BELOW C-PERF target of 2400 ticks/s');
  process.exit(1);
}
