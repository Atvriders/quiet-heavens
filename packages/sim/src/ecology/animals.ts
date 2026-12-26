import { pathFinderFor } from '../humans/path.js';
import { BIOMES, Rng, type AnimalView, type WeatherDay } from '@qh/contracts';
import type { HerdState, WorldState } from '../core/state.js';
import { herdHungry, seasonName } from './nodes.js';

const CARRYING_M: Record<HerdState['kind'], number> = { deer: 60, goat: 40, wolf: 12 };
const HABITAT: Record<HerdState['kind'], string[]> = {
  deer: ['grass', 'forest'],
  goat: ['hills', 'mountain'],
  wolf: ['forest', 'hills'],
};

export function areaScale(size: number): number {
  return (size / 96) ** 2;
}

export function carryingCapacity(kind: HerdState['kind'], size: number): number {
  return Math.max(2, Math.round(CARRYING_M[kind] * areaScale(size)));
}

function biomeAt(state: WorldState, x: number, y: number): string | null {
  if (!state.map) return null;
  const size = state.map.size;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= size || iy >= size) return null;
  return BIOMES[state.map.biome[iy * size + ix]!] ?? null;
}

function waterWithin(state: WorldState, x: number, y: number, radius: number): boolean {
  if (!state.map) return false;
  const size = state.map.size;
  const r = Math.ceil(radius);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      if (Math.hypot(dx, dy) > radius) continue;
      const ix = Math.floor(x) + dx;
      const iy = Math.floor(y) + dy;
      if (ix < 0 || iy < 0 || ix >= size || iy >= size) continue;
      const name = BIOMES[state.map.biome[iy * size + ix]!]!;
      if (name === 'river' || name === 'ford' || name === 'lake') return true;
    }
  return false;
}

function nearestWater(state: WorldState, x: number, y: number): [number, number] | null {
  if (!state.map) return null;
  const size = state.map.size;
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let iy = 0; iy < size; iy++)
    for (let ix = 0; ix < size; ix++) {
      const name = BIOMES[state.map.biome[iy * size + ix]!]!;
      if (name !== 'river' && name !== 'ford' && name !== 'lake') continue;
      const d = Math.hypot(ix - x, iy - y);
      if (d < bestD) {
        bestD = d;
        best = [ix, iy];
      }
    }
  return best;
}

function totalOf(state: WorldState, kind: HerdState['kind']): number {
  return state.herds.filter((h) => h.kind === kind).reduce((s, h) => s + h.size, 0);
}

function capTotal(state: WorldState, kind: HerdState['kind'], events: string[]): void {
  const size = state.map?.size ?? 96;
  const cap = carryingCapacity(kind, size);
  let total = totalOf(state, kind);
  if (total <= cap) return;
  // Thin the largest herds first, deterministically by id.
  const herds = state.herds.filter((h) => h.kind === kind).sort((a, b) => b.size - a.size || a.id - b.id);
  for (const h of herds) {
    if (total <= cap) break;
    const excess = Math.min(h.size, total - cap);
    h.size -= excess;
    total -= excess;
    if (h.size <= 0) events.push(`herd ${h.id} died out`);
  }
  state.herds = state.herds.filter((h) => h.size > 0);
}

