import { surface, type Brush } from './paint.js';

interface Depth {
  y: number;
  key?: string;
}
export interface Layer extends Depth {
  x?: number;
  radius?: number;
  draw: (c: Brush) => void;
}

/** Static pictures and live poses share a stable painter's order. */
export function inDepth<T extends Depth>(layers: T[]) {
  return layers.sort((a, b) => a.y - b.y);
}
export class PixelCache {
  private images = new Map<string, HTMLCanvasElement>();
  pixels = 0;
  constructor(private limit: number) {}
  get(key: string) {
    const hit = this.images.get(key);
    if (hit) {
      this.images.delete(key);
      this.images.set(key, hit);
    }
    return hit;
  }
  put(key: string, image: HTMLCanvasElement) {
    const n = image.width * image.height;
    if (n > this.limit) return;
    const old = this.images.get(key);
    if (old) {
      this.pixels -= old.width * old.height;
      this.images.delete(key);
    }
    while (this.pixels + n > this.limit) {
      const [k, v] = this.images.entries().next().value!;
      this.pixels -= v.width * v.height;
      this.images.delete(k);
      v.width = 0;
    }
    this.images.set(key, image);
    this.pixels += n;
  }
}
/** At the widest zoom, most of each depth interval is static forest.
 * Never group across an actor, a flame or an animated branch. */
export function landscapeRuns<T extends Depth>(sorted: T[]) {
  const runs: T[][] = [];
  let current: T[] = [];
  for (const layer of sorted) {
    if (!layer.key) {
      runs.push([layer]);
      current = [];
      continue;
    }
    if (!current.length || layer.y - current[0]!.y > 320) {
      current = [];
      runs.push(current);
    }
    current.push(layer);
  }
  return runs;
}

export class DepthCache {
  private band(c: Brush, run: Layer[], res: number, e: number, f: number) {
    let x = Infinity,
      y = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const layer of run) {
      const r = layer.radius ?? 56;
      x = Math.min(x, layer.x! - r);
      right = Math.max(right, layer.x! + r);
      y = Math.min(y, layer.y - r * 1.6);
      bottom = Math.max(bottom, layer.y + r * 0.4);
    }
    const key = 'band|' + res + '|' + run.map((l) => l.key).join(';');
    let image = this.cache.get(key);
    if (!image) {
      const b = surface((right - x) * res, (bottom - y) * res);
      b.scale(res, res);
      b.translate(-x, -y);
      for (const layer of run) layer.draw(b);
      image = b.canvas;
      this.cache.put(key, image);
    }
    c.resetTransform();
    c.drawImage(image, Math.round(x * res + e), Math.round(y * res + f));
    c.setTransform(res, 0, 0, res, e, f);
  }

  private cache = new PixelCache(12_000_000);
  private scale = 0;
  paint(c: Brush, layers: Layer[], res: number) {
    const stable = res === this.scale;
    this.scale = res;
    const { e, f } = c.getTransform();
    const sorted = inDepth(layers);
    if (stable && res < 0.38) {
      for (const run of landscapeRuns(sorted)) {
        if (run.length >= 14) this.band(c, run, res, e, f);
        else for (const layer of run) layer.draw(c);
      }
      return;
    }
    for (const layer of sorted) {
      if (!stable || res > 1.85 || !layer.key || layer.x === undefined) {
        layer.draw(c);
        continue;
      }
      // Rasterise once at device resolution. Positions never depend on who
      // happens to be walking past. Only the final blit snaps to a pixel.
      const r = layer.radius ?? 56;
      const key = res + '|' + layer.key;
      let image = this.cache.get(key);
      const x = layer.x - r,
        y = layer.y - r * 1.6;
      if (!image) {
        const b = surface(2 * r * res, 2 * r * res);
        b.scale(res, res);
        b.translate(-x, -y);
        layer.draw(b);
        image = b.canvas;
        this.cache.put(key, image);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(image, Math.round(x * res + e), Math.round(y * res + f));
      c.setTransform(res, 0, 0, res, e, f);
    }
  }
}
