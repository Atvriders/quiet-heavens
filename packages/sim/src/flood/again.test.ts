// Found by playing two great floods in eight grown worlds: what the doors and ships do after somebody was sent away, after the landing, and the next time.
import { TICKS_PER_DAY, type DoorRule, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, village } from '../../test/village.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { ageOf, type Human } from '../humans/model.js';
import type { Sim } from '../sim.js';
import { aboardHourly } from './aboard.js';
import { doorStep, doorTick, resolveDoor } from './door.js';
import { floodHourly } from './flood.js';
import { heightsOf, levelAt } from './level.js';

const HOUR = 6;
const flood = (sim: Sim, waitDays: 10 | 40 | 120 = 10) => {
  sim.performWonder({ kind: 'high_water', size: 'great', waitDays });
  return sim.state.flood!;
};
const byId = (sim: Sim, id: number): Human => sim.state.humans.find((h) => h.id === id)!;
/** The free tile of land that is nearest to the village and that the water covers, or that it leaves dry. */
function tile(sim: Sim, under: boolean): [number, number] {
  const { state } = sim;
  const { size } = state.map!;
  const { bytes, land } = heightsOf(state);
  const home = state.settlements[0]!;
  const taken = new Set([...state.structures, ...state.nodes].map((o) => o.y * size + o.x));
  const far = (i: number) => Math.max(Math.abs((i % size) - home.x), Math.abs(Math.floor(i / size) - home.y));
  const best = [...bytes.keys()].filter((i) => land[i] === 1 && !taken.has(i) && bytes[i]! <= state.flood!.crest === under).sort((a, b) => far(a) - far(b) || a - b)[0]!;
  return [best % size, Math.floor(best / size)];
}
function refuge(sim: Sim, kind: 'ship' | 'high_house', rule: DoorRule, owner: Human, helpers: Human[] = [], at = tile(sim, kind === 'ship')): StructureState {
  const s = createStructure(sim.state, kind, ...at, owner.id);
  Object.assign(s, { builtTick: sim.state.tick, progress: 100, condition: 100 });
  if (kind === 'ship') s.data.great = 1;
  s.storage = [{ item: 'roots', qty: 200 }];
  (sim.state.flood!.works ??= {})[s.id] = { by: Object.fromEntries([owner, ...helpers].map((h, i) => [h.id, 100 - i])) };
  resolveDoor(sim.state, s, rule);
  return s;
}
function stand(h: Human, s: StructureState): void {
  Object.assign(h, { x: s.x, y: s.y, action: null, path: null, pathIndex: 0 });
}
/** On to the hour in which the water is twelve hours away from the lowest of these homes. */
function soon(sim: Sim, ...people: Human[]): void {
  const { state } = sim;
  const f = state.flood!;
  const { bytes } = heightsOf(state);
  const lowest = Math.min(...people.map((h) => bytes[h.homeY * state.map!.size + h.homeX]!));
  state.tick = Math.ceil(f.riseTick / HOUR) * HOUR - 12 * HOUR;
  while (levelAt(state, f, state.tick + 12 * HOUR) < lowest) state.tick += HOUR;
  floodHourly(state);
}
const livesAt = (h: Human, s: StructureState): void => void Object.assign(h, { homeX: s.x, homeY: s.y });
const times = (events: SimEvent[], type: SimEvent['type']): Record<number, number> => {
  const out: Record<number, number> = {};
  for (const e of events) if (e.type === type) out[(e as { humanId: number }).humanId] = (out[(e as { humanId: number }).humanId] ?? 0) + 1;
  return out;
};
const strangers = (sim: Sim, owner: Human): Human[] =>
  sim.state.humans.filter((h) => h.id !== owner.id && h.id !== owner.partnerId && ageOf(h, sim.state.tick) >= 16);

