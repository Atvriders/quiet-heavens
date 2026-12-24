import { it, expect } from 'vitest';
import { LifetimeMetrics } from './metrics.mjs';

function world() {
  return {
    map: { size: 64 },
    herds: [{ kind: 'deer', size: 1 }, { kind: 'deer', size: 2 }, { kind: 'goat', size: 2 }],
    humans: [0, 8, 9].map((x) => ({ alive: true, x, y: 4, recentMoments: [], path: Array(31), pathIndex: 1 })),
    deities: Array(5), artifacts: [{ kind: 'idol' }], structures: [{ kind: 'grave' }, { kind: 'cairn' }],
    history: [{ id: 1, summary: 'Rowan learned STONE_TOOLS.' }],
  };
}

it('tracks nine tiles inclusively, individual walks, herds and each source of text', () => {
  const w = world();
  const metrics = new LifetimeMetrics(w);
  metrics.observe(w);
  w.herds.shift();
  metrics.observe(w);
  metrics.read('memories', 'Saw 12,38.');
  metrics.read('chronicle', 'The people built a fire_pit.');
  expect(metrics.report(w)).toMatchObject({
    peak9x9: 2, walksOver30: 3, gods: 5, idols: 1, graves: 1, cairns: 1, animals: { deer: 2, goat: 2 },
    leaks: { history: { codes: 1 }, memories: { coordinates: 1 }, chronicle: { codes: 1 } },
  });
});

it('fails the tick of a sixth god, an extinction or a surplus cairn', () => {
  for (const fault of ['god', 'extinction', 'cairn']) {
    const w = world();
    const metrics = new LifetimeMetrics(w);
    metrics.observe(w);
    if (fault === 'god') w.deities.push({});
    if (fault === 'extinction') w.herds.pop();
    if (fault === 'cairn') w.structures.push({ kind: 'cairn' });
    expect(() => metrics.observe(w)).toThrow(new RegExp(fault));
  }
});
