import { BIOMES, FORD_FLOOD_LEVEL, type Biome, type StaticMap, type WeatherNow } from '@qh/contracts';
import { foot, iso, type Camera } from './camera.js';
import { grad, line, oval, poly, sampler, shape, surface, type Brush, type XY } from './paint.js';

export interface Tile {
  x: number;
  y: number;
  sx: number;
  sy: number;
  biome: Biome;
  byte: number;
  elevation: number;
  seed: number;
}

export function decodeTiles(map: StaticMap): Tile[] {
  const biome = atob(map.biomes),
    elevation = atob(map.elevation);
  return Array.from({ length: map.size * map.size }, (_, i) => {
    const x = i % map.size,
      y = Math.floor(i / map.size);
    const [sx, sy] = foot(x, y);
    return {
      x,
      y,
      sx,
      sy,
      biome: BIOMES[biome.charCodeAt(i)]!,
      byte: elevation.charCodeAt(i),
      elevation: elevation.charCodeAt(i) / 255,
      seed: (Math.imul(i + 1, 0x9e3779b1) ^ map.seed) >>> 0,
    };
  });
}

/** Trace the exposed edges of a biome. Join diagonal water at four-way
 * intersections, then round the outline without shifting cell centres. */
export function contours(
  tiles: Tile[],
  size: number,
  inside: (b: Biome, i: number) => boolean,
  join = false,
) {
  const stride = size + 1;
  const ends = new Map<number, number[]>();
  function edge(a: number, b: number) {
    const list = ends.get(a);
    if (list) list.push(b);
    else ends.set(a, [b]);
  }
  const has = (i: number) => tiles[i] !== undefined && inside(tiles[i]!.biome, i);
  for (const [i, t] of tiles.entries()) {
    if (!inside(t.biome, i)) continue;
    const p = t.x + t.y * stride;
    if (!has(i - size)) edge(p, p + 1);
    if (t.x === size - 1 || !has(i + 1)) edge(p + 1, p + 1 + stride);
    if (!has(i + size)) edge(p + 1 + stride, p + stride);
    if (!t.x || !has(i - 1)) edge(p + stride, p);
  }
  const path = new Path2D();
  while (ends.size) {
    const start = ends.keys().next().value!;
    let p = start,
      prev = start;
    const points: XY[] = [];
    do {
      const list = ends.get(p)!;
      const turn = p - prev;
      const right = Math.abs(turn) === stride ? -turn / stride : turn * stride;
      const idx = list.length === 2 && (list[0] === p + right) === join ? 1 : 0;
      const q = list.splice(idx, 1)[0]!;
      if (!list.length) ends.delete(p);
      // An organic, continuous curve through the edge midpoints.
      const [x, y] = iso(
        ((p % stride) + (q % stride)) / 2,
        (Math.floor(p / stride) + Math.floor(q / stride)) / 2,
      );
      points.push([
        x + 5.2 * Math.sin(y * 0.063 + x * 0.007) + 2.2 * Math.sin(y * 0.135),
        y + 3.0 * Math.cos(x * 0.061 + y * 0.01) + 1.3 * Math.sin(x * 0.12),
      ]);
      prev = p;
      p = q;
    } while (p !== start);
    const first = points[0]!,
      last = points.at(-1)!;
    path.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2);
    points.forEach(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length]!;
      path.quadraticCurveTo(x, y, (x + u) / 2, (y + v) / 2);
    });
    path.closePath();
  }
  return path;
}

function grass(c: Brush, r: () => number, flowers: boolean) {
  const col = r() < 0.6 ? '#53844b' : '#88a948';
  oval(c, '#315f4829', 0, 0.4, 3.6, 0.87);
  for (let i = -1; i <= 1; i++) {
    const h = 1.3 + r() * 2.5;
    poly(c, col, i - 0.8, 0, i * 2.8, -h, i + 0.6, 0);
  }
  if (flowers) {
    oval(c, '#fff9d9', 1, -3, 1.2, 0.92);
    oval(c, '#ffbb41', 1.4, -3.1, 0.55);
    oval(c, '#fff6c6', -2, -2, 0.8, 0.66);
  }
}