describe('r6 C-REFUGE §5/§6: once ashore, once sent away, and the next great water', () => {
  it('played: everybody goes aboard once and ashore once, in the first great water and in the second, and the ship lands each time', () => {
    const sim = village({ adults: 10, children: 0, seed: 3, food: 60 });
    let ship: StructureState | undefined;
    for (const time of ['first', 'second']) {
      const f = flood(sim);
      ship ??= refuge(sim, 'ship', 'everyone', sim.state.humans[0]!);
      const { events } = play(sim, f.endTick - sim.state.tick + TICKS_PER_DAY);
      expect(sim.state.flood, time).toBeUndefined();
      const [entered, left] = [times(events, 'refuge.entered'), times(events, 'refuge.left')];
      expect(Object.keys(entered).length, time).toBeGreaterThanOrEqual(8);
      expect(Math.max(...Object.values(entered)), `${time}: aboard`).toBe(1);
      expect(Math.max(...Object.values(left)), `${time}: ashore`).toBe(1);
      expect(events.filter((e) => e.type === 'ship.landed'), time).toHaveLength(1);
    }
  }, 120_000);

  it('a day after the landing whoever has a dry home goes ashore, the others when theirs is dry', () => {
    const sim = village({ adults: 6, children: 0, seed: 3 });
    const f = flood(sim);
    const { state } = sim;
    const [owner, , low] = state.humans as [Human, Human, Human];
    const ship = refuge(sim, 'ship', 'everyone', owner, [], tile(sim, false));
    const under = refuge(sim, 'ship', 'helpers', owner);
    livesAt(owner, ship);
    livesAt(low, under);
    const { bytes } = heightsOf(state);
    const height = bytes[low.homeY * state.map!.size + low.homeX]!;
    for (const h of [owner, low]) Object.assign(h, { refugeId: ship.id, x: ship.x, y: ship.y });
    Object.assign(f, { level: height + 1, phase: 'falling' });
    Object.assign(ship.data, { afloat: 1 });
    state.tick = Math.ceil(f.fallTick / HOUR) * HOUR;
    aboardHourly(state); // the water has left its tile: it lands
    state.tick += TICKS_PER_DAY;
    // The level itself is set once an hour by the flood; here it stands just above one of the two homes.
    Object.assign(f, { fallTick: state.tick, endTick: state.tick + 3 * TICKS_PER_DAY });
    aboardHourly(state);
    expect([owner.refugeId ?? null, low.refugeId ?? null]).toEqual([null, ship.id]);
    f.level = height - 1;
    aboardHourly(state);
    expect(low.refugeId ?? null).toBeNull();
    expect(state.eventBuffer.filter((e) => e.type === 'refuge.left')).toHaveLength(2);
  });

  it('the guests of a high house go home as soon as their own home is dry, not only when all the water has gone', () => {
    const sim = village({ adults: 6, children: 0, seed: 3 });
    const f = flood(sim);
    const { state } = sim;
    const [owner, , low] = state.humans as [Human, Human, Human];
    const house = refuge(sim, 'high_house', 'everyone', owner);
    const under = refuge(sim, 'ship', 'helpers', owner);
    livesAt(owner, house);
    livesAt(low, under);
    const height = heightsOf(state).bytes[low.homeY * state.map!.size + low.homeX]!;
    for (const h of [owner, low]) Object.assign(h, { refugeId: house.id, houseGuestId: house.id, x: house.x, y: house.y });
    state.tick = Math.ceil(f.highTick / HOUR) * HOUR;
    Object.assign(f, { level: height + 1, phase: 'high' });
    aboardHourly(state);
    expect([owner.houseGuestId ?? null, low.houseGuestId ?? null], 'while it stands high nobody leaves').toEqual([house.id, house.id]);
    f.phase = 'falling';
    Object.assign(f, { fallTick: state.tick, endTick: state.tick + 3 * TICKS_PER_DAY });
    aboardHourly(state);
    expect([owner.houseGuestId ?? null, low.houseGuestId ?? null]).toEqual([null, house.id]);
    f.level = height - 1;
    aboardHourly(state);
    expect([low.houseGuestId ?? null, low.refugeId ?? null]).toEqual([null, null]);
  });

  it('called off in the last hours: whoever is aboard already goes ashore, and whoever went uphill lives at home again', () => {
    const sim = village({ adults: 12, children: 0, seed: 3, food: 40 });
    const f = flood(sim);
    const { state } = sim;
    const owner = state.humans[0]!;
    const [aboard, uphill] = strangers(sim, owner) as [Human, Human];
    const ship = refuge(sim, 'ship', 'helpers', owner, [aboard]);
    // Both live where the water comes first, so they leave before it has begun to rise.
    const { bytes, land } = heightsOf(state);
    const size = state.map!.size;
    const lowest = [...bytes.keys()].filter((i) => land[i] === 1).sort((a, b) => bytes[a]! - bytes[b]!)[0]!;
    for (const h of [aboard, uphill]) {
      Object.assign(h, { homeX: lowest % size, homeY: Math.floor(lowest / size) });
      stand(h, ship);
    }
    soon(sim, aboard);
    expect(state.tick).toBeLessThan(f.riseTick);
    play(sim, 2 * HOUR);
    expect(aboard.refugeId).toBe(ship.id);
    expect([uphill.homeX, uphill.homeY]).not.toEqual([lowest % size, Math.floor(lowest / size)]);
    sim.performWonder({ kind: 'low_water' });
    expect(state.flood).toBeUndefined();
    play(sim, HOUR);
    expect(aboard.refugeId ?? null).toBeNull();
    for (const h of [aboard, uphill]) expect([h.homeX, h.homeY]).toEqual([lowest % size, Math.floor(lowest / size)]);
    expect(state.humans.filter((h) => h.refugeId || h.houseGuestId || h.doorGoalId)).toEqual([]);
  });

  it('the marks at the doors, on people and on ships end with the next calling', () => {
    const sim = village({ adults: 8, children: 0, seed: 3 });
    flood(sim);
    const [owner, a, b] = sim.state.humans as [Human, Human, Human];
    const ship = refuge(sim, 'ship', 'helpers', owner);
    Object.assign(ship.refuge!, { guests: [b.id], turnedAway: [a.id] });
    Object.assign(ship.data, { afloat: 1, landedTick: 5 });
    Object.assign(a, { doorTurnedAway: true });
    Object.assign(b, { doorGoalId: ship.id });
    delete sim.state.flood;
    flood(sim);
    expect(ship.refuge).toMatchObject({ rule: 'helpers', ownerId: owner.id, guests: [], turnedAway: [] });
    expect([a.doorTurnedAway ?? false, b.doorGoalId ?? null, ship.data.afloat, ship.data.landedTick]).toEqual([false, null, undefined, undefined]);
  });

  it('whoever is sent away goes to the next door that has room, and each door sends them away once', () => {
    const sim = village({ adults: 12, children: 0, seed: 3 });
    flood(sim);
    const owner = sim.state.humans[0]!;
    const [other, helper] = strangers(sim, owner) as [Human, Human];
    const shut = refuge(sim, 'ship', 'helpers', owner, [helper]);
    const open = refuge(sim, 'ship', 'everyone', owner, [], tile(sim, true));
    // Whoever has helped nowhere goes to the nearest door first: here the shut one.
    livesAt(other, shut);
    soon(sim, other);
    stand(other, shut);
    sim.state.eventBuffer.splice(0);
    doorTick(sim.state);
    expect(shut.refuge!.turnedAway).toContain(other.id);
    expect(other.refugeId ?? null).toBeNull();
    const { events } = play(sim, 4 * HOUR);
    expect(other.refugeId).toBe(open.id);
    expect(open.refuge!.guests).toContain(other.id);
    const away = [...sim.state.eventBuffer, ...events].filter((e) => e.type === 'refuge.turned_away' && e.humanId === other.id);
    expect(away.length).toBeLessThanOrEqual(1);
    expect(shut.refuge!.turnedAway).toContain(other.id);
  });

  it('whoever comes late does not walk to a door that is full', () => {
    const sim = village({ adults: 44, children: 0, seed: 3 });
    flood(sim);
    const { state } = sim;
    const owner = state.humans[0]!;
    const late = strangers(sim, owner)[35]!;
    const house = refuge(sim, 'high_house', 'everyone', owner);
    const under = refuge(sim, 'ship', 'helpers', owner);
    livesAt(late, under);
    soon(sim, late);
    const f = state.flood!;
    const height = heightsOf(state).bytes[late.homeY * state.map!.size + late.homeX]!;
    Object.assign(late, { x: house.x + 3, y: house.y });
    while (f.level < height) {
      state.tick += HOUR;
      floodHourly(state);
    }
    under.refuge!.turnedAway.push(late.id);
    late.doorTurnedAway = true;
    const guests = state.humans.filter((h) => h.id !== late.id).slice(0, 40);
    for (const h of guests) h.houseGuestId = house.id;
    expect(doorStep(state, late)).toBe(0);
    expect(late.doorGoalId ?? null).toBeNull();
    guests[7]!.alive = false;
    doorStep(state, late);
    expect(late.doorGoalId).toBe(house.id);
  });

  it('with no other door they try nothing more', () => {
    const sim = village({ adults: 12, children: 0, seed: 3 });
    flood(sim);
    const owner = sim.state.humans[0]!;
    const [other] = strangers(sim, owner) as [Human];
    const shut = refuge(sim, 'ship', 'helpers', owner);
    livesAt(other, shut);
    soon(sim, other);
    stand(other, shut);
    sim.state.eventBuffer.splice(0);
    for (let i = 0; i < 6; i++) {
      doorTick(sim.state);
      sim.state.tick += HOUR;
    }
    expect(sim.state.eventBuffer.filter((e) => e.type === 'refuge.turned_away' && e.humanId === other.id)).toHaveLength(1);
    expect(other.doorGoalId ?? null).toBeNull();
  });

  it('when the owner opens the door, those it had kept out come again, and who comes in then no longer counts as sent away', () => {
    const sim = village({ adults: 12, children: 0, seed: 3 });
    flood(sim);
    const owner = sim.state.humans[0]!;
    const [one, two] = strangers(sim, owner) as [Human, Human];
    const ship = refuge(sim, 'ship', 'helpers', owner);
    for (const h of [one, two]) livesAt(h, ship);
    soon(sim, one);
    for (const h of [one, two]) stand(h, ship);
    doorTick(sim.state);
    expect(ship.refuge!.turnedAway).toEqual(expect.arrayContaining([one.id, two.id]));
    two.alive = false;
    sim.state.eventBuffer.splice(0);
    resolveDoor(sim.state, ship, 'everyone');
    const { events } = play(sim, 2 * HOUR);
    expect(byId(sim, one.id).refugeId).toBe(ship.id);
    expect(ship.refuge!.turnedAway).not.toContain(one.id);
    expect(ship.refuge!.turnedAway).toContain(two.id);
    expect([...sim.state.eventBuffer, ...events].filter((e) => e.type === 'refuge.turned_away' && e.humanId === one.id)).toHaveLength(0);
  });

  it('a child always finds a place that is kept for children, also one who lives far away', () => {
    const sim = village({ adults: 44, children: 12, seed: 3 });
    flood(sim);
    const { state } = sim;
    const owner = state.humans[43]!;
    const children = state.humans.filter((h) => ageOf(h, state.tick) < 12);
    const [far, ...near] = children as [Human, ...Human[]];
    const ship = refuge(sim, 'ship', 'everyone', owner);
    const size = state.map!.size;
    for (const h of near) livesAt(h, ship);
    // The same height, so that the water comes to both at the same time, but more than twenty tiles away.
    const { bytes, land } = heightsOf(state);
    const height = bytes[ship.y * size + ship.x]!;
    const away = [...bytes.keys()].find((i) => land[i] === 1 && Math.abs(bytes[i]! - height) <= 3 && Math.max(Math.abs((i % size) - ship.x), Math.abs(Math.floor(i / size) - ship.y)) > 20)!;
    Object.assign(far, { homeX: away % size, homeY: Math.floor(away / size), doorGoalId: ship.id });
    soon(sim, near[0]!);
    // Nineteen are aboard, and eleven places are kept for the children who are on their way.
    for (const h of state.humans.filter((o) => ageOf(o, state.tick) >= 16).slice(0, 19)) h.refugeId = ship.id;
    for (const h of near) Object.assign(h, { doorGoalId: ship.id, x: ship.x + 5, y: ship.y });
    stand(far, ship);
    expect(doorStep(state, far)).toBe(2);
    expect(far.refugeId).toBe(ship.id);
    expect(ship.refuge!.turnedAway).toEqual([]);
  });

  it('a place is only kept for somebody who can still come to this door', () => {
    const sim = village({ adults: 44, children: 0, seed: 3 });
    flood(sim);
    const owner = sim.state.humans[0]!;
    const others = strangers(sim, owner);
    const helpers = others.slice(0, 8);
    const house = refuge(sim, 'high_house', 'everyone', others[40]!);
    const ship = refuge(sim, 'ship', 'everyone', owner, helpers);
    const crowd = others.slice(8, 40);
    for (const h of [owner, byId(sim, owner.partnerId!), ...crowd]) livesAt(h, ship);
    soon(sim, owner);
    // The helpers live in the high house already, and the owner and their partner are aboard.
    for (const h of helpers) Object.assign(h, { refugeId: house.id, houseGuestId: house.id });
    for (const h of [owner, byId(sim, owner.partnerId!), ...crowd]) stand(h, ship);
    doorTick(sim.state);
    expect(sim.state.humans.filter((h) => h.refugeId === ship.id)).toHaveLength(30);
  });
});
