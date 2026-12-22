import { expect, it } from 'vitest';
import { opacity, cover, herdPlaces, vegetation, families, facing, reflections } from './readability.js';
it('only the selected person can fade scenery in front of them', () => {
  const p = { x: 2, y: 35 };
  expect(opacity(undefined, 0, 40, 10, 20)).toBe(1);
  expect(opacity(p, 0, 40, 10, 20)).toBeLessThan(1);
  expect(opacity(p, 0, 33, 10, 20)).toBe(1);
  expect(opacity(p, 14, 40, 10, 20)).toBe(1);
});
it('keeps cut or stripped plants distinct from half and full ones', () => {
  for (const kind of ['timber', 'berry_bush', 'fruit_tree', 'reeds', 'wild_grain', 'roots']) {
    const states = ([0, 1, 2] as const).map((fill) => vegetation(kind, fill));
    expect(new Set(states).size).toBe(3);
  }
  expect(vegetation('timber', 0)).toBe('stumps');
});
it('finds stable herd spots on free land only, even near a corner', () => {
  expect(herdPlaces(1.2, 1.4, 1, 4, new Set(), () => 'grass')).toEqual([5]);
  const places = () =>
    herdPlaces(0, 0, 8, 4, new Set([0, 2]), (i) => (i < 4 ? 'ocean' : i === 4 ? 'river' : 'grass'));
  const result = places();
  expect(result).toEqual(places());
  expect(new Set(result).size).toBe(8);
  expect(result.every((i) => i > 4 && i < 16)).toBe(true);
  expect(herdPlaces(0, 0, 4, 2, new Set([0, 1]), (i) => (i === 2 ? 'lake' : 'grass'))).toEqual([3]);
});
it('fits the night wash even for fractional thirds and reflects only open water', () => {
  const [w, h] = cover(1366, 650);
  expect(w * 3).toBeGreaterThanOrEqual(1366);
  expect(h * 3).toBeGreaterThanOrEqual(650);
  expect(reflections('forest')).toBe(false);
  expect(reflections('ocean')).toBe(true);
});
it('a child rides once, and returns to the ground if the carer leaves', () => {
  const list = [{ id: 1 }, { id: 2 }],
    care = (id: number) => (id === 1 ? 2 : null);
  const a = families(list, care);
  expect(a.riders.get(2)).toEqual([list[0]]);
  expect(a.ground).toEqual([list[1]]);
  expect(families(list.slice(0, 1), care).ground).toEqual([list[0]]);
  expect(facing(0, [-32, 1], 1)).toBe(-1);
});
