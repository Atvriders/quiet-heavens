// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). For tests: a village that stands at once, and lives.
//
//   import { play, reopened, until, village } from '../../test/village.js';
//
//   const sim = village({ adults: 30, children: 8, knows: ['HUT'], food: 10 });
//   const { events, requests } = play(sim, 10 * TICKS_PER_DAY);   // ten days; Eco answers every question, as in the game
//   until(sim, 12 * 60);                                          // on to the next noon
//   const again = reopened(sim);                                  // saved, closed, opened again: from here both can be compared
//
// It stands outside src because it needs @qh/mind, which the simulation itself never imports. No build contains it.
import { BIOMES, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type Discovery, type MindRequest, type SimEvent, type WorldConfig } from '@qh/contracts';
import { EcoEngine, extractFeatures, RecentUse, SCHEMAS } from '@qh/mind';
import { createStructure } from '../src/build/basic.js';
import { settlementsDaily } from '../src/groups/peoples.js';
import { bondPair } from '../src/humans/life.js';
import type { Human } from '../src/humans/model.js';
import { Sim } from '../src/sim.js';

export interface VillageOptions {
  /** grown people of 20 to 39 years, every second one a woman; two and two are a couple with a hut of their own. At most 64 */
  adults?: number;
  /** children of 3 to 11 years of these couples */
  children?: number;
  /** what all of them know, beside fire, shelter, cooking, stone tools and baskets */
  knows?: Discovery[];
  /** units of food for each of them, in piles between the huts */
  food?: number;
  /** what they think of the voice: −1 to 1, and 0 to 100 */
  trust?: number;
  faith?: number;
  seed?: number;
  size?: WorldConfig['size'];
}

const FIRST = ['Ar', 'Be', 'Ci', 'Do', 'El', 'Fa', 'Go', 'Hu', 'Is', 'Jo', 'Ka', 'Lu'];
const SECOND = ['da', 'li', 'mo', 'ne', 'ru', 'sa', 'ti', 've'];
const nameOf = (i: number): string => FIRST[Math.floor(i / SECOND.length) % FIRST.length]! + SECOND[i % SECOND.length]!;

/** The first morning of a new world, with a whole village on the meadow. Wonders are allowed, also those on people. */
export function village(o: VillageOptions = {}): Sim {
  const { adults = 24, children = 0, knows = [], food = 5, trust = 0.6, faith = 50, seed = 3, size = 'S' } = o;
  if (adults < 2 || adults > 64 || adults + children > FIRST.length * SECOND.length) throw new Error('2 to 64 adults, 96 people at most');
  const vows = { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false, worldNotPeople: false };
  const sim = Sim.create({ worldId: 'w_village', config: { ...DEFAULT_WORLD_CONFIG, name: 'village', seed, size, vows } });
  const { state } = sim;
  const map = state.map!;
  const taken = new Set(state.nodes.map((n) => `${n.x},${n.y}`));
  const [mx, my] = map.meadow;
  /** free tiles of land, two apart, the nearest to the meadow first */
  const places: Array<[number, number]> = [];
  for (let y = my % 2; y < map.size; y += 2) for (let x = mx % 2; x < map.size; x += 2) {
    if (!['ocean', 'shallows', 'lake', 'river'].includes(BIOMES[map.biome[y * map.size + x]!]!) && !taken.has(`${x},${y}`)) places.push([x, y]);
  }
  const away = ([x, y]: [number, number]): number => Math.max(Math.abs(x - mx), Math.abs(y - my));
  places.sort((a, b) => away(a) - away(b) || a[1] - b[1] || a[0] - b[0]);
  let next = 0;
  const building = (kind: 'hut' | 'pile', owner: Human | null) => {
    const [x, y] = places[next++]!;
    const s = createStructure(state, kind, x, y, owner?.id ?? null);
    return Object.assign(s, { builtTick: 0, progress: 100 });
  };
  const person = (i: number, [x, y]: [number, number]): Human => {
    const { humanId } = sim.createHuman({ name: nameOf(i), sex: i % 2 ? 'M' : 'F', x, y, surprise: true, ageYears: 20 + ((i * 7) % 20) });
    const h = state.humans.find((p) => p.id === humanId)!;
    h.knowledge = [...new Set<Discovery>(['FIRE', 'SHELTER', 'COOKING', 'STONE_TOOLS', 'BASKETRY', ...knows])];
    Object.assign(h.belief, { heardVoice: true, trustInVoice: trust, faith });
    return h;
  };

  const couples: Human[][] = [];
  for (let i = 0; i < adults; i += 2) {
    const at = places[next]!;
    const two = [person(i, at), ...(i + 1 < adults ? [person(i + 1, at)] : [])];
    const hut = building('hut', two[0]!);
    // They all begin in one household, and now each couple gets its own.
    const household = { id: state.households.length + 1, peopleId: two[0]!.peopleId, memberIds: two.map((h) => h.id), homeStructureId: hut.id, createdTick: 0 };
    state.households.push(household);
    for (const h of two) moveTo(sim, h, household.id, hut);
    if (two[1]) bondPair(state, two[0]!, two[1]);
    couples.push(two);
  }
  const pairs = couples.filter((c) => c.length === 2);
  for (let i = 0; i < children; i += 1) {
    const [mother, father] = pairs[i % pairs.length]! as [Human, Human];
    const child = person(adults + i, [mother.homeX, mother.homeY]);
    child.birthTick = -Math.round((3 + ((i * 5) % 9) + 0.5) * TICKS_PER_YEAR);
    child.parents = [mother.id, father.id];
    child.generation = 1;
    child.knowledge = child.knowledge.filter((k) => k === 'FIRE' || k === 'SHELTER');
    for (const p of [mother, father]) p.children.push(child.id);
    const household = state.households.find((h) => h.id === mother.householdId)!;
    household.memberIds.push(child.id);
    moveTo(sim, child, household.id, { id: household.homeStructureId!, x: mother.homeX, y: mother.homeY });
  }
  for (let left = Math.round(food * (adults + children)); left > 0; left -= 80) building('pile', null).storage = [{ item: 'roots', qty: Math.min(80, left) }];
  settlementsDaily(state, 1);
  state.eventBuffer.splice(0);
  return sim;
}

