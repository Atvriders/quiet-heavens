// Round 5 development probe: run autonomous simulations and print compact metrics.
// Usage: node scripts/round5/probe.mjs [days] [seedsComma] [sizesComma] [foundersComma]
import { Sim } from '../../packages/sim/dist/sim.js';
import { DEFAULT_WORLD_CONFIG } from '../../packages/contracts/dist/index.js';

const NAMES = ['Ash', 'Birch', 'Cedar', 'Dune', 'Elm', 'Fern', 'Gale', 'Hazel'];

function place(sim, name, index) {
  const [mx, my] = sim.state.map.meadow;
  const sex = index % 2 ? 'M' : 'F';
  for (let r = 0; r < 8; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        try {
          sim.createHuman({
            name,
            sex,
            ageYears: 20 + ((index * 3) % 15),
            x: mx + dx,
            y: my + dy,
            surprise: true,
          });
          return true;
        } catch {
          /* occupied or invalid tile */
        }
      }
    }
  }
  return false;
}

export function runOne({ seed, size, founders, days }) {
  const sim = Sim.create({
    worldId: `w_probe_${seed}_${size}_${founders}`,
    config: { ...DEFAULT_WORLD_CONFIG, seed, size, name: 'Round 5 probe' },
  });
  for (let i = 0; i < founders; i++) place(sim, NAMES[i] ?? `P${i}`, i);
  for (let d = 0; d < days; d++) sim.step(144);
  const st = sim.state;
  const alive = st.humans.filter((h) => h.alive);
  const discoveries = {};
  const structures = {};
  const actions = {};
  for (const h of alive) {
    for (const k of h.knowledge) discoveries[k] = (discoveries[k] ?? 0) + 1;
    for (const a of h.recentActions) actions[a.kind] = (actions[a.kind] ?? 0) + 1;
  }
  for (const s of st.structures) structures[s.kind] = (structures[s.kind] ?? 0) + 1;
  const causes = {};
  for (const h of st.humans) if (!h.alive && h.deathCause) causes[h.deathCause] = (causes[h.deathCause] ?? 0) + 1;
  return {
    seed,
    size,
    founders,
    days,
    alive: alive.length,
    totalPeople: st.humans.length,
    deaths: causes,
    structures,
    discoveries,
    actions,
    nodes: Object.fromEntries(['timber', 'stone', 'flint', 'reeds', 'clay', 'berry_bush', 'wild_grain', 'fish'].map((k) => [k, st.nodes.filter((n) => n.kind === k).reduce((a, n) => a + n.qty, 0)])),
  };
}

const isMain = process.argv[1] && process.argv[1].endsWith('probe.mjs');
if (isMain) {
  const days = Number(process.argv[2] ?? 1440);
  const seeds = (process.argv[3] ?? '1,3,7').split(',').map(Number);
  const sizes = (process.argv[4] ?? 'S').split(',');
  const foundersList = (process.argv[5] ?? '2,6').split(',').map(Number);
  for (const size of sizes) {
    for (const seed of seeds) {
      for (const founders of foundersList) {
        console.log(JSON.stringify(runOne({ seed, size, founders, days })));
      }
    }
  }
}
