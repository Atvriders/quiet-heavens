// P15.2 C-QUARREL: people fall out for a reason and make up.
import { Rng, TICKS_PER_DAY, type QuarrelCause } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { agree, play, reopened, toldBy, village } from '../../test/village.js';
import { relationshipDramaDaily } from '../family/family.js';
import { completeAction } from '../humans/actions.js';
import { addItemForce, countItem } from '../humans/items.js';
import { kill } from '../humans/life.js';
import type { Human } from '../humans/model.js';
import { mindTick } from '../mind/triggers.js';
import { socialHourly } from '../social/relationships.js';
import { diaryDay } from '../talk/diary.js';
import { talkFacts } from '../talk/facts.js';
import { stateHash } from '../testing.js';
import { causeOf, makePeace, quarrelsDaily, quarrelsHourly } from './quarrel.js';
import { ensureTie, getRegardRaw, setBond, tieBetween } from './relationships.js';

const DAY = TICKS_PER_DAY;
const at = (h: Human, x: number, y: number): void => {
  h.x = x;
  h.y = y;
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
  h.forcedAction = null;
  h.forcedTarget = undefined;
  h.peaceWith = undefined;
};
const clearFood = (h: Human): void => {
  h.inventory = [];
  h.needs.satiety = 100;
};
const fresh = (adults = 2) => village({ adults, children: 0, seed: 5 });