function moveTo(sim: Sim, h: Human, householdId: number, home: { id: number; x: number; y: number }): void {
  const old = sim.state.households.find((x) => x.id === h.householdId);
  if (old && old.id !== householdId) old.memberIds = old.memberIds.filter((id) => id !== h.id);
  Object.assign(h, { householdId, homeX: home.x, homeY: home.y, x: home.x, y: home.y });
}

export interface Played {
  events: SimEvent[];
  requests: Array<{ tick: number; request: MindRequest; answer: any }>;
}
let engine: EcoEngine | undefined;
const used = new WeakMap<Sim, RecentUse>();

/** Lets the world run, tick by tick. Every question to a mind gets its answer from Eco in the same tick. */
export function play(sim: Sim, ticks: number, each?: (sim: Sim) => void): Played {
  engine ??= new EcoEngine();
  const recent = used.get(sim) ?? new RecentUse();
  used.set(sim, recent);
  const out: Played = { events: [], requests: [] };
  for (let i = 0; i < ticks; i += 1) {
    out.events.push(...sim.step(1));
    for (const request of sim.drainMindRequests()) {
      const answer = SCHEMAS[request.kind].parse(engine.complete(request, [], extractFeatures(request, [], sim.state.config.seed, recent.view(request))));
      recent.record(request, answer);
      out.requests.push({ tick: sim.tick, request, answer });
      out.events.push(...sim.applyMindResult({ worldId: sim.state.worldId, requestId: request.id, kind: request.kind, ok: true, source: 'template', output: answer, memoriesWritten: [] }));
    }
    each?.(sim);
  }
  return out;
}

/** Minutes after midnight. Tick 0 is six in the morning. */
export const clock = (sim: Sim): number => ((sim.tick + 36) % TICKS_PER_DAY) * 10;

/** Plays on to the next time the clock shows this minute of the day, a whole day when it shows it now. */
export function until(sim: Sim, minute: number, each?: (sim: Sim) => void): Played {
  const ticks = (Math.round(minute / 10) - clock(sim) / 10 + TICKS_PER_DAY) % TICKS_PER_DAY;
  return play(sim, ticks || TICKS_PER_DAY, each);
}

/** Saved, closed and opened again. Eco forgets which lines it used, in both, so that the two worlds can be compared with `stateHash`. */
export function reopened(sim: Sim): Sim {
  used.set(sim, new RecentUse());
  return Sim.restore(sim.snapshot());
}
