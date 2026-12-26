import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR } from '@qh/contracts';
import { Sim, checkKingdoms, createStructure, kingdomDaily, kingdomOf, makeServants, noteChiefChange, type Human } from '../index.js';
import { addItem } from '../humans/items.js';
import { recomputeRoles, rolesDaily } from '../roles/roles.js';
import { getRegard } from '../social/relationships.js';

/**
 * C-KINGDOM-R4 (round 4), locked. Written by the reviewer; copy it unchanged.
 *
 * Round 3 built kingdoms that no world could reach: one ruler from outside the
 * family set the count of passings back to zero, chiefs were chosen every third
 * year although the contract says every year, nobody had a founder's tomb after
 * an era, and a time skip left the crown on someone long dead. Servants gave
 * every berry they picked to a store nobody ate from, and starved beside it.
 */

function world(adults: number): { sim: Sim; people: Human[] } {
  const sim = Sim.create({ worldId: 'w_r4kings', config: { ...DEFAULT_WORLD_CONFIG, seed: 26, size: 'S' } });
  const [x, y] = sim.state.map!.meadow;
  for (let i = 0; i < adults; i++) {
    const name = `${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}lo`;
    sim.createHuman({ name, sex: i % 2 ? 'M' : 'F', x, y, surprise: true, ageYears: 30 });
  }
  return { sim, people: sim.state.humans.slice(0, adults) };
}

/** Everyone else respects `h` this much; at 30 years old and without a family, that alone decides influence. */
function respect(sim: Sim, h: Human, much: number): void {
  for (const o of sim.state.humans) if (o.id !== h.id) getRegard(sim.state, o.id, h.id).respect = much;
}

const chiefOf = (sim: Sim) => sim.state.humans.find((h) => h.alive && h.roles.includes('chief')) ?? null;

function die(sim: Sim, h: Human): void {
  h.alive = false;
  h.deathTick = sim.state.tick;
  h.deathCause = 'old_age';
}

/** Sixty-two people, a founder's tomb and two passings from parent to child: the third in the line is king. */
function kingdom(): { sim: Sim; king: Human; people: Human[] } {
  const { sim, people } = world(62);
  const [founder, child, grand] = people as [Human, Human, Human];
  child.parents = [founder.id, null];
  grand.parents = [child.id, null];
  die(sim, founder);
  const [x, y] = sim.state.map!.meadow;
  const tomb = createStructure(sim.state, 'tomb', x, y, null);
  tomb.progress = 100;
  tomb.builtTick = 0;
  tomb.data.bodyId = founder.id;
  for (const h of [founder, child, grand]) noteChiefChange(sim.state, 1, h.id);
  grand.roles = ['chief'];
  checkKingdoms(sim.state);
  expect(kingdomOf(sim.state, 1)?.kingId).toBe(grand.id);
  return { sim, king: grand, people };
}

describe('C-KINGDOM-R4 1: who leads', () => {
  it('looks at everyone and chooses a chief every year of 120 days, not every third year', () => {
    const { sim, people } = world(12);
    for (const h of people) respect(sim, h, h.id === people[4]!.id ? 60 : 0);
    rolesDaily(sim.state, DAYS_PER_YEAR - 1);
    expect(chiefOf(sim)).toBeNull();
    rolesDaily(sim.state, DAYS_PER_YEAR);
    expect(chiefOf(sim)?.id).toBe(people[4]!.id);
  });

  it('looks to a dead chief\'s grown child first, and not while the chief lives', () => {
    const { sim, people } = world(12);
    const [chief, child] = people as [Human, Human];
    child.parents = [chief.id, null];
    // 10 is not enough on its own: a chief needs half as much influence again as the next person.
    for (const h of people) respect(sim, h, h.id === child.id ? 10 : 0);
    noteChiefChange(sim.state, 1, chief.id);
    recomputeRoles(sim.state);
    expect(chiefOf(sim)).toBeNull();
    die(sim, chief);
    recomputeRoles(sim.state);
    expect(chiefOf(sim)?.id).toBe(child.id);
    expect(sim.state.people.find((p) => p.id === 1)!.chiefSuccessionCount).toBe(1);
  });

  it('a ruler from another family does not undo the passings before them', () => {
    const { sim, people } = world(12);
    const [a, b, stranger, c] = people as [Human, Human, Human, Human];
    b.parents = [a.id, null];
    c.parents = [stranger.id, null];
    for (const h of [a, b, stranger, c]) noteChiefChange(sim.state, 1, h.id);
    expect(sim.state.people.find((p) => p.id === 1)!.chiefSuccessionCount).toBe(2);
  });
});

