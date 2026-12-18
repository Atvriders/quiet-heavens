import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { addItem } from '../humans/items.js';
import { startAction, tickAction } from '../humans/actions.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { getRegard, respectOf } from '../social/relationships.js';
import { influenceOf, kinCount } from './influence.js';
import { recomputeRoles } from './roles.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p54roles', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function landNearMeadow(sim: Sim, k: number): [number, number] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        const name = biomeNameOf(map.biome[y * map.size + x]!);
        if (['ocean', 'shallows', 'lake', 'river'].includes(name)) continue;
        if (seen === k) return [x, y];
        seen += 1;
      }
    }
  }
  throw new Error('no land near the meadow');
}

function spawn(sim: Sim, name: string, dx: number, ageYears = 30): Human {
  const [x, y] = landNearMeadow(sim, dx);
  const id = sim.createHuman({
    name,
    sex: 'F',
    x,
    y,
    surprise: true,
    ageYears: Math.max(16, Math.min(40, ageYears)),
  }).humanId;
  const h = sim.state.humans.find((x) => x.id === id)!;
  h.birthTick = sim.state.tick - ageYears * TICKS_PER_YEAR; // exact age for fixture math
  return h;
}

const idle = () => false;

describe('P5.4 roles', () => {
  it('3 CARVE acts in a year make a carver (through the CARVE action)', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 0);
    h.knowledge.push('CARVING');
    addItem(sim.state, h, 'stone_knife', 1);
    addItem(sim.state, h, 'stone', 12);
    for (let i = 0; i < 3; i++) {
      expect(startAction(sim.state, h, 'CARVE', null)).toBe(true);
      for (let t = 0; t < 24; t++) {
        sim.state.tick += 1;
        tickAction(sim.state, h, idle);
      }
      if (i < 2) expect(h.roles).not.toContain('carver');
    }
    expect(h.roles).toContain('carver');
    // a year later the old acts no longer count
    sim.state.tick += TICKS_PER_YEAR;
    recomputeRoles(sim.state);
    expect(h.roles).not.toContain('carver');
  });

  it('chief needs >= 8 adults and influence >= 1.5 x the next highest', () => {
    const sim = makeSim();
    const adults: Human[] = [];
    for (let i = 0; i < 8; i++) adults.push(spawn(sim, String.fromCharCode(65 + i), i * 2, 30));
    // A: respect 70 -> influence 0.42; B: respect 40 -> influence 0.30 (ratio 1.4: no chief)
    getRegard(sim.state, adults[1]!.id, adults[0]!.id).respect = 70;
    getRegard(sim.state, adults[0]!.id, adults[1]!.id).respect = 40;
    expect(respectOf(sim.state, adults[0]!.id)).toBe(70);
    recomputeRoles(sim.state);
    expect(adults[0]!.roles).not.toContain('chief');
    // now A's respect reaches 100: influence 0.54 vs 0.30 (1.8x): chief
    getRegard(sim.state, adults[1]!.id, adults[0]!.id).respect = 100;
    recomputeRoles(sim.state);
    expect(adults[0]!.roles).toContain('chief');
    expect(adults[1]!.roles).not.toContain('chief');
    // with only 7 adults there is no chief even with the same margin
    const small = makeSim(3);
    const few: Human[] = [];
    for (let i = 0; i < 7; i++) few.push(spawn(small, String.fromCharCode(65 + i), i * 2, 30));
    getRegard(small.state, few[1]!.id, few[0]!.id).respect = 100;
    getRegard(small.state, few[0]!.id, few[1]!.id).respect = 40;
    recomputeRoles(small.state);
    expect(few.every((p) => !p.roles.includes('chief'))).toBe(true);
  });

  it('influence equals the C-ROLES formula for a fixed fixture, to 1e-9', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 0, 30);
    const partner = spawn(sim, 'Cedar', 2, 30);
    const parent = spawn(sim, 'Birch', 4, 60);
    const sibling = spawn(sim, 'Rowan', 6, 28);
    const c1 = spawn(sim, 'Elm', 8, 2);
    const c2 = spawn(sim, 'Fir', 10, 1);
    h.partnerId = partner.id;
    h.parents = [parent.id, null];
    h.children = [c1.id, c2.id];
    c1.parents = [h.id, partner.id];
    c2.parents = [h.id, partner.id];
    sibling.parents = [parent.id, null];
    h.roles = ['carver'];
    getRegard(sim.state, partner.id, h.id).respect = 40;
    expect(kinCount(sim.state, h)).toBe(5);
    expect(respectOf(sim.state, h.id)).toBe(40);
    // 0.4·(40/100) + 0.2·min(1, 5/10) + 0.2·0.4 + 0.2·min(1, 30/60)
    const expected = 0.4 * 0.4 + 0.2 * 0.5 + 0.2 * 0.4 + 0.2 * 0.5;
    expect(expected).toBeCloseTo(0.44, 12);
    expect(influenceOf(sim.state, h)).toBeCloseTo(0.44, 9);
    expect(Math.abs(influenceOf(sim.state, h) - expected)).toBeLessThan(1e-9);
  });

  it('displays at most two roles in C-HUMAN priority order: [messenger, chief]', () => {
    const sim = makeSim();
    const adults: Human[] = [];
    for (let i = 0; i < 8; i++) adults.push(spawn(sim, String.fromCharCode(65 + i), i * 2, 30));
    const a = adults[0]!;
    sim.state.messengerId = a.id;
    a.roleActs = { CARVE: [1, 2, 3] };
    getRegard(sim.state, adults[1]!.id, a.id).respect = 100;
    getRegard(sim.state, a.id, adults[1]!.id).respect = 0;
    recomputeRoles(sim.state);
    expect(a.roles).toEqual(['messenger', 'chief', 'carver']);
    expect(sim.views.human(a.id).roles).toEqual(['messenger', 'chief']);
    // without a chief, roles still come out in ROLES priority order (messenger before carver)
    const lone = makeSim(5);
    const m = spawn(lone, 'Ash', 0, 30);
    lone.state.messengerId = m.id;
    m.roleActs = { CARVE: [1, 2, 3] };
    recomputeRoles(lone.state);
    expect(m.roles).toEqual(['messenger', 'carver']);
  });
});
