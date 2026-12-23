import { it, expect } from 'vitest';
import { inDepth, PixelCache, landscapeRuns } from './depth.js';
it('keeps cached scenery in front of or behind a moving person', () => {
  const tree = { key: 'tree', y: 28 },
    hut = { key: 'hut', y: 45 };
  const names = (y: number) =>
    inDepth<{ y: number; key?: string }>([hut, { y }, tree]).map((g) => g.key ?? 'person');
  expect(names(18)).toEqual(['person', 'tree', 'hut']);
  expect(names(31)).toEqual(['tree', 'person', 'hut']);
  expect(names(47)).toEqual(['tree', 'hut', 'person']);
});
it('stays within a fixed pixel budget across long pans and changing zoom levels', () => {
  const cache = new PixelCache(60_000);
  for (let x = 0; x < 800; x++) {
    const zoom = (x % 5) + 1;
    cache.put(String(x), { width: 80 * zoom, height: 40 * zoom } as HTMLCanvasElement);
    expect(cache.pixels).toBeLessThanOrEqual(60_000);
  }
  expect(cache.get('0')).toBeUndefined();
});
it('overview runs stop before every moving figure and keep sorted depth', () => {
  const trees = Array.from({ length: 120 }, (_, i) => ({ key: String(i), y: i }));
  const layers = inDepth([...trees, { y: 40.5 }, { y: 61.5 }]);
  const runs = landscapeRuns(layers);
  expect(runs.map((r) => r.length)).toEqual([41, 1, 21, 1, 58]);
  expect(runs.flat()).toEqual(layers);
});
