// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). For tests: a village that stands at once, and lives.
//
//   import { play, reopened, until, village } from '../../test/village.js';
//
//   const sim = village({ adults: 30, children: 8, knows: ['HUT'], food: 10 });
//   const { events, requests } = play(sim, 10 * TICKS_PER_DAY);   // ten days; Eco answers every question, as in the game
//   until(sim, 12 * 60);                                          // on to the next noon
//   const again = reopened(sim);                                  // saved, closed, opened again: from here both can be compared
//   const { text, left, cells } = say(sim, h, 'Go fishing.');     // round 7: the voice speaks to one of them, and this is the answer
//   agree(sim, h, { act: 'FISH' });                               // round 7: they have agreed to it, without a conversation
//
// It stands outside src because it needs @qh/mind, which the simulation itself never imports. No build contains it.
import { BIOMES, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type Discovery, type ErrandAsked, type MindRequest, type SimEvent, type TalkLeft, type TalkState, type WorldConfig } from '@qh/contracts';
import { EcoEngine, ECO_SCHEMAS, extractFeatures, RecentUse } from '@qh/mind';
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
  /** `lines`: the ids of the corpus lines the answer was made of */
  requests: Array<{ tick: number; request: MindRequest; answer: any; lines: string[] }>;
}
let engine: EcoEngine | undefined;
const used = new WeakMap<Sim, RecentUse>();

/** Every question to a mind gets its answer from Eco in the same tick, as in the game. */
function answerAll(sim: Sim, out: Played): void {
  engine ??= new EcoEngine();
  const recent = used.get(sim) ?? new RecentUse();
  used.set(sim, recent);
  for (const request of sim.drainMindRequests()) {
    const raw = engine.complete(request, [], extractFeatures(request, [], sim.state.config.seed, recent.view(request)));
    recent.record(request, raw);
    const answer = { ...ECO_SCHEMAS[request.kind].parse(raw) };
    out.requests.push({ tick: sim.tick, request, answer, lines: ((raw as { parts?: Array<{ fragmentId: string }> }).parts ?? []).map((p) => p.fragmentId) });
    out.events.push(...sim.applyMindResult({ worldId: sim.state.worldId, requestId: request.id, kind: request.kind, ok: true, source: 'template', output: answer, memoriesWritten: [] }));
  }
}

/** Lets the world run, tick by tick. */
export function play(sim: Sim, ticks: number, each?: (sim: Sim) => void): Played {
  const out: Played = { events: [], requests: [] };
  for (let i = 0; i < ticks; i += 1) {
    out.events.push(...sim.step(1));
    answerAll(sim, out);
    each?.(sim);
  }
  return out;
}

/** how often the voice has spoken to each of them */
const spoken = new WeakMap<Sim, Map<number, number>>();
function speakTo(sim: Sim, h: Human, text: string): SimEvent[] {
  const times = spoken.get(sim) ?? new Map<number, number>();
  spoken.set(sim, times);
  const before = times.get(h.id) ?? 0;
  times.set(h.id, before + 1);
  return sim.deliverCreatorMessage({ threadId: 5000 + h.id, messageId: 1000 * h.id + before, toIds: [h.id], text, kind: 'speech', factId: null });
}

/** The voice says something to one person. `left` is what stays of the answer, `cells` says where the lines are from: 'ask.fish/what/yes'. */
export function say(sim: Sim, h: Human, text: string): { text: string; left: TalkLeft; cells: string[]; events: SimEvent[] } {
  const out: Played = { events: speakTo(sim, h, text), requests: [] };
  for (let i = 0; i <= 6; i += 1) {
    answerAll(sim, out);
    const r = out.requests.find((x) => x.request.kind === 'REPLY' && x.request.subjects[0] === h.id);
    if (r) return { text: r.answer.reply, left: r.answer.left, cells: r.lines.flatMap((id) => /^t:(.*):[^:]*$/.exec(id)?.[1] ?? []), events: out.events };
    out.events.push(...sim.step(1));
  }
  throw new Error(`${h.name} did not answer "${text}"`);
}

/** What they say later when they have agreed to something with `agree`. */
export const WORDS = { done: 'There. {got}. Is that enough?', failed: 'It came to nothing.', lacking: 'I could not do it. {why}.' };
/** They have agreed to do something for the voice, just as after "Go fishing." and "I will." `ai`: an AI model gave the answer. */
export function agree(sim: Sim, h: Human, asked: Partial<ErrandAsked> & Pick<ErrandAsked, 'act'>, ai = false): TalkState {
  const events = speakTo(sim, h, 'Do something for me.');
  const request = sim.drainMindRequests().filter((r) => r.kind === 'REPLY').at(-1);
  if (!request) throw new Error(`${h.name} did not hear it (${events.length} events)`);
  engine ??= new EcoEngine();
  const raw = engine.complete(request, [], extractFeatures(request, [], 1)) as Record<string, unknown>;
  const state: TalkState = { tick: sim.tick, matter: 'ask.wood', facet: 'what', state: 'yes', who: [], moment: null, day: null, thing: null, waits: null, asked: [], name: null, you: [], words: [], hurt: null };
  const left: TalkLeft = { state, errand: { target: null, later: false, then: null, ...WORDS, ...asked }, deal: null, foretold: null, tone: 0 };
  const output = ECO_SCHEMAS.REPLY.parse(ai ? { ...raw, left: undefined } : { ...raw, left });
  sim.applyMindResult({ worldId: sim.state.worldId, requestId: request.id, kind: 'REPLY', ok: true, source: ai ? 'llm' : 'template', output, memoriesWritten: [] });
  return state;
}
/** What somebody said to the voice, in the order in which they said it. */
export const toldBy = (events: SimEvent[], h: Human): string[] => events.flatMap((e) => (e.type === 'creator.reply' && e.humanId === h.id ? [e.text] : []));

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
  const again = Sim.restore(sim.snapshot());
  spoken.set(again, new Map(spoken.get(sim)));
  return again;
}