function marks(c: Brush, t: Tile, small: boolean) {
  const r = sampler(t.seed);
  const kind = t.biome;
  const water = kind === 'ocean' || kind === 'shallows';
  if (kind === 'river' || kind === 'ford' || kind === 'lake') return;
  if (water) {
    if (r() < 0.24) {
      const u = r() * 36 - 18;
      oval(c, '#99fff83a', u, 0, r() * 9 + 2, 0.6);
      oval(c, '#99fff829', u + 4, 2, 4, 0.4);
    }
    return;
  }
  if (kind === 'desert' || kind === 'beach') {
    if (kind === 'desert' && r() < 0.17) {
      c.scale(0.65 + r(), 0.5 + r() * 0.65);
      shape(c, '#ffdf96', 'M-28 3Q-14 0 1 -10Q8 0 25 3Z');
      shape(c, '#d8945b', 'M1 -10Q-3 -1 -19 3 Q7 1 25 3Q9 0 1 -10');
    } else oval(c, '#bb75493c', 0, 0, 1 + r() * 3, 0.8);
    return;
  }
  const dark = kind === 'forest' || kind === 'dense_forest';
  // Small flecks of ground colour with no repeated diamond texture.
  for (let i = 0; i < (small ? 1 : 4); i++) {
    const x = r() * 37 - 18,
      y = r() * 14 - 7;
    oval(c, r() < 0.58 ? '#fff59f24' : '#2c72441a', x, y, 2 + r() * 10, 0.65 + r() * 2.3);
  }
  if (small) return;
  for (let i = 0; i < 3; i++) {
    c.translate(r() * 16 - 8, r() * 7 - 3.5);
    if (r() < (dark ? 0.47 : 0.26)) grass(c, r, !dark && r() < 0.32);
    else if (r() < 0.16) {
      oval(c, '#394e4945', 1, 1, 3, 1);
      poly(c, '#a29372', -2, 0, -1.2, -2, 1.1, -2.2, 2.2, 0);
      poly(c, '#ebe0b6', -2, 0, -1.2, -2, 1, -2.2, 0, -0.6);
    }
  }
}

export function riverBand(level: number) {
  return level < 0.25 ? 'dry' : level > FORD_FLOOD_LEVEL ? 'flood' : 'flow';
}

export interface GroundStyle {
  key: string;
  band: ReturnType<typeof riverBand>;
  season: string;
  drought: boolean;
  snow: boolean;
}
export function groundSize(size: number) {
  const h = size * 32,
    span = 2 * h + 160;
  const scale = Math.min(1, 2560 / span);
  return { width: Math.ceil(span * scale), height: Math.ceil((h + 160) * scale), scale, x: -h - 80, y: -80 };
}

export class Landscape {
  readonly tiles: Tile[];
  readonly water: Tile[];
  private coast: Path2D;
  private shore: Path2D;
  private woods: Path2D;
  private hills: Path2D;
  private sand: Path2D;
  private scrub: Path2D;
  readonly stream: Path2D;
  private overview?: { key: string; image: HTMLCanvasElement | ImageBitmap; scale: number };
  private cache?: { ctx: Brush; scale: number; x: number; y: number; key: string };

  constructor(readonly map: StaticMap) {
    const tiles = (this.tiles = decodeTiles(map));
    const outline = (names: Biome[], join = false) =>
      contours(tiles, map.size, (b) => names.includes(b), join);
    this.coast = contours(tiles, map.size, (b) => b !== 'ocean' && b !== 'shallows');
    this.shore = outline(['beach']);
    this.hills = outline(['hills', 'mountain', 'peak']);
    this.sand = outline(['desert']);
    this.scrub = outline(['scrub']);
    this.woods = outline(['forest', 'dense_forest']);
    this.stream = outline(['river', 'ford', 'lake'], true);
    this.water = tiles.filter((t) => ['river', 'ford', 'lake', 'ocean', 'shallows'].includes(t.biome));
  }

  /** the sharpness of the screen itself */
  density = 1;
  private worker?: Worker;
  private requested?: string;
  prepareWith(worker: Worker) {
    this.worker = worker;
    worker.onmessage = ({ data }: { data: { key: string; image: ImageBitmap } }) => {
      if (data.key !== this.requested || this.overview?.key === data.key) {
        data.image.close();
        return;
      }
      this.dropOverview();
      this.overview = { ...data, scale: groundSize(this.map.size).scale };
    };
    worker.onerror = () => {
      worker.terminate();
      this.worker = undefined;
    };
    worker.postMessage(this.map);
  }
  private dropOverview() {
    if (this.overview && 'close' in this.overview.image) this.overview.image.close();
    this.overview = undefined;
  }
  dispose() {
    this.worker?.terminate();
    this.worker = undefined;
    this.requested = undefined;
    this.dropOverview();
  }
  drawOverview(c: Brush, style: GroundStyle) {
    const { x, y, scale } = groundSize(this.map.size);
    c.scale(scale, scale);
    c.translate(-x, -y);
    this.paint(c, style.band, style.season, style.drought, style.snow, x, y, scale);
  }

