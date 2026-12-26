import {
  BIOMES,
  DOOR_RULES,
  DOOR_RULE_LABELS,
  TICKS_PER_DAY,
  TICKS_PER_YEAR,
  WATER_MOMENTS,
  WONDERS,
  WONDER_IDS,
  type MindRequest,
  type SimEvent,
} from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { NEW_REACT_MOMENTS, extractFeatures, readEvent, renderRequest } from '@qh/mind';
import { village, play } from '../../test/village.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import type { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { greatWaterHourly } from './decide.js';
import { askDoor } from './door.js';
import { warn, tellOfWater } from './warned.js';

function playedYear(): MindRequest[] {
  const sim = village({ adults: 4, children: 0, seed: 3, food: 200 });
  const requests: MindRequest[] = [];
  const wonders: Array<(typeof WONDER_IDS)[number]> = [
    'rain', 'storm', 'dark_noon', 'rainbow', 'bless_harvest', 'turn_wolves',
  ];
  let played = 0;
  const step = (ticks: number): void => {
    const r = play(sim, ticks);
    requests.push(...r.requests.map((x) => x.request));
    played += ticks;
  };
  // One wonder or the great water every thirty days through the year.
  const order: Array<(typeof WONDER_IDS)[number]> = [...wonders.slice(0, 3), 'high_water', ...wonders.slice(3)];
  for (let i = 0; i < 12 && played < TICKS_PER_YEAR; i++) {
    const ticks = Math.min(30 * TICKS_PER_DAY, TICKS_PER_YEAR - played);
    step(ticks);
    if (i < order.length) {
      const kind = order[i]!;
      if (kind === 'high_water') sim.performWonder({ kind, size: 'great', waitDays: 10 });
      else sim.performWonder({ kind });
    }
  }
  expect(played).toBe(TICKS_PER_YEAR);
  return requests;
}

function makeRefuge(sim: Sim, kind: 'ship' | 'high_house', ownerId: number): StructureState {
  const state = sim.state;
  const map = state.map!;
  const [mx, my] = map.meadow;
  let best: { x: number; y: number; d: number } | null = null;
  for (let y = 0; y < map.size; y++) for (let x = 0; x < map.size; x++) {
    if (!['beach', 'grass', 'forest', 'dense_forest', 'scrub', 'hills', 'marsh'].includes(BIOMES[map.biome[y * map.size + x]!]!)) continue;
    if (state.structures.some((s) => s.x === x && s.y === y)) continue;
    const d = Math.max(Math.abs(x - mx), Math.abs(y - my));
    if (!best || d < best.d) best = { x, y, d };
  }
  const at = best ?? { x: mx, y: my };
  const s = createStructure(state, kind, at.x, at.y, ownerId);
  Object.assign(s, {
    builtTick: state.tick, progress: 100, condition: 100,
    storage: [{ item: 'roots', qty: 240 }],
    refuge: { rule: 'everyone', ownerId, helpers: [], guests: [], turnedAway: [] },
    ...(kind === 'ship' ? { data: { ...s.data, great: 1 } } : {}),
  });
  return s;
}

function playUntilOver(sim: Sim): { requests: MindRequest[]; events: SimEvent[] } {
  const requests: MindRequest[] = [];
  const events: SimEvent[] = [];
  for (let day = 0; day < 80 && sim.state.flood; day++) {
    const p = play(sim, TICKS_PER_DAY);
    requests.push(...p.requests.map((x) => x.request));
    events.push(...p.events);
  }
  expect(sim.state.flood).toBeUndefined();
  return { requests, events };
}

function momentsReached(requests: MindRequest[], events: SimEvent[]): Set<keyof typeof WATER_MOMENTS> {
  const texts = [
    ...requests.filter((r) => r.kind === 'REACT').map((r) => String(r.payload.eventText ?? '')),
    ...events
      .filter((e): e is Extract<SimEvent, { type: 'memory.write' }> => e.type === 'memory.write')
      .map((e) => e.text),
  ];
  const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const out = new Set<keyof typeof WATER_MOMENTS>();
  for (const key of Object.keys(WATER_MOMENTS) as Array<keyof typeof WATER_MOMENTS>) {
    const template = WATER_MOMENTS[key].event;
    const re = new RegExp('^' + template.split('{name}').map(escape).join('(.+)') + '$');
    if (texts.some((t) => re.test(t))) out.add(key);
  }
  return out;
}

function shipWorldMoments(): Set<keyof typeof WATER_MOMENTS> {
  const sim = village({ adults: 34, children: 0, seed: 3, food: 300 });
  const state = sim.state;
  makeRefuge(sim, 'ship', state.humans[0]!.id);
  sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
  const [a, b] = state.humans as [Human, Human];
  state.flood!.warned ??= {};
  warn(state, a, 'voice', null, 0.9);
  expect(tellOfWater(state, a, b)).toBe(true);
  const { requests, events } = playUntilOver(sim);
  return momentsReached(requests, events);
}

function houseWorldMoments(): Set<keyof typeof WATER_MOMENTS> {
  const sim = village({ adults: 8, children: 0, seed: 5, food: 120 });
  const state = sim.state;
  makeRefuge(sim, 'high_house', state.humans[0]!.id);
  sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
  const { requests, events } = playUntilOver(sim);
  return momentsReached(requests, events);
}

