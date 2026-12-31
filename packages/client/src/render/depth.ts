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

// Cached plants and buildings are drawn on generously padded square canvases.
// Find the exact occupied rectangle once, including faint antialiased edges.
export function visibleBounds(data: Uint8ClampedArray, width: number, height: number) {
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0, alpha = 3; y < height; y++) {
    for (let x = 0; x < width; x++, alpha += 4) {
      if (!data[alpha]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export class DepthCache {
  private offsets = new WeakMap<HTMLCanvasElement, { x: number; y: number }>();

  private trim(b: Brush) {
    const { width, height } = b.canvas;
    const box = visibleBounds(b.getImageData(0, 0, width, height).data, width, height);
    if (!box || (box.width === width && box.height === height)) return b.canvas;
    const cropped = surface(box.width, box.height);
    cropped.drawImage(b.canvas, -box.x, -box.y);
    this.offsets.set(cropped.canvas, box);
    return cropped.canvas;
  }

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
  paint(c: Brush, layers: Layer[], res: number, moving = false) {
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
    // Readbacks force queued canvas work to finish. Reuse any sprites we
    // already have, but warm a new scale over several frames after stopping.
    const until = moving ? 0 : performance.now() + 4;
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
        if (moving || performance.now() >= until) {
          layer.draw(c);
          continue;
        }
        const b = surface(2 * r * res, 2 * r * res, { willReadFrequently: true });
        b.scale(res, res);
        b.translate(-x, -y);
        layer.draw(b);
        image = this.trim(b);
        this.cache.put(key, image);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      const offset = this.offsets.get(image);
      c.drawImage(
        image,
        Math.round(x * res + e) + (offset?.x ?? 0),
        Math.round(y * res + f) + (offset?.y ?? 0),
      );
      c.setTransform(res, 0, 0, res, e, f);
    }
  }
}