describe('C-KINGDOM-R4 3: one people, one crown', () => {
  it('passes to the eldest living child', () => {
    const { sim, king, people } = kingdom();
    const [older, younger] = [people[10]!, people[11]!];
    older.birthTick = sim.state.tick - 30 * TICKS_PER_YEAR;
    younger.birthTick = sim.state.tick - 20 * TICKS_PER_YEAR;
    king.children = [younger.id, older.id];
    die(sim, king);
    kingdomDaily(sim.state, 5);
    expect(kingdomOf(sim.state, 1)?.kingId).toBe(older.id);
    expect(older.roles).toContain('king');
  });

  it('passes to someone when a king dies without a child, and never becomes a second kingdom', () => {
    const { sim, king } = kingdom();
    die(sim, king);
    kingdomDaily(sim.state, 5);
    recomputeRoles(sim.state);
    checkKingdoms(sim.state);
    const all = (sim.state.kingdoms ?? []).filter((k) => k.peopleId === 1);
    expect(all).toHaveLength(1);
    const heir = sim.state.humans.find((h) => h.id === all[0]!.kingId)!;
    expect(heir.alive).toBe(true);
    expect(sim.state.humans.filter((h) => h.alive && h.roles.includes('king')).map((h) => h.id)).toEqual([heir.id]);
    expect(sim.state.people.find((p) => p.id === 1)!.kingId).toBe(heir.id);
  });

  it('ends when its people is gone', () => {
    const { sim } = kingdom();
    sim.state.people = sim.state.people.filter((p) => p.id !== 1);
    kingdomDaily(sim.state, 5);
    expect(sim.state.kingdoms).toEqual([]);
  });
});

describe('C-KINGDOM-R4 3: servants live too', () => {
  /** A kingdom that has put the ten people of another house to work. */
  function servants(): { sim: Sim; serving: Human[] } {
    const { sim, king, people } = kingdom();
    const serving = people.slice(-10);
    sim.state.people.push({ ...sim.state.people.find((p) => p.id === 1)!, id: 2, name: 'the Small Folk', kingId: null, chiefId: null } as (typeof sim.state.people)[number]);
    for (const h of serving) h.peopleId = 2;
    expect(makeServants(sim.state, king, 2)).toBe(true);
    for (const h of serving) expect(h.status).toBe('servant');
    return { sim, serving };
  }
  const has = (h: Human, item: string) => h.inventory.find((i) => i.item === item)?.qty ?? 0;
  const stored = (sim: Sim, item: string) => kingdomOf(sim.state, 1)!.store.find((s) => s.item === item)?.qty ?? 0;

  it('they keep a day\'s food and wood for a fire or a roof; everything beyond that goes to the kingdom\'s store', () => {
    const { sim, serving } = servants();
    const h = serving[0]!;
    h.inventory = [];
    addItem(sim.state, h, 'berries', 12);
    expect([has(h, 'berries'), stored(sim, 'berries')]).toEqual([8, 4]);
    addItem(sim.state, h, 'roots', 5);
    expect([has(h, 'roots'), stored(sim, 'roots')]).toEqual([0, 5]);
    addItem(sim.state, h, 'wood', 8);
    expect([has(h, 'wood'), stored(sim, 'wood')]).toEqual([6, 2]);
    addItem(sim.state, h, 'stone', 4);
    expect([has(h, 'stone'), stored(sim, 'stone')]).toEqual([0, 4]);
  });

  it('in twenty days of service none of them goes hungry, and the store fills', () => {
    const { sim, serving } = servants();
    // Hunger goes up and down with the meals, so it is measured every two hours of the last five days, not at one moment (round 6).
    const satiety: number[] = [];
    for (let i = 0; i < 20 * 12; i++) {
      sim.step(12);
      sim.drainMindRequests();
      if (i >= 15 * 12) satiety.push(...serving.filter((h) => h.alive).map((h) => h.needs.satiety));
    }
    // One in some hundred falls ill and dies in twenty days, servant or not; nobody dies of want.
    expect(serving.filter((h) => !h.alive && h.deathCause !== 'illness')).toEqual([]);
    const living = serving.filter((h) => h.alive);
    expect(living.length).toBeGreaterThanOrEqual(8);
    expect(satiety.reduce((n, s) => n + s, 0) / satiety.length).toBeGreaterThan(40);
    expect(kingdomOf(sim.state, 1)!.store.reduce((n, s) => n + s.qty, 0)).toBeGreaterThan(50);
  }, 60_000);
});

describe('C-KINGDOM-R4 2: time skips carry the houses that lead', () => {
  it('three 60-year eras make kingdoms in at least 4 of 8 worlds, each with a living king and a tomb for the founder', () => {
    let kingdoms = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = Sim.create({ worldId: 'w', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'M', name: 'x' } });
      const [x, y] = sim.state.map!.meadow;
      ([['Ash', 'F'], ['Birch', 'M'], ['Cedar', 'F'], ['Dune', 'M']] as const).forEach(([name, sex], i) => sim.createHuman({ name, sex, x: x + (i % 2), y, surprise: true }));
      for (let era = 0; era < 3; era++) {
        sim.runEra(60);
        sim.drainMindRequests();
        const records = sim.state.kingdoms ?? [];
        expect(new Set(records.map((k) => k.peopleId)).size).toBe(records.length);
        for (const k of records) {
          const king = sim.state.humans.find((h) => h.id === k.kingId)!;
          expect(king.alive).toBe(true);
          expect(king.roles).toContain('king');
          expect(sim.state.people.find((p) => p.id === k.peopleId)!.kingId).toBe(k.kingId);
          const founders = sim.state.structures.filter((s) => s.kind === 'tomb' && s.builtTick !== null).map((s) => sim.state.humans.find((h) => h.id === s.data.bodyId));
          expect(founders.some((f) => f && f.peopleId === k.peopleId && f.parents.every((p) => p === null))).toBe(true);
        }
      }
      if ((sim.state.kingdoms ?? []).length > 0) kingdoms += 1;
    }
    expect(kingdoms).toBeGreaterThanOrEqual(4);
  }, 120_000);
});