  /** Viewport cache instead of an island-sized high-DPI bitmap. A pan or a
   * small zoom reuses the margin. The final detail is sharp at close range. */
  draw(c: Brush, cam: Camera, weather: WeatherNow | null, season: string, dpr: number) {
    const band = riverBand(weather?.day.riverLevel ?? 0.5);
    const drought = weather?.day.regime === 'drought';
    const snow = weather?.day.sky === 'snow';
    const key = [band, season, drought, snow].join();
    if (this.worker && key !== this.requested) {
      this.requested = key;
      this.worker.postMessage({ key, band, season, drought, snow } satisfies GroundStyle);
    }
    const left = -cam.x / cam.scale,
      top = -cam.y / cam.scale;
    // A softer picture while somebody writes keeps the ground it already has.
    const ratio = Math.min(cam.moving ? dpr : Math.max(dpr, this.density), 1.5),
      res = cam.scale * ratio;
    let buffer = this.cache;
    if (
      !buffer ||
      buffer.key !== key ||
      res > buffer.scale * 1.18 ||
      res < buffer.scale * 0.76 ||
      left < buffer.x ||
      top < buffer.y ||
      (left - buffer.x + cam.width / cam.scale) * buffer.scale > buffer.ctx.canvas.width ||
      (top - buffer.y + cam.height / cam.scale) * buffer.scale > buffer.ctx.canvas.height
    ) {
      // During a drag or an easing zoom, reuse one bounded, world-aligned
      // terrain image. Keep the sharp close-up in case we pan straight back.
      // Only bare terrain belongs here. The river, season and snow can change it.
      if (cam.moving) {
        const h = this.map.size * 32;
        if (this.overview?.key !== key) {
          const { width, height, scale } = groundSize(this.map.size);
          const b = surface(width, height);
          this.drawOverview(b, { key, band, season, drought, snow });
          this.dropOverview();
          this.overview = { key, scale, image: b.canvas };
        }
        const { image, scale } = this.overview;
        if (
          left < -h - 80 ||
          top < -80 ||
          left + cam.width / cam.scale > h + 80 ||
          top + cam.height / cam.scale > h + 80
        ) {
          c.fillStyle = this.sea(c);
          c.fillRect(left - 1, top - 1, cam.width / cam.scale + 2, cam.height / cam.scale + 2);
        }
        c.drawImage(image, -h - 80, -80, image.width / scale, image.height / scale);
        return;
      }
      const margin = 140;
      const ctx = surface((cam.width + margin * 2) * ratio, (cam.height + margin * 2) * ratio);
      buffer = this.cache = {
        ctx,
        scale: res,
        x: left - margin / cam.scale,
        y: top - margin / cam.scale,
        key,
      };
      ctx.scale(res, res);
      ctx.translate(-buffer.x, -buffer.y);
      this.paint(ctx, band, season, drought, snow, buffer.x, buffer.y, res);
    }
    const { ctx, x, y, scale } = buffer;
    if (scale === cam.scale * dpr) {
      c.save();
      c.resetTransform();
      c.drawImage(
        ctx.canvas,
        Math.round((x * cam.scale + cam.x) * dpr),
        Math.round((y * cam.scale + cam.y) * dpr),
      );
      c.restore();
      return;
    }
    c.drawImage(ctx.canvas, x, y, ctx.canvas.width / scale, ctx.canvas.height / scale);
  }

  private sea(c: Brush) {
    const h = this.map.size * 32;
    return grad(c, -h * 0.67, 0, h * 0.48, h, '#143b60', '#176c82', '#168693', '#145271', '#172f56');
  }

