import assert from 'node:assert/strict';

function counts(items, weight = () => 1) {
  const result = {};
  for (const item of items) result[item.kind] = (result[item.kind] ?? 0) + weight(item);
  return result;
}

const leaks = () => ({ coordinates: 0, codes: 0 });

export class LifetimeMetrics {
  peak9x9 = 0;
  walksOver30 = 0;
  leaks = { memories: leaks(), history: leaks(), chronicle: leaks() };
  #walks = new WeakSet();
  #moments = new Map();
  #lastEvent = 0;
  #species = new Set();
  #grid;

  constructor(state) {
    for (const herd of state.herds) if (herd.size > 0) this.#species.add(herd.kind);
    this.#grid = new Uint32Array((state.map.size + 8) ** 2);
  }

  read(source, text) {
    if (!text) return;
    if (/\d+,\s*\d+/.test(text)) this.leaks[source].coordinates++;
    if (/\b(?:[A-Z][A-Z_]{2,}|[a-z]+(?:_[a-z]+)+)\b/.test(text)) this.leaks[source].codes++;
  }

  observe(state) {
    assert(state.deities.length <= 5, 'more than five gods at tick ' + state.tick);
    const animals = counts(state.herds, (h) => h.size);
    for (const kind in animals) this.#species.add(kind);
    for (const kind of this.#species)
      assert(animals[kind] > 0, 'extinction of ' + kind + ' at tick ' + state.tick);
    const sites = counts(state.structures);
    assert((sites.cairn ?? 0) <= (sites.grave ?? 0), 'more cairns than graves at tick ' + state.tick);

    // Each person contributes to all 81 windows containing their tile.
    this.#grid.fill(0);
    const stride = state.map.size + 8;
    for (const h of state.humans) {
      const before = this.#moments.get(h.id) ?? [];
      if (before !== h.recentMoments) {
        // Recent moments are a rolling buffer. Count only its new suffix.
        let shared = Math.min(before.length, h.recentMoments.length);
        while (shared && !before.slice(-shared).every((v, i) => v === h.recentMoments[i])) shared--;
        for (const text of h.recentMoments.slice(shared)) this.read('memories', text);
        this.#moments.set(h.id, h.recentMoments);
      }
      if (!h.alive) continue;
      for (let row = h.y; row < h.y + 9; row++) {
        const offset = row * stride + h.x;
        for (let i = offset; i < offset + 9; i++) {
          if (++this.#grid[i] > this.peak9x9) this.peak9x9 = this.#grid[i];
        }
      }
      if (h.pathIndex === 1 && h.path?.length > 30 && !this.#walks.has(h.path)) {
        this.#walks.add(h.path);
        this.walksOver30++;
      }
    }

    const history = state.history ?? [];
    for (let i = history.length - 1; i >= 0 && history[i].id > this.#lastEvent; i--) {
      const event = history[i];
      for (const text of [event.summary, event.cause, event.place?.label, ...event.consequences ?? [],
        ...event.relationshipEffects ?? [], ...event.beliefEffects ?? []]) this.read('history', text);
    }
    this.#lastEvent = history.at(-1)?.id ?? this.#lastEvent;
  }

  report(state) {
    const sites = counts(state.structures);
    return {
      idols: state.artifacts.filter((a) => a.kind === 'idol').length,
      gods: state.deities.length,
      animals: counts(state.herds, (h) => h.size),
      buildingsByKind: counts(state.structures.filter((s) => s.builtTick !== null)),
      graves: sites.grave ?? 0, cairns: sites.cairn ?? 0,
      peak9x9: this.peak9x9, walksOver30: this.walksOver30, leaks: this.leaks,
    };
  }
}