/** Daily herd bookkeeping: water, births, predation and starvation. */
export function herdsDaily(state: WorldState, day: WeatherDay, rng: Rng, events: string[]): void {
  for (const herd of state.herds) {
    // Drink once a day; if no water within 15 tiles, head for the nearest water.
    if (!waterWithin(state, herd.x, herd.y, 15)) {
      const target = nearestWater(state, herd.x, herd.y);
      if (target) {
        const dx = Math.sign(target[0] + 0.5 - herd.x);
        const dy = Math.sign(target[1] + 0.5 - herd.y);
        herd.x += dx;
        herd.y += dy;
        herd.state = 'walk';
      }
    } else {
      herd.lastDrinkTick = state.tick;
      if (herd.state !== 'flee') herd.state = 'drink';
    }
  }

  // Wolf packs kill one prey per three days when hungry.
  for (const wolf of state.herds.filter((h) => h.kind === 'wolf')) {
    const hungry = wolf.lastKillTick === null || state.tick - wolf.lastKillTick >= 3 * 144;
    if (!hungry) continue;
    const prey = state.herds
      .filter((h) => h.kind !== 'wolf' && h.size > 1 && Math.hypot(h.x - wolf.x, h.y - wolf.y) < 40)
      .sort((a, b) => Math.hypot(a.x - wolf.x, a.y - wolf.y) - Math.hypot(b.x - wolf.x, b.y - wolf.y) || a.id - b.id);
    const target = prey[0];
    // A hunt is an attempt every three days; the animal may escape (see PROGRESS "Disagreements").
    if (target && rng.chance(0.12)) {
      target.size -= 1;
      wolf.lastKillTick = state.tick;
    }
  }
  state.herds = state.herds.filter((h) => h.size > 0);

  // Spring births: +30% capped at the carrying capacity; wolf packs gain +1 when prey is plentiful.
  if (seasonName(day.dayIndex) === 'spring') {
    const size = state.map?.size ?? 96;
    for (const herd of state.herds) {
      if (herd.kind === 'wolf') {
        const prey = totalOf(state, 'deer') + totalOf(state, 'goat');
        if (prey >= 30) herd.size += 1;
      } else {
        herd.size = Math.min(carryingCapacity(herd.kind, size), Math.ceil(herd.size * 1.3));
      }
    }
  }

  // Starvation: no grass within 10 tiles loses 10% per 10 days.
  for (const herd of state.herds) {
    if (herd.kind === 'wolf') continue;
    let grass = false;
    for (let dy = -10; dy <= 10 && !grass; dy++)
      for (let dx = -10; dx <= 10 && !grass; dx++) {
        const b = biomeAt(state, herd.x + dx, herd.y + dy);
        if (b && HABITAT[herd.kind].includes(b)) grass = true;
      }
    if (!grass && day.dayIndex % 10 === 0) herd.size = Math.max(1, Math.floor(herd.size * 0.9));
  }
  capTotal(state, 'deer', events);
  capTotal(state, 'goat', events);
  capTotal(state, 'wolf', events);
  void rng;
}

/** Hourly animal AI: herds graze, walk, drink, sleep, flee and hunt. */
/** ext: r6 C-WONDERS: up to three tiles towards the place it is drawn to; true while it is on its way. */
function drawn(state: WorldState, herd: WorldState['herds'][number]): boolean {
  const to = herd.drawnTo!;
  if (state.tick >= to.untilTick) {
    delete herd.drawnTo;
    return false;
  }
  if (Math.max(Math.abs(herd.x - to.x), Math.abs(herd.y - to.y)) <= 5) return false;
  const path = pathFinderFor(state).find([Math.floor(herd.x), Math.floor(herd.y)], [Math.floor(to.x), Math.floor(to.y)]);
  if (!path || path.tiles.length === 0) return false;
  const [x, y] = path.tiles[Math.min(2, path.tiles.length - 1)]!;
  herd.x = x + 0.5;
  herd.y = y + 0.5;
  herd.state = 'walk';
  return true;
}

export function herdsHourly(state: WorldState, rng: Rng): void {
  if (!state.map) return;
  const size = state.map.size;
  for (const herd of state.herds) {
    const roll = rng.next();
    if (herd.drawnTo && drawn(state, herd)) continue;
    if (herd.kind === 'wolf') {
      const hungry = herdHungry(state, herd);
      herd.state = hungry ? 'hunt' : roll < 0.5 ? 'walk' : 'sleep';
    } else if (roll < 0.45) herd.state = 'graze';
    else if (roll < 0.7) herd.state = 'walk';
    else if (roll < 0.8) herd.state = 'drink';
    else if (roll < 0.9) herd.state = 'sleep';
    else herd.state = 'flee';
    if (herd.state === 'walk' || herd.state === 'hunt' || herd.state === 'flee') {
      const dx = rng.int(-1, 1);
      const dy = rng.int(-1, 1);
      const nx = herd.x + dx;
      const ny = herd.y + dy;
      const b = biomeAt(state, nx, ny);
      if (b && (HABITAT[herd.kind].includes(b) || b === 'river' || b === 'ford' || b === 'beach')) {
        herd.x = nx;
        herd.y = ny;
      }
    }
    herd.x = Math.max(0.5, Math.min(size - 0.5, herd.x));
    herd.y = Math.max(0.5, Math.min(size - 0.5, herd.y));
  }
}

export function animalsFor(state: WorldState): AnimalView[] {
  return state.herds
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((h) => ({
      id: h.id,
      kind: h.kind,
      x: h.x,
      y: h.y,
      herdId: h.id,
      state: h.state,
      size: h.size,
      ownerId: h.ownerId ?? null,
      peopleId: h.peopleId ?? null,
      penId: h.penId ?? null,
      domesticated: h.domesticated === true,
    }));
}