describe('R7 C-QUARREL', () => {
  it('the hungry one quarrels with the one who carries food, and the event and both diaries say why', () => {
    const sim = fresh();
    const [a, b] = sim.state.humans as [Human, Human];
    at(a, a.homeX, a.homeY);
    at(b, a.homeX, a.homeY);
    a.traits.empathy = 0;
    a.mood = 20;
    b.needs.satiety = 95;
    b.inventory = [];
    addItemForce(sim.state, b, 'roots', 6);
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 50;
    let tries = 0;
    while (a.grudge === undefined && tries++ < 1000) {
      a.action = null;
      b.action = null;
      a.forcedAction = null;
      a.needs.satiety = 40;
      a.inventory = [];
      quarrelsHourly(sim.state);
    }
    expect(a.grudge, `after ${tries} hours`).toMatchObject({ id: b.id, cause: 'food' });
    expect(a.forcedAction).toBe('ARGUE');
    expect(a.forcedTarget).toEqual({ kind: 'human', id: b.id });
    const quarrelAt = sim.state.tick;
    completeAction(sim.state, a, 'ARGUE', { kind: 'human', id: b.id });
    a.forcedAction = null;
    a.forcedTarget = undefined;
    const events = sim.step(1);
    const argued = events.find((e) => e.type === 'human.argued');
    expect(argued).toMatchObject({ humanId: a.id, otherId: b.id, cause: 'food' });
    for (const [who, part] of [[a, 'did'], [b, 'got']] as const) {
      expect(who.diary?.life.find((m) => m.kind === 'argued' && m.who.includes((who === a ? b : a).id))).toMatchObject({ part, thing: 'food' });
    }
    expect(tie.quarrel?.cause).toBe('food');
    expect(a.quarrelTick).toBe(quarrelAt);
    expect(b.quarrelTick).toBe(quarrelAt);
  });

  it('each of the four causes is found, and none when one of its conditions is missing', () => {
    const sim = village({ adults: 8, children: 0, seed: 5 });
    const hs = sim.state.humans as Human[];
    const reset = (): void => {
      sim.state.tick = 0;
      sim.state.ties = [];
      sim.state.regards = [];
      for (const h of hs) {
        h.partnerId = null;
        h.householdId = null;
        h.needs.satiety = 100;
        h.needs.energy = 80;
        h.inventory = [];
        h.action = null;
        h.path = null;
        h.pathIndex = 0;
        h.diary = { days: [], life: [] };
        h.belief.heardVoice = true;
        h.belief.trustInVoice = 0.6;
        h.illUntilTick = null;
        h.traits.empathy = 0.5;
      }
    };
    const [x, y, z, w] = hs as [Human, Human, Human, Human];

    // food
    reset();
    x.needs.satiety = 40;
    addItemForce(sim.state, y, 'roots', 4);
    expect(causeOf(sim.state, x, y)).toBe('food');
    x.needs.satiety = 55;
    expect(causeOf(sim.state, x, y)).toBeNull();
    x.needs.satiety = 40;
    y.inventory = [];
    addItemForce(sim.state, y, 'roots', 3);
    expect(causeOf(sim.state, x, y)).toBeNull();
    x.inventory = [];
    addItemForce(sim.state, x, 'roots', 1);
    expect(causeOf(sim.state, x, y)).toBeNull();

    // love: a partner's jealousy, and two free people fond of the same free person
    reset();
    x.partnerId = z.id;
    z.partnerId = x.id;
    const couple = ensureTie(sim.state, x.id, z.id);
    couple.pangTick = sim.state.tick;
    couple.pangOver = y.id;
    expect(causeOf(sim.state, x, y)).toBe('love');
    couple.pangTick = sim.state.tick - 4 * DAY;
    expect(causeOf(sim.state, x, y)).toBeNull();
    couple.pangTick = sim.state.tick;
    couple.pangOver = w.id;
    expect(causeOf(sim.state, x, y)).toBeNull();

    reset();
    // x, y and z are free, x and y of one sex, z of the other; x and y both fond of z.
    x.sex = 'F';
    y.sex = 'F';
    z.sex = 'M';
    ensureTie(sim.state, x.id, y.id).familiarity = 20;
    ensureTie(sim.state, x.id, z.id);
    ensureTie(sim.state, y.id, z.id);
    getRegardRaw(sim.state, x.id, z.id).affinity = 30;
    getRegardRaw(sim.state, y.id, z.id).affinity = 30;
    expect(causeOf(sim.state, x, y)).toBe('love');
    z.partnerId = w.id;
    expect(causeOf(sim.state, x, y)).toBeNull();
    z.partnerId = null;
    getRegardRaw(sim.state, y.id, z.id).affinity = 20;
    expect(causeOf(sim.state, x, y)).toBeNull();

    // work: from noon, x built today or yesterday, y does no work today
    reset();
    sim.state.tick = 36; // 12:00
    const today = diaryDay(sim.state.tick);
    x.diary = { days: [{ day: today, deeds: [{ act: 'BUILD', n: 1, who: [], x: 0, y: 0 }] }], life: [] };
    y.needs.energy = 50;
    expect(causeOf(sim.state, x, y)).toBe('work');
    sim.state.tick = 30; // 11:00
    expect(causeOf(sim.state, x, y)).toBeNull();
    sim.state.tick = 36;
    y.needs.energy = 30;
    expect(causeOf(sim.state, x, y)).toBeNull();
    y.needs.energy = 50;
    y.diary = { days: [{ day: today, deeds: [{ act: 'GATHER_WOOD', n: 1, who: [], x: 0, y: 0 }] }], life: [] };
    expect(causeOf(sim.state, x, y)).toBeNull();
    y.diary = { days: [], life: [] };
    x.diary = { days: [{ day: today - 3, deeds: [{ act: 'BUILD', n: 1, who: [], x: 0, y: 0 }] }], life: [] };
    expect(causeOf(sim.state, x, y)).toBeNull();

    // voice: one trusts, the other does not, and they talked within the hour
    reset();
    x.belief.trustInVoice = 0.9;
    y.belief.trustInVoice = 0.1;
    const tie = ensureTie(sim.state, x.id, y.id);
    tie.familiarity = 20;
    getRegardRaw(sim.state, x.id, y.id).lastTalkTick = sim.state.tick - 3;
    getRegardRaw(sim.state, y.id, x.id).lastTalkTick = sim.state.tick - 3;
    expect(causeOf(sim.state, x, y)).toBe('voice');
    getRegardRaw(sim.state, x.id, y.id).lastTalkTick = sim.state.tick - 7;
    getRegardRaw(sim.state, y.id, x.id).lastTalkTick = sim.state.tick - 7;
    expect(causeOf(sim.state, x, y)).toBeNull();
    getRegardRaw(sim.state, x.id, y.id).lastTalkTick = sim.state.tick - 3;
    getRegardRaw(sim.state, y.id, x.id).lastTalkTick = sim.state.tick - 3;
    y.belief.trustInVoice = 0.6;
    expect(causeOf(sim.state, x, y)).toBeNull();
  });

  it('two quarrel at most once in ten days, nobody more than once in five, and a people once a day', () => {
    const trigger = (setup: (sim: ReturnType<typeof fresh>, a: Human, b: Human, tie: ReturnType<typeof ensureTie>) => void): boolean => {
      const sim = fresh();
      const [a, b] = sim.state.humans as [Human, Human];
      at(a, a.homeX, a.homeY);
      at(b, a.homeX, a.homeY);
      a.traits.empathy = 0;
      a.mood = 20;
      a.needs.satiety = 40;
      a.inventory = [];
      b.needs.satiety = 95;
      b.inventory = [];
      addItemForce(sim.state, b, 'roots', 6);
      const tie = ensureTie(sim.state, a.id, b.id);
      tie.familiarity = 50;
      setup(sim, a, b, tie);
      for (let i = 0; i < 1000 && a.grudge === undefined; i++) quarrelsHourly(sim.state);
      return a.grudge !== undefined;
    };
    const now = fresh().state.tick;
    const today = diaryDay(now);
    expect(trigger(() => undefined)).toBe(true);
    expect(trigger((_s, _a, _b, tie) => { tie.quarrelTick = now - 9 * DAY; })).toBe(false);
    expect(trigger((_s, _a, _b, tie) => { tie.quarrelTick = now - 10 * DAY; })).toBe(true);
    expect(trigger((_s, a) => { a.quarrelTick = now - 4 * DAY; })).toBe(false);
    expect(trigger((_s, a) => { a.quarrelTick = now - 5 * DAY; })).toBe(true);
    expect(trigger((_s, _a, b) => { b.quarrelTick = now - 4 * DAY; })).toBe(false);
    expect(trigger((s) => { s.state.quarrelDay = { [s.state.humans[0]!.peopleId]: today }; })).toBe(false);
    expect(trigger((s) => { s.state.quarrelDay = { [s.state.humans[0]!.peopleId]: today - 1 }; })).toBe(true);
    // an open quarrel is not started again while it stands
    expect(trigger((_s, a, b, tie) => { tie.quarrel = { tick: now, cause: 'food', by: a.id }; })).toBe(false);
  });

  it('one quarrel alone makes nobody a rival, neither at once nor at midnight', () => {
    const sim = fresh();
    const [a, b] = sim.state.humans as [Human, Human];
    at(a, a.homeX, a.homeY);
    at(b, a.homeX, a.homeY);
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 50;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const r = getRegardRaw(sim.state, x.id, y.id);
      r.affinity = -15;
      r.trust = 40;
    }
    a.grudge = { id: b.id, cause: 'food', untilTick: sim.state.tick + 12 };
    completeAction(sim.state, a, 'ARGUE', { kind: 'human', id: b.id });
    expect(tie.bond).not.toBe('rival');
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.rivals')).toBe(false);
    expect(tie.quarrel).toMatchObject({ cause: 'food', by: a.id });
    expect(a.grudge).toBeUndefined();
    sim.state.eventBuffer.splice(0);
    relationshipDramaDaily(sim.state);
    expect(tie.bond).not.toBe('rival');
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.rivals')).toBe(false);
  });

  it('the kinder one walks over, and both like each other more again', () => {
    const sim = fresh();
    const [a, b] = sim.state.humans as [Human, Human];
    at(a, a.homeX, a.homeY);
    at(b, a.homeX, a.homeY);
    a.traits.empathy = 0.9;
    b.traits.empathy = 0.1;
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 50;
    tie.quarrel = { tick: sim.state.tick, cause: 'work', by: a.id };
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const r = getRegardRaw(sim.state, x.id, y.id);
      r.affinity = 0;
      r.trust = 50;
    }
    let walker: Human | undefined;
    let other: Human | undefined;
    for (let day = 0; day < 10 && walker === undefined; day++) {
      sim.state.tick += DAY;
      a.illUntilTick = null;
      b.illUntilTick = null;
      a.action = null;
      b.action = null;
      quarrelsDaily(sim.state);
      if (a.peaceWith !== undefined) [walker, other] = [a, b];
      else if (b.peaceWith !== undefined) [walker, other] = [b, a];
    }
    expect(walker, 'the kinder one').toBe(a);
    expect(other).toBe(b);
    expect(a.peaceWith).toBe(b.id);
    expect(a.forcedAction).toBe('TALK');
    expect(a.forcedTarget).toEqual({ kind: 'human', id: b.id });
    const before = { a: getRegardRaw(sim.state, a.id, b.id).affinity, b: getRegardRaw(sim.state, b.id, a.id).affinity, at: getRegardRaw(sim.state, a.id, b.id).trust, bt: getRegardRaw(sim.state, b.id, a.id).trust };
    at(a, a.homeX, a.homeY);
    at(b, a.homeX, a.homeY);
    a.peaceWith = b.id;
    a.forcedAction = 'TALK';
    a.forcedTarget = { kind: 'human', id: b.id };
    sim.state.eventBuffer.splice(0);
    completeAction(sim.state, a, 'TALK', { kind: 'human', id: b.id });
    expect(tie.quarrel).toBeUndefined();
    expect(a.peaceWith).toBeUndefined();
    expect(getRegardRaw(sim.state, a.id, b.id).affinity).toBeGreaterThanOrEqual(before.a + 12);
    expect(getRegardRaw(sim.state, b.id, a.id).affinity).toBeGreaterThanOrEqual(before.b + 12);
    expect(getRegardRaw(sim.state, a.id, b.id).trust).toBeGreaterThanOrEqual(before.at + 8);
    expect(getRegardRaw(sim.state, b.id, a.id).trust).toBeGreaterThanOrEqual(before.bt + 8);
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.reconciled')).toBe(true);
  });

  it('after a quarrel about food they bring something to eat', () => {
    const sim = fresh();
    const [a, b] = sim.state.humans as [Human, Human];
    at(a, a.homeX, a.homeY);
    at(b, a.homeX, a.homeY);
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 50;
    tie.quarrel = { tick: sim.state.tick, cause: 'food', by: a.id };
    clearFood(a);
    clearFood(b);
    addItemForce(sim.state, a, 'roots', 3);
    sim.state.eventBuffer.splice(0);
    makePeace(sim.state, a, b);
    expect(countItem(a, 'roots')).toBe(2);
    expect(countItem(b, 'roots')).toBe(1);
    expect(sim.state.eventBuffer.some((e) => e.type === 'food.shared' && e.fromId === a.id && e.toId === b.id && e.qty === 1)).toBe(true);
    expect(tie.quarrel).toBeUndefined();
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.reconciled')).toBe(true);
  });

  it('after twenty days it is over without a word, or they are rivals', () => {
    const sim = village({ adults: 6, children: 0, seed: 5 });
    const [a, b, c, d, e, f] = sim.state.humans as [Human, Human, Human, Human, Human, Human];
    sim.state.tick = 10 * DAY;
    const open = (x: Human, y: Human, cause: QuarrelCause, affinity: number): ReturnType<typeof ensureTie> => {
      const tie = ensureTie(sim.state, x.id, y.id);
      tie.familiarity = 50;
      tie.quarrel = { tick: sim.state.tick - 20 * DAY, cause, by: x.id };
      for (const [p, q] of [[x, y], [y, x]] as const) {
        const r = getRegardRaw(sim.state, p.id, q.id);
        r.affinity = affinity;
        r.trust = 50;
      }
      return tie;
    };
    const gentle = open(a, b, 'work', -5);
    const hard = open(c, d, 'voice', -10);
    setBond(sim.state, hard, 'none');
    const dead = open(e, f, 'food', 0);
    kill(sim.state, f, 'illness');
    sim.state.eventBuffer.splice(0);
    quarrelsDaily(sim.state);
    expect(gentle.quarrel).toBeUndefined();
    expect(gentle.bond).not.toBe('rival');
    expect(hard.quarrel).toBeUndefined();
    expect(hard.bond).toBe('rival');
    expect(dead.quarrel).toBeUndefined();
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.rivals' && e.a === c.id && e.b === d.id)).toBe(true);
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.reconciled')).toBe(false);
  });

  it('two who are angry with each other have no small talk', () => {
    const sim = fresh();
    const [a, b] = sim.state.humans as [Human, Human];
    at(a, a.homeX, a.homeY);
    at(b, a.homeX, a.homeY);
    a.needs.satiety = 100;
    b.needs.satiety = 100;
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 50;
    tie.quarrel = { tick: sim.state.tick, cause: 'work', by: a.id };
    for (const [x, y] of [[a, b], [b, a]] as const) getRegardRaw(sim.state, x.id, y.id).lastTalkTick = sim.state.tick - 10000;
    const affinity = getRegardRaw(sim.state, a.id, b.id).affinity;
    sim.state.tick = 6;
    sim.state.mindRequests.splice(0);
    mindTick(sim.state);
    const conversed = (): boolean => sim.state.mindRequests.some((r) => (r.kind === 'CONVERSE_SCENE' || r.kind === 'CONVERSE_TURN') && r.subjects.includes(a.id) && r.subjects.includes(b.id));
    expect(conversed()).toBe(false);
    socialHourly(sim.state);
    expect(getRegardRaw(sim.state, a.id, b.id).affinity).toBe(affinity);
    tie.quarrel = undefined;
    sim.state.tick = 12;
    for (const [x, y] of [[a, b], [b, a]] as const) getRegardRaw(sim.state, x.id, y.id).lastTalkTick = sim.state.tick - 10000;
    sim.state.mindRequests.splice(0);
    mindTick(sim.state);
    expect(conversed()).toBe(true);
  });

  it('asked to make up they go and do it, and tell the voice when the other one refuses', () => {
    const seedWith = (low: number, high: number): [number, number, number, number] => {
      for (let seed = 1; seed < 200; seed++) {
        const rng = Rng.fromSeed(seed, 'test');
        const first = [...rng.s] as [number, number, number, number];
        const r = rng.next();
        if (r >= low && r < high) return first;
      }
      throw new Error('no seed');
    };
    const setup = (): { sim: ReturnType<typeof fresh>; a: Human; b: Human; tie: ReturnType<typeof ensureTie> } => {
      const sim = fresh();
      const [a, b] = sim.state.humans as [Human, Human];
      at(a, a.homeX, a.homeY);
      at(b, a.homeX, a.homeY);
      for (const h of [a, b]) {
        h.needs.satiety = 100;
        h.needs.energy = 100;
      }
      const tie = ensureTie(sim.state, a.id, b.id);
      tie.familiarity = 50;
      tie.quarrel = { tick: sim.state.tick, cause: 'work', by: a.id };
      return { sim, a, b, tie };
    };
    const keep = (sim: ReturnType<typeof fresh>, a: Human, b: Human) => (): void => {
      b.x = a.x;
      b.y = a.y;
      b.action = null;
      b.path = null;
      b.pathIndex = 0;
    };
    // Bay agrees: empathy 1 gives a chance of 0.9.
    const good = setup();
    expect(talkFacts(good.sim.state, good.a, '').people.find((p) => p.id === good.b.id)?.open).toBe(true);
    good.b.traits.empathy = 1;
    agree(good.sim, good.a, { act: 'TALK', target: good.b.name, then: 'peace' });
    expect(good.a.errand?.then).toBe('peace');
    good.sim.state.rng.social = seedWith(0, 0.9);
    const went = play(good.sim, 48, keep(good.sim, good.a, good.b)).events;
    expect(went.some((e) => e.type === 'relationship.reconciled' && e.a === good.a.id && e.b === good.b.id)).toBe(true);
    expect(good.tie.quarrel).toBeUndefined();
    expect(toldBy(went, good.a)).toHaveLength(1);

    // Bay refuses: empathy 0 gives a chance of 0.4, and the roll is above it.
    const bad = setup();
    bad.b.traits.empathy = 0;
    agree(bad.sim, bad.a, { act: 'TALK', target: bad.b.name, then: 'peace' });
    bad.sim.state.rng.social = seedWith(0.4, 1);
    const refused = play(bad.sim, 48, keep(bad.sim, bad.a, bad.b)).events;
    expect(refused.some((e) => e.type === 'relationship.reconciled')).toBe(false);
    expect(bad.tie.quarrel).toBeDefined();
    expect(toldBy(refused, bad.a)).toHaveLength(1);
  });

  it('a world saved in the middle of a quarrel goes on in the same way', () => {
    const sim = fresh(4);
    const [a, b, c, d] = sim.state.humans as [Human, Human, Human, Human];
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 50;
    tie.quarrel = { tick: sim.state.tick, cause: 'work', by: a.id };
    a.grudge = { id: b.id, cause: 'work', untilTick: sim.state.tick + 12 };
    a.forcedAction = 'ARGUE';
    a.forcedTarget = { kind: 'human', id: b.id };
    const other = ensureTie(sim.state, c.id, d.id);
    other.familiarity = 50;
    other.quarrel = { tick: sim.state.tick, cause: 'food', by: c.id };
    c.peaceWith = d.id;
    c.forcedAction = 'TALK';
    c.forcedTarget = { kind: 'human', id: d.id };
    const twin = reopened(sim);
    expect(stateHash(twin)).toBe(stateHash(sim));
    for (let i = 0; i < 24; i++) {
      sim.step(1);
      twin.step(1);
    }
    expect(stateHash(twin)).toBe(stateHash(sim));
  });

  it('in forty days a village falls out by itself for more than one reason, and most make up', () => {
    const sim = village({ adults: 40, children: 8, food: 2, trust: 0.6, seed: 13 });
    const state = sim.state;
    const hs = state.humans as Human[];
    // Free people who are fond of the same person: a real cause for love.
    for (const h of hs.slice(0, 8)) {
      const old = h.partnerId === null ? undefined : hs.find((o) => o.id === h.partnerId);
      if (old) {
        old.partnerId = null;
        const t = tieBetween(state, h.id, old.id);
        if (t) setBond(state, t, 'none');
      }
      h.partnerId = null;
    }
    for (const s of state.structures) if (s.storage) s.storage = [];
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i]!;
      h.inventory = [];
      h.action = null;
      h.path = null;
      h.needs.satiety = i % 2 === 0 ? 45 : 95;
      h.needs.energy = 80;
      h.belief.heardVoice = true;
      h.belief.trustInVoice = i % 2 === 0 ? 0.95 : 0.05;
      if (i % 2 === 1) addItemForce(state, h, 'roots', 6);
    }
    const [w1, w2, man] = hs as [Human, Human, Human];
    w1.sex = 'F';
    w2.sex = 'F';
    man.sex = 'M';
    const a = ensureTie(state, w1.id, w2.id);
    a.familiarity = 30;
    ensureTie(state, w1.id, man.id).familiarity = 30;
    ensureTie(state, w2.id, man.id).familiarity = 30;
    getRegardRaw(state, w1.id, man.id).affinity = 40;
    getRegardRaw(state, w2.id, man.id).affinity = 40;
    const days = 40;
    const played = play(sim, days * DAY);
    const argued = played.events.filter((e) => e.type === 'human.argued');
    const causes = new Set(argued.map((e) => e.cause).filter((c): c is QuarrelCause => c !== undefined));
    expect(causes.size, `causes: ${[...causes].join(', ')}`).toBeGreaterThan(1);
    const end = sim.state.tick;
    const old = argued.filter((e) => e.tick <= end - 20 * DAY);
    const made = old.filter((e) => played.events.some((r) => r.type === 'relationship.reconciled' && Math.min(r.a, r.b) === Math.min(e.a, e.b) && Math.max(r.a, r.b) === Math.max(e.a, e.b) && r.tick >= e.tick && r.tick <= e.tick + 20 * DAY));
    expect(old.length).toBeGreaterThan(0);
    expect(made.length).toBeGreaterThanOrEqual(Math.ceil(old.length * 0.5));
  }, 60_000);
});
