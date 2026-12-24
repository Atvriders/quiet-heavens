/** Original vector drawing tools. Coordinates are in projected world pixels. */
export type Brush = CanvasRenderingContext2D;
export type Ink = string | CanvasGradient;
export type XY = [number, number];

export function clamp(x: number, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, x));
}

/** Decoration never consumes a simulation random stream. */
export function sampler(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export function hex(n: number) {
  return '#' + n.toString(16).padStart(6, '0');
}
export function mix(a: string, b: string, f: number) {
  const v = parseInt(a.slice(1), 16),
    w = parseInt(b.slice(1), 16);
  const channel = (i: number) => Math.round(((v >> i) & 255) * (1 - f) + ((w >> i) & 255) * f);
  return hex(channel(16) * 65536 + channel(8) * 256 + channel(0));
}
export function grad(c: Brush, x: number, y: number, u: number, v: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, u, v);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
export function glow(c: Brush, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
export function oval(c: Brush, color: Ink, x: number, y: number, w: number, h = w, angle = 0) {
  c.beginPath();
  c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function trace(c: Brush, pts: number[]) {
  c.beginPath();
  c.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
}
export function poly(c: Brush, color: Ink, ...pts: number[]) {
  trace(c, pts);
  c.fillStyle = color;
  c.fill();
}
export function line(c: Brush, color: Ink, width: number, ...pts: number[]) {
  trace(c, pts);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
export function shape(c: Brush, color: Ink, path: string) {
  c.fillStyle = color;
  c.fill(new Path2D(path));
}
export function surface(w: number, h: number, options?: CanvasRenderingContext2DSettings) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const ctx = canvas.getContext('2d', options)!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return ctx;
}

/** Stamps are tightly cropped and owned by one stage. Bounded LRU for large worlds. */
export class Stamps {
  private entries = new Map<string, HTMLCanvasElement>();
  private pixels = 0;

  stamp(c: Brush, key: string, w: number, h: number, scale: number, paint: (brush: Brush) => void) {
    let stamp = this.entries.get(key);
    if (stamp) this.entries.delete(key);
    else {
      const brush = surface(w * scale, h * scale);
      brush.scale(scale, scale);
      brush.translate(w / 2, h * 0.85);
      paint(brush);
      stamp = brush.canvas;
      this.pixels += stamp.width * stamp.height;
      while (this.pixels > 16000000 && this.entries.size) {
        const [id, old] = this.entries.entries().next().value!;
        this.pixels -= old.width * old.height;
        this.entries.delete(id);
        old.width = 0;
      }
    }
    this.entries.set(key, stamp);
    c.drawImage(stamp, -w / 2, -h * 0.85, w, h);
  }
}
