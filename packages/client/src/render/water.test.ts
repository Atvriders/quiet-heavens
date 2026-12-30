import { it, expect, vi } from 'vitest';
import { FLOOD_WATER_BIOMES } from '@qh/contracts';
import { covered, band, WaterFrame, puddleAt } from './water.js';

it('covered tiles are those that the rule says, without water biomes and without the way', () => {
  const tile = { biome: 'grass', x: 2, y: 3, byte: 65 } as const;
  const way = new Set([32]);
  expect(covered(tile, 10, 65, way)).toBe(false);
  expect(covered(tile, 10, 64, new Set())).toBe(false);
  expect(covered(tile, 10, 65, new Set())).toBe(true);
  for (const biome of FLOOD_WATER_BIOMES) expect(covered({ ...tile, biome }, 10, 255, new Set())).toBe(false);
});
it('the bands of depth at 0, 2, 3, 15, 16, 40, 41', () => {
  expect([-1, 0, 2, 3, 15, 16, 40, 41].map(band)).toEqual([
    'dry',
    'wet',
    'wet',
    'half',
    'half',
    'roof',
    'roof',
    'under',
  ]);
});
it('the picture is painted once for ten frames without a change', () => {
  const frame = new WaterFrame<number>(),
    paint = vi.fn(() => 1);
  for (let i = 0; i < 10; i++) frame.update('shore', 'hill', i * 40, false, paint);
  expect(paint).toHaveBeenCalledTimes(1);
  frame.update('shore', 'hill', 405, false, paint);
  frame.update('inland', 'hill', 410, false, paint);
  frame.update('summit', 'hill', 420, false, paint);
  expect(paint).toHaveBeenCalledTimes(2);
  expect(frame.blend(450)).toBeGreaterThan(0);
  expect(frame.blend(850)).toBe(1);
  frame.update('summit', 'hill', 851, true, paint);
  expect(frame.blend(851)).toBe(1);
  frame.update('summit', 'village', 852, false, paint);
  expect(paint).toHaveBeenCalledTimes(4);
});

it('puddles are scattered across the silt and stay put when the camera moves', () => {
  const seeds = Array.from({ length: 512 }, (_, i) => (Math.imul(i + 1, 0x9e3779b1) ^ 3) >>> 0);
  const pools = seeds.flatMap((seed) => puddleAt(seed) ?? []);
  expect(pools).toEqual(seeds.flatMap((seed) => puddleAt(seed) ?? []));
  expect(pools.length).toBeGreaterThan(35);
  expect(pools.length).toBeLessThan(100);
  expect(new Set(pools.map((p) => Math.round(p.x))).size).toBeGreaterThan(12);
  expect(new Set(pools.map((p) => Math.round(p.y))).size).toBeGreaterThan(6);
  expect(new Set(pools.map((p) => Math.round(p.width))).size).toBeGreaterThan(5);
});
