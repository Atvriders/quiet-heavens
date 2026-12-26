import { it, expect } from 'vitest';
import { WONDER_IDS } from '@qh/contracts';
import { sources, Effects, villageOrigins } from './wonders.js';
it('every wonder is drawn from data or from an event', () => {
  expect(Object.keys(sources).sort()).toEqual([...WONDER_IDS].sort());
  expect(
    Object.entries(sources)
      .filter(([, s]) => s === 'event')
      .map(([id]) => id)
      .sort(),
  ).toEqual([
    'bless_child',
    'bless_harvest',
    'call_herd',
    'dream',
    'heal',
    'lightning',
    'open_eyes',
    'plenty',
    'quake',
    'turn_wolves',
  ]);
});
it('an effect ends by itself', () => {
  const effects = new Effects();
  effects.add({ kind: 'lightning', targetId: null, x: 8, y: 4 }, 20);
  effects.add({ kind: 'dark_noon', targetId: null }, 25);
  expect(effects.active(50, false)).toHaveLength(1);
  expect(effects.active(4300, false)).toHaveLength(0);
  expect(effects.active(50, false)).toHaveLength(0);
});
it('with reduced motion nothing moves', () => {
  const effects = new Effects();
  effects.add({ kind: 'quake', targetId: null, x: 1, y: 9 }, 300);
  expect(effects.active(301, true)).toEqual(effects.active(725, true));
  expect(effects.shake(350, true)).toEqual([0, 0]);
  expect(effects.shake(350, false)).not.toEqual([0, 0]);
  expect(effects.shake(851, false)).toEqual([0, 0]);
});

it('sends one wave out from nearby huts in either direction of the island', () => {
  const huts = [
    { x: 10, y: 10 },
    { x: 16, y: 4 },
    { x: 19, y: 19 },
    { x: 34, y: 10 },
  ];
  expect(villageOrigins(huts)).toEqual([huts[0], huts[3]]);
  expect(villageOrigins([])).toEqual([]);
});
