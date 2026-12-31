import { clamp, type XY } from './paint.js';
export const TILE_W = 64;
export const TILE_H = 32;

export function iso(x: number, y: number): XY {
  return [(x - y) * 32, (x + y) * 16];
}
export function foot(x: number, y: number): XY {
  return iso(x + 0.5, y + 0.5);
}

/** Uses CSS pixels throughout. Device pixel ratio affects only the final paint. */
export class Camera {
  x = 0;
  y = 0;
  scale = 1;
  width = 1;
  height = 1;
  size = 0;
  private dragTail = 0;
  get moving() {
    return !!this.target || this.dragTail > 0;
  }
  private target: { x: number; y: number; scale: number } | undefined;
  resize(width: number, height: number) {
    this.x += (width - this.width) / 2;
    this.y += (height - this.height) / 2;
    this.width = width;
    this.height = height;
  }
  get overview() {
    return Math.min(this.width / (this.size * 48), this.height / (this.size * 24));
  }
  fit() {
    this.scale = this.overview;
    this.centre(0, this.size * 16);
  }
  centre(sx: number, sy: number) {
    this.x = this.width / 2 - sx * this.scale;
    this.y = this.height / 2 - sy * this.scale;
    this.target = undefined;
  }
  project(x: number, y: number) {
    const [sx, sy] = foot(x, y);
    return { x: this.x + sx * this.scale, y: this.y + sy * this.scale };
  }
  tile(px: number, py: number): XY | null {
    const u = (px - this.x) / this.scale,
      v = (py - this.y) / this.scale;
    const x = Math.floor(u / 64 + v / 32),
      y = Math.floor(v / 32 - u / 64);
    return x >= 0 && y >= 0 && x < this.size && y < this.size ? [x, y] : null;
  }
  visible(x: number, y: number, r: number) {
    const px = x * this.scale + this.x,
      py = y * this.scale + this.y,
      edge = r * this.scale;
    return px >= -edge && py >= -edge && px < this.width + edge && py < this.height + edge;
  }
  pan(dx: number, dy: number) {
    this.target = undefined;
    if (dx || dy) this.dragTail = 140;
    this.x += dx;
    this.y += dy;
  }
  zoom(px: number, py: number, factor: number) {
    const scale = clamp((this.target?.scale ?? this.scale) * factor, Math.min(0.2, this.overview), 5);
    this.target = {
      scale,
      x: (px - this.x) / this.scale + (this.width / 2 - px) / scale,
      y: (py - this.y) / this.scale + (this.height / 2 - py) / scale,
    };
  }
  focus(x: number, y: number, scale: number) {
    this.target = { x, y, scale };
  }
  update(dt: number, reduced: boolean) {
    this.dragTail = Math.max(0, this.dragTail - dt);
    const t = this.target;
    if (!t) return;
    const a = reduced ? 1 : 1 - Math.exp(-dt / 95);
    const tx = this.width / 2 - t.x * t.scale,
      ty = this.height / 2 - t.y * t.scale;
    this.x += (tx - this.x) * a;
    this.y += (ty - this.y) * a;
    this.scale += (t.scale - this.scale) * a;
    if (Math.abs(tx - this.x) + Math.abs(ty - this.y) + Math.abs(this.scale - t.scale) * 1000 < 0.08) {
      this.scale = t.scale;
      this.centre(t.x, t.y);
    }
  }
}

/** Find the largest useful opening between the edges of the floating panels.
 * All coordinates here are CSS pixels, including on high-density touch screens. */
export function cameraSeat(
  w: number,
  h: number,
  covers: { left: number; top: number; width: number; height: number }[],
): XY {
  const xs = [0, w, ...covers.flatMap((r) => [r.left, r.left + r.width])].filter((x) => x >= 0 && x <= w);
  const ys = [0, h, ...covers.flatMap((r) => [r.top, r.top + r.height])].filter((y) => y >= 0 && y <= h);
  let best = 0,
    seat: XY = [w / 2, h / 2];
  for (const left of xs)
    for (const right of xs) {
      if (right <= left) continue;
      const column = covers.filter((r) => r.left < right && r.left + r.width > left);
      for (const top of ys)
        for (const bottom of ys) {
          if (bottom <= top || column.some((r) => r.top < bottom && r.top + r.height > top)) continue;
          const width = right - left,
            height = bottom - top;
          const score = width * height * Math.min(1, width / 120, height / 180);
          if (score > best) {
            best = score;
            seat = [(left + right) / 2, (top + bottom) / 2];
          }
        }
    }
  return seat;
}

// CSS coordinates never change. On a slow device, spend fewer pixels on
// intermediate views and put back the native resolution once the view settles.
export function motionResolution(native: number, moving: boolean, slowFrames: number) {
  if (!moving || slowFrames < 2) return native;
  return Math.min(native, native > 1 ? 1 : 0.75);
}

// A map picture of a sharp screen can take a quarter of a second without
// graphics acceleration, and every letter waits for it. Until the writer rests,
// draw such a map at ordinary sharpness.
export function writingResolution(native: number, writing: boolean, cost: number) {
  return writing && native > 1 && cost > 70 ? 1 : native;
}

// A quick succession of key events needs more time between map paints.
export function writingRate(now: number, last?: number) {
  return last !== undefined && now - last < 120 ? 12 : 16;
}