describe('r6 C-ECO-R6: the minds and the great water', () => {
  it("every sentence of a REACT request in a year with six wonders and a great water is one of the contract's", () => {
    const requests = playedYear();
    const names = ['Somebody', ...village({ adults: 4, children: 0, seed: 3 }).state.humans.map((h) => h.name)];
    const allowed = new Set<string>();
    for (const id of WONDER_IDS) for (const n of names) allowed.add(WONDERS[id].event.replace('{name}', n));
    for (const m of Object.values(WATER_MOMENTS)) for (const n of names) allowed.add(m.event.replace('{name}', n));
    const reacts = requests.filter((r) => r.kind === 'REACT');
    const newMoments = new Set<string>(NEW_REACT_MOMENTS);
    // The ordinary REACT sentences of older rounds remain; this round's own
    // moments are the ones Eco reads as NEW_REACT_MOMENTS.
    const ours = reacts.filter((r) => newMoments.has(readEvent(String(r.payload.eventText ?? '')).cls));
    expect(ours.length).toBeGreaterThan(0);
    const seen = new Set(ours.map((r) => String(r.payload.eventText ?? '')));
    expect([...seen].filter((t) => !allowed.has(t))).toEqual([]);
  }, 180_000);

  it('all seven moments of the water are reached', () => {
    const ship = shipWorldMoments();
    const house = houseWorldMoments();
    expect(ship.size).toBeGreaterThan(0);
    expect(house.size).toBeGreaterThan(0);
    expect([...new Set([...ship, ...house])].sort()).toEqual(Object.keys(WATER_MOMENTS).sort());
  }, 180_000);

  it('the prompt of a decision names question and options and no chances', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, knows: ['CARVING', 'RAFT', 'HUT'], food: 80 });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const h = state.humans[0]!;
    const message = 'A great water is coming. It will cover every village.';
    deliverCreatorMessage(state, {
      threadId: 1, messageId: 1, toIds: [h.id], text: message, kind: 'speech', factId: null,
    });
    sim.drainMindRequests();
    greatWaterHourly(state);
    const decide = sim
      .drainMindRequests()
      .find((r) => r.kind === 'DECIDE' && r.payload.decision === 'great_water');
    expect(decide).toBeDefined();
    const prompt = renderRequest(decide!, [], { model: 'test' });
    expect(prompt.user).toContain(String(decide!.payload.questionText));
    for (const o of decide!.payload.options as Array<{ id: string; label: string }>) {
      expect(prompt.user).toContain(o.id);
      expect(prompt.user).toContain(o.label);
    }
    expect(prompt.user).not.toContain('chances');
    expect(prompt.user).toContain('They have heard that a great water is coming.');

    const sim2 = village({ adults: 2, children: 0, seed: 3, food: 80 });
    sim2.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const ship = makeRefuge(sim2, 'ship', sim2.state.humans[0]!.id);
    const door = askDoor(sim2.state, ship);
    expect(door).toBeDefined();
    const doorPrompt = renderRequest(door!, [], { model: 'test' });
    expect(doorPrompt.user).toContain(String(door!.payload.questionText));
    for (const rule of DOOR_RULES) expect(doorPrompt.user).toContain(DOOR_RULE_LABELS[rule]);
    expect(doorPrompt.user).not.toContain('chances');
  });

  it('the six fields reach Eco in a played world', () => {
    const sim = village({ adults: 4, children: 0, seed: 3, knows: ['CARVING', 'RAFT', 'HUT'], food: 100 });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const h = state.humans[0]!;
    const message = 'A great water is coming. It will cover every village.';
    deliverCreatorMessage(state, {
      threadId: 1, messageId: 1, toIds: [h.id], text: message, kind: 'speech', factId: null,
    });
    const other = state.humans[1]!;
    expect(tellOfWater(state, h, other)).toBe(true);
    const requests: MindRequest[] = [];
    const played = play(sim, 24);
    requests.push(...played.requests.map((x) => x.request));
    const direct = sim.drainMindRequests();
    requests.push(...direct);

    const react = requests.find((r) => r.kind === 'REACT');
    expect(react).toBeDefined();
    const eventText = WATER_MOMENTS.warning.event.replace('{name}', h.name);
    expect(String(react!.payload.eventText)).toBe(eventText);
    const reactView = extractFeatures(react!, [], state.config.seed);
    expect(reactView.eventText).toBe(eventText);

    const decide = requests.find((r) => r.kind === 'DECIDE' && r.payload.decision === 'great_water');
    expect(decide).toBeDefined();
    expect(decide!.payload.decision).toBe('great_water');
    const chances = decide!.payload.chances as Record<string, number>;
    expect(Object.keys(chances).length).toBeGreaterThan(1);
    expect(Object.values(chances).every((n) => typeof n === 'number' && n >= 0)).toBe(true);
    const decideView = extractFeatures(decide!, [], state.config.seed);
    expect(decideView.decision).toBe('great_water');
    expect(decideView.chances).toEqual(chances);

    const withWater = requests.find((r) => r.persons.some((p) => p.water === 'before'));
    expect(withWater).toBeDefined();
    const waterView = extractFeatures(withWater!, [], state.config.seed);
    expect(waterView.water).toBe('before');
    expect(waterView.hotTopics).toContain('great_water');

    const reply = requests.find((r) => r.kind === 'REPLY' && r.payload.creatorMessage === message);
    expect(reply).toBeDefined();
    const messageView = extractFeatures(reply!, [], state.config.seed);
    expect(messageView.creatorMessage).toBe(message);
    expect(messageView.about).toBe('great_water');
  });
});
