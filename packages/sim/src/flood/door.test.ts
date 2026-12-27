import { DOOR_RULES, HIGH_HOUSE_CAPACITY, asksToOpen } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, village } from '../../test/village.js';
import type { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { getRegardRaw } from '../social/relationships.js';
import { stateHash } from '../testing.js';
import { callFlood, heightsOf, levelAt } from './level.js';
import { doorChances, askDoor, resolveDoor, mayComeIn, doorTick } from './door.js';

function base(adults = 12, children = 2): Sim {
  const sim = village({ adults, children, seed: 3, food: 10 });
  callFlood(sim.state, 'great', 10);
  return sim;
}

function freeTile(sim: Sim): [number, number] {
  const map = sim.state.map!;
  const s = sim.state.settlements[0]!;
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = s.x + dx;
        const y = s.y + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (sim.state.structures.some((o) => o.x === x && o.y === y)) continue;
        if (sim.state.nodes.some((n) => n.x === x && n.y === y)) continue;
        return [x, y];
      }
    }
  }
  return [s.x, s.y];
}

function refuge(sim: Sim, kind: 'ship' | 'high_house', rule: (typeof DOOR_RULES)[number], owner: Human, by: Record<number, number>): StructureState {
  const [x, y] = freeTile(sim);
  const s = createStructure(sim.state, kind, x, y, owner.id);
  Object.assign(s, { builtTick: sim.state.tick, progress: 100, condition: 100 });
  if (kind === 'ship') s.data.great = 1;
  else s.data.greatWork = 1;
  s.data.villageId = sim.state.settlements[0]!.id;
  (sim.state.flood!.works ??= {})[s.id] = { by: { ...by } };
  resolveDoor(sim.state, s, rule);
  return s;
}

function coverTick(sim: Sim, h: Human): number {
  const f = sim.state.flood!;
  const size = sim.state.map!.size;
  const { bytes, land } = heightsOf(sim.state);
  const i = Math.round(h.homeY) * size + Math.round(h.homeX);
  const elevation = bytes[i]!;
  for (let t = Math.max(sim.state.tick + 1, f.riseTick); t <= f.highTick + 12; t += 6) {
    if (land[i] === 1 && levelAt(sim.state, f, t) >= elevation) return t;
  }
  return f.highTick;
}

function place(h: Human, s: StructureState): void {
  h.x = s.x;
  h.y = s.y;
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
}

