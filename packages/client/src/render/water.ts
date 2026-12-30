import {
  FLOOD_WATER_BIOMES,
  TICKS_PER_DAY,
  underWater,
  type FloodView,
  type SiltView,
  type WeatherNow,
} from '@qh/contracts';
import { contours, riverBand, type Landscape, type Tile } from './terrain.js';
import { clamp, grad, line, oval, sampler, surface, type Brush } from './paint.js';
import type { Camera } from './camera.js';

// Scramble the tile sequence before choosing a pool. Consecutive terrain
// seeds have a regular stride that is visible when sampled with a modulus.
export function puddleAt(seed: number) {
  const r = sampler(seed);
  if (r() > 0.135) return null;
  return {
    x: r() * 34 - 17,
    y: r() * 16 - 8,
    width: 8 + 13 * r(),
    depth: 2.6 + 3.7 * r(),
    tilt: (r() - 0.5) * 0.42,
    side: r() < 0.5 ? -1 : 1,
  };
}

export function covered(
  t: Pick<Tile, 'biome' | 'byte' | 'x' | 'y'>,
  size: number,
  level: number,
  way: Set<number>,
) {
  return !FLOOD_WATER_BIOMES.includes(t.biome) && underWater(t.byte, level) && !way.has(t.x + t.y * size);
}
export const band = (d: number) =>
  d < 0 ? 'dry' : d <= 2 ? 'wet' : d <= 15 ? 'half' : d <= 40 ? 'roof' : 'under';

export class WaterFrame<T> {
  private state = '';
  private view = '';
  private start = -Infinity;
  current?: T;
  previous?: T;
  update(state: string, view: string, now: number, reduced: boolean, paint: () => T) {
    const moved = this.view !== view;
    if (!this.current || moved || (this.state !== state && (reduced || now - this.start >= 250))) {
      this.previous = moved || reduced ? undefined : this.current;
      this.current = paint();
      this.start = now;
      this.view = view;
      this.state = state;
    }
    if (reduced || this.blend(now) === 1) this.previous = undefined;
    return this.current;
  }
  blend(now: number) {
    return this.previous ? clamp((now - this.start) / 250) : 1;
  }
}

/** Paint just the exposed crown or roof, preserving the actual sprite's silhouette. */
export function submerged(c: Brush, d: number, width: number, height: number, draw: () => void, seed = 0) {
  if (d < 0) {
    draw();
    return;
  }
  const level = band(d);
  if (level === 'under') {
    if (seed % 4 !== 0 || d > 108) return;
    c.save();
    c.globalAlpha *= 0.32 * clamp((108 - d) / 67);
    c.rotate(Math.sin(seed) * 0.35);
    c.scale(width * 1.24, height * 0.52);
    const shadow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, '#093946');
    shadow.addColorStop(0.58, '#09405289');
    shadow.addColorStop(1, '#0b495500');
    c.fillStyle = shadow;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
    return;
  }
  const cut = height * (level === 'wet' ? 0.08 : level === 'half' ? 0.38 : 0.64);
  const r = width * (level === 'roof' ? 0.61 : 0.86);
  oval(c, '#11587073', 0, 0, r, r * 0.25);
  c.save();
  c.beginPath();
  c.rect(-width * 3, -height * 3, width * 6, height * 3);
  c.clip();
  c.translate(0, cut);
  draw();
  c.restore();
  line(c, '#d1fff5dc', 1.5, -r, -1, -r * 0.5, 1, r * 0.55, 1, r, -1);
  line(c, '#b5e9daac', 0.8, -r * 0.5, 4, r * 0.63, 4);
}

export function swim(c: Brush, d: number, time: number, scale: number, draw: () => void) {
  const deep = d > 2;
  const r = deep ? 17 : 12;
  const bob = deep ? Math.sin(time * 3) * 1.2 : 0;
  oval(c, '#12577485', 0, 0, r, 4);
  c.save();
  c.beginPath();
  c.rect(-55, -90, 110, 92);
  c.clip();
  c.translate(0, (deep ? 25 : 6) * scale + bob);
  draw();
  c.restore();
  if (deep) {
    const stroke = Math.sin(time * 3) * 3;
    line(c, '#9d6447', 4, -7, -2, -12, -5 + stroke, -16, 0);
    line(c, '#d89868', 3, 7, -1, 12, -5 - stroke, 16, -2);
  }
  line(c, '#ddfff2', 1.6, -r, 0, -6, 2, 3, 1, 9, 2, r, 0);
  line(c, '#c4f3eeab', 1, -7, 5, 6, 5);
}