  private paint(
    c: Brush,
    band: string,
    season: string,
    drought: boolean,
    snow: boolean,
    x: number,
    y: number,
    res: number,
  ) {
    const h = this.map.size * 32,
      shore = this.coast;
    const small = res < 0.6;
    const w = c.canvas.width / res,
      height = c.canvas.height / res;
    const inside = (t: Tile) => t.sx > x - 55 && t.sy > y - 45 && t.sx < x + w + 55 && t.sy < y + height + 45;
    const fill = (p: Path2D, col: string | CanvasGradient) => {
      c.fillStyle = col;
      c.fill(p);
    };
    const stroke = (p: Path2D, col: string, width: number) => {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.stroke(p);
    };
    c.fillStyle = this.sea(c);
    c.fillRect(x - 2, y - 2, w + 4, height + 4);
    stroke(shore, '#228597', 135);
    stroke(shore, '#249eaa', 84);
    stroke(shore, '#46c2be', 53);
    stroke(shore, '#8ee1ce', 28);
    stroke(shore, '#f4ffe1', 15);
    fill(shore, '#efd08a');
    c.save();
    c.clip(shore);
    const greens = snow
      ? ['#e4f6ee', '#bfdcda', '#a3c9cd']
      : drought
        ? ['#ecc06f', '#dca556', '#b78b4d']
        : season === 'autumn'
          ? ['#d4cf68', '#c8b758', '#a1ad4b']
          : season === 'winter'
            ? ['#b1c7a1', '#a0b997', '#89a5a0']
            : season === 'summer'
              ? ['#9bc556', '#acc75a', '#82b454']
              : ['#8fc75d', '#b6d861', '#87bd52', '#7fbd69'];
    fill(shore, grad(c, -h / 2, h * 0.32, h / 2, h * 0.75, ...greens));
    fill(this.woods, snow ? '#92b6ad' : drought ? '#ae974b' : '#589953');
    stroke(this.woods, '#68954b49', 18);
    stroke(this.scrub, '#d9c36b58', 34);
    stroke(this.scrub, '#d9c36b82', 17);
    fill(this.scrub, '#d9c668');
    stroke(this.sand, '#edbf7152', 32);
    stroke(this.sand, '#edbf717d', 16);
    fill(this.sand, '#efbc6b');
    fill(this.hills, snow ? '#c4d5cd' : drought ? '#bb985f' : '#a0b36b');
    stroke(this.hills, '#b8b97866', 15);
    fill(this.shore, '#ffe3a1');
    stroke(shore, '#f4d18a', 22);
    stroke(shore, '#ffebaf', 12);
    for (const t of this.tiles) {
      if (!inside(t) || t.biome === 'ocean' || t.biome === 'shallows') continue;
      const r = sampler(t.seed + 40);
      if (r() < 0.21)
        oval(
          c,
          r() < 0.52 ? '#fff9a11e' : '#276a4911',
          t.sx,
          t.sy,
          24 + r() * 40,
          7 + r() * 12,
          r() * 0.5 - 0.25,
        );
    }
    c.restore();
    for (const t of this.tiles)
      if (inside(t)) {
        c.save();
        c.translate(t.sx, t.sy);
        marks(c, t, small);
        c.restore();
      }
    // Water follows the actual river mask, including its diagonal links and broad sigil bed.
    stroke(this.stream, '#796e4255', 12);
    stroke(this.stream, band === 'dry' ? '#c09660' : '#edc177', 9);
    stroke(this.stream, '#ffe4a1', 5);
    fill(
      this.stream,
      band === 'dry' ? '#dabb8b' : grad(c, -h / 3, 0, h / 3, h, '#42c8bb', '#269eac', '#3dbeb4'),
    );
    c.save();
    c.clip(this.stream);
    stroke(this.stream, band === 'dry' ? '#b99968' : '#94e1c2', 8);
    stroke(this.stream, '#fff2bb', 2);
    if (band === 'dry') {
      fill(this.stream, '#7cab9742');
      stroke(this.stream, '#cfaf7b', 10);
    }
    for (const t of this.water)
      if (inside(t) && t.biome !== 'ocean' && t.biome !== 'shallows') {
        const r = sampler(t.seed);
        oval(c, band === 'dry' ? '#b6936355' : '#07698f38', t.sx, t.sy, 8 + r() * 10, 1 + r() * 3);
        if (t.biome === 'ford' && band !== 'flood') {
          for (let k = -1; k <= 1; k++) {
            const x = t.sx + k * 6,
              y = t.sy + k * 3;
            oval(c, '#176278', x + 1, y + 1, 3.6, 1.8);
            oval(c, '#ffde96', x, y, 3.3, 1.7);
          }
        }
      }
    c.restore();
    if (band === 'flood') stroke(this.stream, '#40b4b3bd', 10);
    if (band === 'dry')
      for (const [tx, ty] of this.map.riverbedSigil) {
        const [u, v] = foot(tx, ty);
        oval(c, '#705846', u + 0.7, v + 1, 2.7, 1.9);
        oval(c, '#faf1d3', u, v, 2.55, 1.65);
      }
  }

  glints(c: Brush, cam: Camera, time: number, dry: boolean) {
    c.lineWidth = 0.85 / cam.scale ** 0.45;
    c.strokeStyle = '#eeffffa0';
    c.beginPath();
    for (const t of this.water) {
      const salt = t.biome === 'ocean' || t.biome === 'shallows';
      if ((salt && t.seed % 22 !== 0) || (!salt && dry) || !cam.visible(t.sx, t.sy, 22)) continue;
      const phase = (t.seed % 355) + time * 1.75;
      const len = (1 + Math.sin(phase)) * (salt ? 5 : 3);
      const x = t.sx + Math.cos(phase * 0.7) * 5,
        y = t.sy + Math.sin(phase) * 3;
      c.moveTo(x - len, y);
      c.quadraticCurveTo(x, y + 0.8, x + len, y);
    }
    c.stroke();
    if (!dry)
      for (const [fx, fy] of this.map.fords) {
        const [x, y] = foot(fx, fy);
        line(c, '#e0ffed82', 0.65, x - 9, y + 3, x - 4, y + 3);
      }
  }
}