describe('r6 C-REFUGE §4/§5: the door', () => {
  it('the four chances with numbers worked out by hand', () => {
    const sim = base();
    const owner = sim.state.humans[0]!;
    Object.assign(owner.traits, { empathy: 0.5, pride: 0.4, diligence: 0.6 });
    owner.belief.faith = 80;
    const raw = {
      everyone: 0.4 + 0.6 * 0.5,
      own_people: 0.3 + 0.4 * 0.4,
      same_belief: 0.6 * 80 / 100,
      helpers: 0.2 + 0.3 * 0.6,
    };
    const sum = raw.everyone + raw.own_people + raw.same_belief + raw.helpers;
    const c = doorChances(sim.state, owner);
    expect(Object.values(c).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(c.everyone).toBeCloseTo(raw.everyone / sum, 10);
    expect(c.own_people).toBeCloseTo(raw.own_people / sum, 10);
    expect(c.same_belief).toBeCloseTo(raw.same_belief / sum, 10);
    expect(c.helpers).toBeCloseTo(raw.helpers / sum, 10);
    const more = doorChances(sim.state, owner, 0.3);
    const sumMore = sum + 0.3;
    expect(more.everyone).toBeCloseTo((raw.everyone + 0.3) / sumMore, 10);
    expect(more.own_people).toBeCloseTo(raw.own_people / sumMore, 10);
    expect(Object.values(more).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(more.everyone).toBeGreaterThan(c.everyone);
  });

  it('a message that asks to open it raises everyone by half the trust', () => {
    const sim = base();
    const owner = sim.state.humans[0]!;
    const other = sim.state.humans[1]!;
    Object.assign(owner.traits, { empathy: 0.4, pride: 0.5, diligence: 0.6 });
    owner.belief.faith = 60;
    owner.belief.trustInVoice = 0.6;
    const ship = refuge(sim, 'ship', 'own_people', owner, { [owner.id]: 100, [other.id]: 30 });
    const before = doorChances(sim.state, owner).everyone;
    const text = 'Open the door and let everyone into the ship.';
    expect(asksToOpen(text)).toBe(true);
    sim.deliverCreatorMessage({ threadId: 1, messageId: 1, toIds: [owner.id], text, kind: 'speech', factId: null });
    const req = sim.drainMindRequests().find((r) => r.kind === 'DECIDE' && r.payload.decision === 'door_rule' && r.payload.structureId === ship.id);
    expect(req).toBeDefined();
    expect(req!.subjects).toEqual([owner.id]);
    const expected = doorChances(sim.state, owner, 0.5 * owner.belief.trustInVoice);
    expect(req!.payload.chances).toEqual(expected);
    expect(expected.everyone).toBeGreaterThan(before);
    expect(owner.belief.trustInVoice).toBeGreaterThan(0.6);
  });

  it('children under twelve and the owner\'s family always come in; the rule decides about the rest: everyone', () => {
    const sim = base();
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const partner = sim.state.humans.find((h) => h.id === owner.partnerId)!;
    const child = sim.state.humans.find((h) => owner.children.includes(h.id))!;
    expect(ageOf(child, sim.state.tick)).toBeLessThan(12);
    const other = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && h.id !== child.id && ageOf(h, sim.state.tick) >= 12)!;
    const s = refuge(sim, 'ship', 'everyone', owner, { [owner.id]: 100 });
    expect(mayComeIn(sim.state, s, child)).toBe(true);
    expect(mayComeIn(sim.state, s, partner)).toBe(true);
    expect(mayComeIn(sim.state, s, other)).toBe(true);
  });

  it('children under twelve and the owner\'s family always come in; the rule decides about the rest: own_people', () => {
    const sim = base();
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const partner = sim.state.humans.find((h) => h.id === owner.partnerId)!;
    const child = sim.state.humans.find((h) => owner.children.includes(h.id))!;
    const samePeople = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && h.id !== child.id && ageOf(h, sim.state.tick) >= 12)!;
    samePeople.peopleId = owner.peopleId;
    const other = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && h.id !== child.id && h.id !== samePeople.id && ageOf(h, sim.state.tick) >= 12)!;
    other.peopleId = owner.peopleId + 99;
    const s = refuge(sim, 'high_house', 'own_people', owner, { [owner.id]: 100 });
    expect(mayComeIn(sim.state, s, child)).toBe(true);
    expect(mayComeIn(sim.state, s, partner)).toBe(true);
    expect(mayComeIn(sim.state, s, samePeople)).toBe(true);
    expect(mayComeIn(sim.state, s, other)).toBe(false);
  });

  it('children under twelve and the owner\'s family always come in; the rule decides about the rest: same_belief', () => {
    const sim = base();
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const partner = sim.state.humans.find((h) => h.id === owner.partnerId)!;
    const child = sim.state.humans.find((h) => owner.children.includes(h.id))!;
    const other = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && h.id !== child.id && ageOf(h, sim.state.tick) >= 12)!;
    owner.religiousAffiliation = 7;
    const s = refuge(sim, 'ship', 'same_belief', owner, { [owner.id]: 100 });
    expect(mayComeIn(sim.state, s, child)).toBe(true);
    expect(mayComeIn(sim.state, s, partner)).toBe(true);
    other.religiousAffiliation = 7;
    expect(mayComeIn(sim.state, s, other)).toBe(true);
    other.religiousAffiliation = 8;
    expect(mayComeIn(sim.state, s, other)).toBe(false);
    other.religiousAffiliation = null;
    owner.religiousAffiliation = null;
    owner.belief.devotions = [{ deityId: 3, devotion: 0.8 }];
    other.belief.devotions = [{ deityId: 3, devotion: 0.7 }];
    expect(mayComeIn(sim.state, s, other)).toBe(true);
    other.belief.devotions = [{ deityId: 4, devotion: 0.9 }];
    expect(mayComeIn(sim.state, s, other)).toBe(false);
  });

  it('children under twelve and the owner\'s family always come in; the rule decides about the rest: helpers', () => {
    const sim = base();
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const partner = sim.state.humans.find((h) => h.id === owner.partnerId)!;
    const child = sim.state.humans.find((h) => owner.children.includes(h.id))!;
    const helper = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && h.id !== child.id && ageOf(h, sim.state.tick) >= 12)!;
    const other = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && h.id !== child.id && h.id !== helper.id && ageOf(h, sim.state.tick) >= 12)!;
    const s = refuge(sim, 'high_house', 'helpers', owner, { [owner.id]: 100, [helper.id]: 50 });
    expect(mayComeIn(sim.state, s, child)).toBe(true);
    expect(mayComeIn(sim.state, s, partner)).toBe(true);
    expect(mayComeIn(sim.state, s, helper)).toBe(true);
    expect(mayComeIn(sim.state, s, other)).toBe(false);
  });

  it('places: thirty and forty; until two hours before, the family and the helpers have theirs kept', () => {
    const sim = base(44, 2);
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const partner = sim.state.humans.find((h) => h.id === owner.partnerId)!;
    const helper = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== partner.id && !owner.children.includes(h.id) && ageOf(h, sim.state.tick) >= 16)!;
    const ship = refuge(sim, 'ship', 'everyone', owner, { [owner.id]: 100, [helper.id]: 50 });
    const t = coverTick(sim, owner);
    sim.state.tick = t - 72;
    sim.state.flood!.phase = 'rising';
    const familyIds = new Set<number>([owner.id, partner.id, ...owner.children]);
    const ordinary = sim.state.humans.filter(
      (h) => h.alive && !familyIds.has(h.id) && h.id !== helper.id && ageOf(h, sim.state.tick) >= 12,
    );
    expect(ordinary.length).toBeGreaterThan(40);
    const away = sim.state.humans.filter((x) => familyIds.has(x.id) || x.id === helper.id);
    for (const h of away) {
      h.x = ship.x + 4;
      h.y = ship.y + 4;
    }
    for (const h of ordinary) place(h, ship);
    sim.state.eventBuffer.splice(0);
    doorTick(sim.state);
    const inside = sim.state.humans.filter((h) => h.refugeId === ship.id);
    expect(inside.length).toBeLessThan(30);
    expect(inside.every((h) => !familyIds.has(h.id) && h.id !== helper.id)).toBe(true);
    // Family and helpers arrive later: their places were kept.
    for (const h of sim.state.humans.filter((x) => familyIds.has(x.id) || x.id === helper.id)) place(h, ship);
    doorTick(sim.state);
    for (const id of [...familyIds, helper.id]) {
      expect(sim.state.humans.find((h) => h.id === id)!.refugeId).toBe(ship.id);
    }
    expect(sim.state.humans.filter((h) => h.refugeId === ship.id).length).toBeLessThanOrEqual(30);

    // A high house takes forty.
    const sim2 = base(46, 2);
    const owner2 = sim2.state.humans.find((h) => h.id === 1)!;
    const house = refuge(sim2, 'high_house', 'everyone', owner2, { [owner2.id]: 100 });
    sim2.state.tick = sim2.state.flood!.highTick - 6;
    sim2.state.flood!.phase = 'rising';
    const family2 = new Set<number>([
      owner2.id,
      ...(owner2.partnerId !== null ? [owner2.partnerId] : []),
      ...owner2.parents.filter((p): p is number => p !== null),
      ...owner2.children,
    ]);
    const crowd = sim2.state.humans.filter((h) => h.alive && !family2.has(h.id) && ageOf(h, sim2.state.tick) >= 12);
    expect(crowd.length).toBeGreaterThan(40);
    for (const h of crowd) place(h, house);
    doorTick(sim2.state);
    expect(sim2.state.humans.filter((h) => h.refugeId === house.id).length).toBeLessThanOrEqual(HIGH_HOUSE_CAPACITY);
    expect(sim2.state.humans.filter((h) => h.refugeId === house.id).length).toBe(40);

    // After the last two hours, the remaining ordinary people take the last seats.
    const sim3 = base(44, 0);
    const owner3 = sim3.state.humans.find((h) => h.id === 1)!;
    const ship3 = refuge(sim3, 'ship', 'everyone', owner3, { [owner3.id]: 100 });
    sim3.state.tick = sim3.state.flood!.highTick - 6;
    sim3.state.flood!.phase = 'rising';
    const crowd3 = sim3.state.humans.filter((h) => h.alive && h.id !== owner3.id && ageOf(h, sim3.state.tick) >= 12);
    for (const h of crowd3) place(h, ship3);
    doorTick(sim3.state);
    expect(sim3.state.humans.filter((h) => h.refugeId === ship3.id).length).toBe(30);
  });

  it('sent away once, never twice, and nobody waits at a full door', () => {
    const sim = base();
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const helper = sim.state.humans.find((h) => h.alive && h.id !== owner.id && ageOf(h, sim.state.tick) >= 16)!;
    const other = sim.state.humans.find((h) => h.alive && h.id !== owner.id && h.id !== helper.id && ageOf(h, sim.state.tick) >= 16)!;
    const ship = refuge(sim, 'ship', 'helpers', owner, { [owner.id]: 100, [helper.id]: 50 });
    const beforeAff = getRegardRaw(sim.state, other.id, owner.id).affinity;
    const beforeTrust = getRegardRaw(sim.state, other.id, owner.id).trust;
    getRegardRaw(sim.state, other.id, owner.id).affinity = 50;
    getRegardRaw(sim.state, other.id, owner.id).trust = 70;
    const t = coverTick(sim, owner);
    sim.state.tick = t - 72;
    sim.state.flood!.phase = 'rising';
    place(other, ship);
    sim.state.eventBuffer.splice(0);
    doorTick(sim.state);
    const away = sim.state.eventBuffer.filter((e) => e.type === 'refuge.turned_away' && e.structureId === ship.id && e.humanId === other.id);
    expect(away).toHaveLength(1);
    expect(ship.refuge!.turnedAway).toContain(other.id);
    expect(getRegardRaw(sim.state, other.id, owner.id).affinity).toBe(10);
    expect(getRegardRaw(sim.state, other.id, owner.id).trust).toBe(30);
    expect(sim.state.eventBuffer.some((e) => e.type === 'memory.write' && (e as { humanId?: number }).humanId === other.id && (e as { importance?: number }).importance === 8)).toBe(true);
    place(other, ship);
    doorTick(sim.state);
    expect(sim.state.eventBuffer.filter((e) => e.type === 'refuge.turned_away' && (e as { humanId?: number }).humanId === other.id)).toHaveLength(1);
    void beforeAff;
    void beforeTrust;

    // Fill the ship: nobody waits; the rest are turned away at once.
    const sim2 = base(40, 0);
    const owner2 = sim2.state.humans.find((h) => h.id === 1)!;
    const ship2 = refuge(sim2, 'ship', 'everyone', owner2, { [owner2.id]: 100 });
    sim2.state.tick = sim2.state.flood!.highTick - 6;
    sim2.state.flood!.phase = 'rising';
    const crowd = sim2.state.humans.filter((h) => h.alive && h.id !== owner2.id && ageOf(h, sim2.state.tick) >= 12);
    for (const h of crowd) place(h, ship2);
    sim2.state.eventBuffer.splice(0);
    doorTick(sim2.state);
    expect(sim2.state.humans.filter((h) => h.refugeId === ship2.id).length).toBe(30);
    const turned = sim2.state.eventBuffer.filter((e) => e.type === 'refuge.turned_away' && e.structureId === ship2.id);
    expect(turned.length).toBeGreaterThan(0);
    expect(new Set(turned.map((e) => (e as { humanId?: number }).humanId)).size).toBe(turned.length);
    for (const h of sim2.state.humans) {
      if (!turned.some((e) => (e as { humanId?: number }).humanId === h.id)) continue;
      expect(h.refugeId).toBeFalsy();
    }
  });

  it('the owner dies before the decision, and aboard', () => {
    const sim = base();
    const owner = sim.state.humans.find((h) => h.id === 1)!;
    const next = sim.state.humans.find((h) => h.alive && h.id !== owner.id && ageOf(h, sim.state.tick) >= 16)!;
    const ship = refuge(sim, 'ship', 'everyone', owner, { [owner.id]: 100, [next.id]: 80 });
    // Not decided yet: ask, then the owner dies before the hour is up.
    ship.refuge = undefined as never;
    askDoor(sim.state, ship);
    const req = sim.state.mindRequests.find((r) => r.kind === 'DECIDE' && r.payload.decision === 'door_rule' && r.payload.structureId === ship.id)!;
    expect(req).toBeDefined();
    owner.alive = false;
    owner.deathTick = sim.state.tick;
    owner.deathCause = 'illness';
    sim.state.tick = Number(req.payload.deadlineTick) + 1;
    sim.expireMindRequests();
    const decided = ship.refuge as { ownerId: number | null; rule: string } | undefined;
    expect(decided).toBeDefined();
    expect(decided!.ownerId).toBe(next.id);
    expect(DOOR_RULES).toContain(decided!.rule);
    // And people go aboard after the decision.
    const h = sim.state.humans.find((x) => x.alive && x.id !== next.id && ageOf(x, sim.state.tick) >= 12)!;
    const t = coverTick(sim, h);
    sim.state.tick = Math.max(sim.state.tick, t - 72);
    sim.state.flood!.phase = 'rising';
    place(h, ship);
    sim.state.eventBuffer.splice(0);
    doorTick(sim.state);
    expect(sim.state.eventBuffer.filter((e) => e.type === 'refuge.entered' && e.structureId === ship.id).length).toBeGreaterThanOrEqual(1);
    expect(sim.state.humans.some((x) => x.refugeId === ship.id)).toBe(true);
  }, 60_000);

  it('played: the four doors', () => {
    for (const rule of DOOR_RULES) {
      const sim = base();
      const owner = sim.state.humans.find((h) => h.id === 1)!;
      const ship = refuge(sim, 'ship', rule, owner, { [owner.id]: 100 });
      const before = stateHash(sim);
      play(sim, 6);
      expect(stateHash(sim)).not.toBe(before);
      expect(ship.refuge!.rule).toBe(rule);
    }
  });
});

it('distinguishes great ships from other ships even when afloat', () => {
  const sim = base();
  const owner = sim.state.humans[0]!;
  const ship = refuge(sim, 'ship', 'everyone', owner, { [owner.id]: 100 });
  const label = () => sim.views.pins().find((p) => p.structureId === ship.id)?.label;
  expect(label()).toMatch(/^great ship · Year /);
  ship.data.floating = 1;
  expect(label()).toMatch(/^great ship \(afloat\) · Year /);
  delete ship.data.great;
  expect(label()).toMatch(/^ship \(afloat\) · Year /);
});