type View = { canvas: HTMLCanvasElement; waves: Tile[]; edges: Tile[] };
export class Water {
  private frame = new WaterFrame<View>();
  private depths: Int16Array;
  private way = new Set<number>();
  private silt: SiltView | null = null;
  key = '';
  constructor(readonly land: Landscape) {
    this.depths = new Int16Array(land.tiles.length).fill(-1);
  }
  update(f: FloodView | null | undefined, s: SiltView | null | undefined) {
    if (s !== undefined) this.silt = s;
    if (f === undefined) return;
    const level = f?.level ?? -1;
    const key = level < 0 ? '' : level + '/' + f?.way.join('|');
    if (key === this.key) return;
    this.key = key;
    const size = this.land.map.size;
    this.way = new Set(f?.way.map(([x, y]) => x + size * y));
    this.depths.fill(-1);
    if (level < 0) return;
    for (const [i, t] of this.land.tiles.entries())
      if (covered(t, size, level, this.way)) this.depths[i] = level - t.byte;
  }
  at(i: number) {
    return this.depths[i] ?? -1;
  }
  depth(x: number, y: number) {
    return this.at(Math.round(x) + this.land.map.size * Math.round(y));
  }
  draw(
    c: Brush,
    cam: Camera,
    weather: WeatherNow | null,
    season: string,
    dpr: number,
    now: number,
    reduced: boolean,
    tick: number,
  ) {
    const silt = this.silt;
    const wet = silt ? clamp((silt.untilTick - tick) / (60 * TICKS_PER_DAY)) : 0;
    if (!this.key && !wet) {
      this.land.draw(c, cam, weather, season, dpr);
      return;
    }
    const view = [
      cam.x,
      cam.y,
      cam.scale,
      cam.width,
      cam.height,
      dpr,
      season,
      weather?.day.sky === 'snow',
      weather?.day.regime === 'drought',
      riverBand(weather?.day.riverLevel ?? 0.5),
    ].join();
    const frame = this.frame;
    const state = [this.key, silt?.crest, Math.ceil(wet * 60)].join();
    const picture = frame.update(state, view, now, reduced, () => {
      const b = surface(cam.width * dpr, cam.height * dpr);
      b.scale(dpr, dpr);
      b.translate(cam.x, cam.y);
      b.scale(cam.scale, cam.scale);
      this.land.draw(b, cam, weather, season, dpr);
      if (wet && silt) this.sediment(b, cam, silt.crest, wet);
      const waves: Tile[] = [],
        edges: Tile[] = [];
      if (this.key) this.paint(b, cam, waves, edges);
      return { canvas: b.canvas, waves, edges };
    });
    c.save();
    c.resetTransform();
    if (frame.previous) {
      c.drawImage(frame.previous.canvas, 0, 0);
      c.globalAlpha = frame.blend(now);
    }
    c.drawImage(picture.canvas, 0, 0);
    c.restore();
    const time = reduced ? 0 : now / 1000;
    c.strokeStyle = '#dcfffaad';
    c.lineWidth = 0.85 / Math.sqrt(cam.scale);
    c.beginPath();
    for (const t of picture.waves) {
      const phase = (t.seed % 93) + time * 1.75;
      const u = t.sx + 5 * Math.cos(phase * 0.7),
        v = t.sy + Math.sin(phase) * 3,
        w = 5 * (1 + Math.sin(phase));
      c.moveTo(u - w, v);
      c.quadraticCurveTo(u, v + 1.6, u + w, v);
    }
    c.stroke();
    c.strokeStyle = '#e3fff7bf';
    c.lineWidth = 1.6 / Math.sqrt(cam.scale);
    c.beginPath();
    for (const t of picture.edges) {
      const phase = time * 2 + (t.seed % 37),
        v = t.sy + Math.cos(phase) * 3,
        w = 8 + Math.sin(phase) * 6;
      c.moveTo(t.sx - w, v);
      c.quadraticCurveTo(t.sx, v + 2, t.sx + w, v - 1);
    }
    c.stroke();
  }
  private paint(c: Brush, cam: Camera, waves: Tile[], edges: Tile[]) {
    const { tiles, map } = this.land,
      n = map.size;
    const h = n * 32;
    const wet = (i: number) => this.at(i) >= 0;
    // Trace dry islands, not the edge of the finite tile array. Drowned
    // river mouths join the sea without a white rim around every river tile.
    const sea = contours(tiles, n, (b, i) => {
      if (wet(i) || b === 'ocean' || b === 'shallows') return false;
      if (this.dry(i) || this.way.has(i)) return true;
      return ![-1, 1, -n, n, n - 1, n + 1, -n - 1, 1 - n].some((step) => wet(i + step));
    });
    const outside = new Path2D(sea);
    outside.rect(-2 * h, -h, 4 * h, 3 * h);
    c.save();
    c.clip(outside, 'evenodd');
    c.fillStyle = grad(c, -h * 0.67, 0, h * 0.48, h, '#143b60', '#176c82', '#168693', '#145271', '#172f56');
    c.fillRect(-2 * h, -h, 4 * h, 3 * h);
    // Deep basins are darker than the shallows around islands.
    const shallows = contours(tiles, n, (_, i) => wet(i) && this.at(i) <= 17, true);
    c.fillStyle = '#33bfb875';
    c.fill(shallows);
    const deep = contours(tiles, n, (_, i) => this.at(i) > 40, true);
    c.fillStyle = '#10396959';
    c.fill(deep);
    for (const [width, ink] of [
      [133, '#228597bf'],
      [82, '#26a7b1db'],
      [51, '#53c5c4'],
      [29, '#93dfd1'],
      [11, '#e4fff0'],
    ] as const) {
      c.strokeStyle = ink;
      c.lineWidth = width;
      c.stroke(sea);
    }
    c.setLineDash([21, 8, 6, 13]);
    c.lineWidth = 3;
    c.strokeStyle = '#fffbdc';
    c.stroke(sea);
    c.setLineDash([]);
    c.beginPath();
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i]!;
      if (!wet(i) || !cam.visible(t.sx, t.sy, 40)) continue;
      if (t.seed % 13 === 0) waves.push(t);
      if (t.seed % 5 === 0) {
        c.moveTo(t.sx - 12, t.sy + 6);
        c.quadraticCurveTo(t.sx, t.sy + 3, t.sx + 14, t.sy + 5);
      }
      if (t.seed % 2 === 0 && [-1, 1, n, -n].some((step) => !wet(i + step) && this.dry(i + step)))
        edges.push(t);
    }
    c.strokeStyle = '#89d7e051';
    c.lineWidth = 1.6;
    c.stroke();
    c.restore();
    if (this.way.size) {
      const bed = contours(tiles, n, (_, i) => this.way.has(i), true);
      c.lineWidth = 18;
      c.strokeStyle = '#115b7d';
      c.stroke(bed);
      c.lineWidth = 9;
      c.strokeStyle = '#b1fff5';
      c.stroke(bed);
      c.fillStyle = '#956542';
      c.fill(bed);
      c.save();
      c.translate(0, 7);
      c.fillStyle = '#edcf96';
      c.fill(bed);
      c.restore();
      for (const i of this.way) {
        const t = tiles[i];
        if (t) line(c, '#bb985c', 2, t.sx - 4, t.sy + 6, t.sx + 6, t.sy + 5);
      }
    }
  }
  private dry(i: number) {
    const t = this.land.tiles[i];
    return !!t && !FLOOD_WATER_BIOMES.includes(t.biome);
  }
  private sediment(c: Brush, cam: Camera, crest: number, wet: number) {
    const { tiles, map } = this.land;
    const low = (i: number) => this.dry(i) && tiles[i]!.byte <= crest;
    const pools = contours(tiles, map.size, (_, i) => low(i));
    c.save();
    c.clip(pools);
    c.fillStyle = wet > 1 / 3 ? '#563b28' : '#409735';
    c.globalAlpha = wet > 1 / 3 ? 0.55 * wet : 0.44;
    c.fill(pools);
    for (const [i, t] of tiles.entries()) {
      if (!low(i) || !cam.visible(t.sx, t.sy, 35)) continue;
      const pool = puddleAt(t.seed);
      if (pool) {
        const w = pool.width * (0.54 + 0.46 * wet),
          h = pool.depth * (0.7 + 0.3 * wet);
        c.save();
        c.translate(t.sx + pool.x, t.sy + pool.y);
        c.rotate(pool.tilt);
        c.globalAlpha = wet * 0.8;
        // A low muddy lip on the downslope side and a broken reflection.
        oval(c, '#624931', 0, 1, w + 1, h + 0.8);
        oval(c, '#679b97', 0, 0, w, h);
        oval(c, '#85b9ae', pool.side * w * 0.43, -h * 0.36, w * 0.65, h * 0.69);
        line(c, '#d1ece1', 1, -w * 0.56, 0, w * 0.14, -0.6);
        if (w > 13) {
          line(c, '#bfddd4', 0.8, w * 0.28, 0.6, w * 0.57, 0.4);
          oval(c, '#78a99e', -pool.side * w * 0.86, h * 0.89, w * 0.23, h * 0.3);
        }
        c.restore();
      }
      const drift = sampler(t.seed ^ 0x74ce);
      if (drift() < 0.075) {
        const x = t.sx + drift() * 30 - 15,
          y = t.sy + drift() * 14 - 7;
        c.globalAlpha = wet;
        line(c, '#51382c', 4, x - 11, y - 4, x + 9, y + 3);
        line(c, '#bf9968', 1.5, x - 11, y - 5, x + 9, y + 2);
        line(c, '#624531', 2, x + 3, y, x + 8, y - 4);
      }
    }
    c.restore();
  }
}
