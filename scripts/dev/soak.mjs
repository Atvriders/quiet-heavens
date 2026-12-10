#!/usr/bin/env node
// Eco soak: two founders, N years, no AI anywhere. Prints the numbers the P2 gate needs.
import { Sim } from '../../packages/sim/dist/sim.js';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR } from '@qh/contracts';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const seed = opt('seed', 1);
const founders = opt('founders', 2);
const years = opt('years', 40);
const size = args.includes('--size') ? args[args.indexOf('--size') + 1] : 'M';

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
