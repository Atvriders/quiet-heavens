import { it, expect, vi } from 'vitest';
import { DepthCache, visibleBounds, inDepth, PixelCache, landscapeRuns } from './depth.js';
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

it('trims only transparent pixels and preserves the original anchor of a cached sprite', () => {
  const pixels = new Uint8ClampedArray(9 * 7 * 4);
  const dot = (x: number, y: number) => {
    pixels[(y * 9 + x) * 4 + 3] = 1; // even the faintest visible edge counts
  };
  expect(visibleBounds(pixels, 9, 7)).toBeNull();
  dot(7, 3);
  expect(visibleBounds(pixels, 9, 7)).toEqual({ x: 7, y: 3, width: 1, height: 1 });
  dot(2, 6);
  const box = visibleBounds(pixels, 9, 7)!;
  expect(box).toEqual({ x: 2, y: 3, width: 6, height: 4 });
  for (const [x, y] of [
    [7, 3],
    [2, 6],
  ] as const) {
    const index = (y - box.y) * box.width + x - box.x;
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(box.width * box.height);
  }
  dot(0, 0);
  dot(8, 6);
  expect(visibleBounds(pixels, 9, 7)).toEqual({ x: 0, y: 0, width: 9, height: 7 });
});

it('blits trimmed scenery at its original pixel position on first use and on cache hits', () => {
  const data = new Uint8ClampedArray(10 * 10 * 4);
  data[(2 * 10 + 3) * 4 + 3] = 255;
  const raster = vi.fn(() => ({ data }));
  const crop = vi.fn();
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: (): unknown => ({
          canvas,
          getImageData: raster,
          drawImage: crop,
          scale() {},
          translate() {},
        }),
      };
      return canvas;
    },
  });
  try {
    const depth = new DepthCache();
    const drawImage = vi.fn();
    const c = {
      getTransform: () => ({ e: 1, f: 2 }),
      setTransform() {},
      drawImage,
    } as unknown as CanvasRenderingContext2D;
    const layer = { x: 15, y: 28, radius: 5, key: 'oak', draw: vi.fn() };
    depth.paint(c, [], 1);
    depth.paint(c, [layer], 1);
    depth.paint(c, [layer], 1);
    expect(raster).toHaveBeenCalledTimes(1);
    expect(crop).toHaveBeenCalledWith(expect.anything(), -3, -2);
    expect(drawImage.mock.calls.map(([image, x, y]) => [image.width, image.height, x, y])).toEqual([
      [1, 1, 14, 24],
      [1, 1, 14, 24],
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('does not read pixels back for temporary zoom levels', () => {
  const cache = new DepthCache();
  const draw = vi.fn();
  const c = { getTransform: () => ({ e: 0, f: 0 }) } as unknown as CanvasRenderingContext2D;
  const layers = [{ key: 'tree', y: 20, x: 10, draw }];
  cache.paint(c, layers, 1.5, true);
  cache.paint(c, layers, 1.5, true);
  expect(draw).toHaveBeenCalledTimes(2);
});

it('makes bounded progress through a crowded view even when painting is slow', () => {
  const cache = new DepthCache();
  const pixels = vi.fn(() => ({ data: new Uint8ClampedArray(16) }));
  const createElement = () => {
    const canvas = {
      width: 2,
      height: 2,
      getContext: () => ({ canvas, scale() {}, translate() {}, getImageData: pixels }),
    };
    return canvas;
  };
  const ctx = {
    getTransform: () => ({ e: 0, f: 0 }),
    setTransform() {},
    drawImage() {},
  } as unknown as CanvasRenderingContext2D;
  const layers = Array.from({ length: 50 }, (_, i) => ({ x: 0, y: i, radius: 1, key: String(i), draw() {} }));
  let at = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (at += 7));
  vi.stubGlobal('document', { createElement });
  try {
    cache.paint(ctx, layers, 1, true);
    cache.paint(ctx, layers, 1);
    expect(pixels.mock.calls.length).toBeGreaterThan(0);
    expect(pixels.mock.calls.length).toBeLessThan(layers.length);
    for (let i = 0; i < 4; i++) cache.paint(ctx, layers, 1);
    expect(pixels).toHaveBeenCalledTimes(layers.length);
  } finally {
    clock.mockRestore();
    vi.unstubAllGlobals();
  }
});
