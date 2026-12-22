import type { LandmarkKind } from '@qh/contracts';
import { foot } from './camera.js';
import type { Landscape } from './terrain.js';
import { grad, line, oval, poly, sampler, shape, type Brush } from './paint.js';

type Plant = 'fir' | 'grove' | 'gold' | 'palm' | 'crag' | 'summit' | 'boulder' | 'reed' | 'bush' | 'cactus';
export type SceneryKind = Plant | LandmarkKind;
export interface Scenery {
  kind: SceneryKind;
  x: number;
  y: number;
  seed: number;
  scale: number;
  tile: number;
  landmark?: boolean;
}

export function populate(land: Landscape) {
  const result: Scenery[] = [];
  const { map } = land;
  const special = new Set(map.landmarks.map((l) => l.y * map.size + l.x));
  for (const [tile, t] of land.tiles.entries()) {
    if (special.has(tile)) continue;
    const r = sampler(t.seed);
    const roll = r();
    const near = Math.hypot(t.x - map.meadow[0], t.y - map.meadow[1]);
    const add = (kind: Plant, scale: number) => {
      result.push({
        tile,
        kind,
        scale,
        x: t.sx + (r() - 0.5) * 26,
        y: t.sy + (r() - 0.5) * 11,
        seed: Math.floor(r() * 8),
      });
    };
    switch (t.biome) {
      case 'forest':
      case 'dense_forest':
        if (near > 1.5 && roll < (t.biome === 'dense_forest' ? 0.94 : 0.66)) {
          add(r() < 0.15 + t.elevation * 0.42 ? 'fir' : r() < 0.19 ? 'gold' : 'grove', 0.67 + r() * 0.65);
        } else if (r() < 0.45) add('bush', 0.6 + r());
        break;
      case 'beach':
        if (roll < 0.12) add('palm', 0.7 + r() * 0.46);
        break;
      case 'mountain':
      case 'peak':
        if (t.biome === 'peak' ? roll < 0.22 : roll < 0.09)
          add(t.biome === 'peak' ? 'summit' : 'crag', 0.64 + r() * 0.54);
        else if (r() < 0.3) add(r() < 0.35 ? 'fir' : 'boulder', 0.55 + r() * 0.54);
        break;
      case 'hills':
        if (roll < 0.14) add(r() < 0.5 ? 'fir' : 'boulder', 0.55 + r() * 0.65);
        break;
      case 'grass':
        if (near > 3 && roll < 0.038) add(r() < 0.48 ? 'gold' : 'grove', 0.7 + r() * 0.45);
        else if (r() < 0.074) add(r() < 0.18 ? 'boulder' : 'bush', 0.4 + r() * 0.49);
        break;
      case 'scrub':
      case 'desert':
        if (roll < 0.064) add(r() < 0.6 ? 'cactus' : 'boulder', 0.5 + r() * 0.56);
        break;
      case 'marsh':
        add('reed', 0.5 + r());
        break;
    }
    if (['grass', 'forest', 'hills', 'scrub'].includes(t.biome) && r() < 0.65) {
      for (const off of [-1, 1, map.size, -map.size]) {
        const bank = land.tiles[tile + off];
        if (bank?.biome !== 'river') continue;
        result.push({
          kind: 'reed',
          x: (bank.sx + t.sx) / 2,
          y: (bank.sy + t.sy) / 2,
          scale: 0.55 + r() * 0.5,
          seed: t.seed % 6,
          tile,
        });
        break;
      }
    }
  }
  const [px, py] = foot(...map.peak);
  result.push({
    kind: 'summit',
    x: px,
    y: py,
    seed: 5,
    scale: 1.35,
    tile: map.peak[1] * map.size + map.peak[0],
  });
  for (const l of map.landmarks) {
    const [x, y] = foot(l.x, l.y);
    // Leave the near side of the meadow free for the founders at the trunk.
    const violet = l.kind === 'violet_tree';
    result.push({
      kind: l.kind,
      x: x - (violet ? 13 : 0),
      y: y - (violet ? 7 : 0),
      seed: map.seed % 7,
      scale: l.kind === 'violet_tree' ? 1.32 : 1.1,
      tile: l.y * map.size + l.x,
      landmark: true,
    });
  }
  return result.sort((a, b) => a.y - b.y);
}

const woodland = ['#224f4c', '#298066', '#55ac5d', '#a8d858'];
const lime = ['#375e46', '#659b43', '#9bc645', '#e1e967'];
const blossom = ['#453464', '#793b91', '#b75bb0', '#f49fce'];
const autumn = ['#903f32', '#c5542f', '#ef862e', '#ffcc4d'];
const spruce = ['#164851', '#196356', '#268664', '#62b66e'];

/** Lobes of foliage share a single direction of light. */
function crown(c: Brush, r: () => number, p: string[], x: number, y: number, radius: number) {
  c.save();
  c.translate(x, y);
  c.scale(radius / 16, radius / 16);
  oval(c, p[0]!, 0, 1, 16, 13);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.91;
    const x = Math.cos(a) * 10,
      y = Math.sin(a) * 7;
    oval(c, p[0]!, x + 0.6, y + 1.6, 6.6 + r() * 2.6, 6.4 + r() * 2.7);
    oval(c, p[1]!, x - 0.6, y, 7 + r() * 2.5, 6.5 + r() * 2.8);
  }
  oval(c, p[2]!, -2, -3, 14.5, 11.6);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.81,
      u = Math.cos(a) * 10 - 2,
      v = Math.sin(a) * 7 - 4;
    oval(c, p[2]!, u, v, 5 + r() * 2.2, 4.4 + r() * 2);
    if (i > 3) oval(c, p[3]!, u - 1.5, v - 2.6, 3 + r() * 3, 1.3 + r() * 2, -0.39);
  }
  for (let i = 0; i < 12; i++) {
    const x = r() * 25 - 13,
      y = r() * 14 - 11;
    oval(c, i % 3 === 0 ? p[3]! : '#ffffff32', x, y, 0.7 + r() * 1.35, 0.4 + r() * 0.7, -0.5);
  }
  c.restore();
}

function tree(c: Brush, r: () => number, p: string[], old: boolean) {
  const lean = r() * 10 - 5;
  shape(c, '#593b39', 'M-9 1 Q-3 -4 -4 -16 L-6 -39 L4 -40 Q1 -8 8 0 L3 -1 L2 2 L-3 1 L-4 -1 Z');
  shape(c, '#a86743', 'M-7 0 Q-2 -7 -5 -32 L-1 -30 L0 -9 L-3 0 L-4 -2Z');
  line(c, '#614038', 3.8, 0, -12, -11, -23, -17, -34);
  line(c, '#5b3936', 4, 1, -17, 11, -26, 18, -37);
  line(c, '#c17b45', 1.1, -2, -15, -12, -25, -14, -31);
  line(c, '#b67543', 1, 3, -21, 13, -29);
  if (old) {
    line(c, '#693f32', 4.8, -2, -18, -19, -22, -26, -33);
    crown(c, r, p, -25, -32, 14);
  }
  crown(c, r, p, 13 + lean, -36, 16);
  crown(c, r, p, -13 + lean, -36, 15);
  crown(c, r, p, lean, -50, 19);
  crown(c, r, p, lean - 1, -33, 12);
  if (p === blossom)
    for (let i = 0; i < 28; i++) {
      const x = r() * 40 - 20,
        y = -31 - r() * 23;
      oval(c, '#872960', x, y, 1.15, 1.5);
      oval(c, '#ffd390', x - 0.25, y - 0.45, 0.8, 0.9);
    }
}

function evergreen(c: Brush, r: () => number, p: string[]) {
  poly(c, '#503d32', -3, 0, -1, -54, 2, -55, 3, 0);
  line(c, '#b77b44', 1.4, -1, 0, -1, -22);
  for (let i = 0; i < 4; i++) {
    const y = -9 - i * 13,
      w = (22 - i * 4) * (0.85 + r() * 0.29),
      top = y - 28;
    poly(
      c,
      p[0]!,
      0,
      top,
      -w,
      y - 5,
      -w * 0.6,
      y - 6,
      -w * 0.62,
      y - 1,
      -w * 0.2,
      y - 2,
      0,
      y + 2,
      w * 0.44,
      y - 2,
      w * 0.8,
      y - 1,
      w * 0.68,
      y - 5,
      w,
      y - 4,
    );
    poly(c, p[1]!, 0, top, -w, y - 5, -w * 0.61, y - 7, -w * 0.65, y - 3, 0, y - 2, w * 0.5, y - 8, w, y - 4);
    poly(c, p[2]!, 0, top, -w, y - 5, -w * 0.41, y - 10, -w * 0.46, y - 6, 0, y - 9);
    poly(c, p[3]!, 0, top, -w * 0.75, y - 10, -w * 0.48, y - 12);
  }
}
function ridge(c: Brush, r: () => number, high: boolean) {
  const w = high ? 68 : 52,
    h = high ? 96 : 62;
  const tip = (r() - 0.5) * 32;
  poly(c, '#637572', -w, -4, -w * 0.57, -h * 0.4, tip, -h, w * 0.55, -h * 0.32, w, 0, 12, 9, -22, 8);
  poly(c, '#94a49a', -w, -4, -w * 0.57, -h * 0.4, tip, -h, -9, -h * 0.26, -20, 6);
  poly(c, '#c0bc9e', -w, -4, tip, -h, -23, -h * 0.32, -40, -14);
  poly(c, '#455e70', tip, -h, w * 0.55, -h * 0.32, w, 0, 25, -5, 10, -28);
  poly(c, '#7a8882', tip, -h, 23, -25, 10, -34, -5, -10);
  if (high) {
    poly(
      c,
      '#d9efea',
      tip,
      -h,
      -38,
      -h * 0.49,
      -21,
      -h * 0.57,
      -19,
      -h * 0.39,
      0,
      -h * 0.59,
      10,
      -h * 0.53,
      17,
      -h * 0.59,
      29,
      -h * 0.48,
    );
    poly(c, '#fff9e9', tip, -h, -38, -h * 0.49, -21, -h * 0.57, -19, -h * 0.39, 0, -h * 0.65);
    poly(c, '#a0c3d1', tip, -h, 9, -h * 0.61, 19, -h * 0.55, 29, -h * 0.48);
  }
  for (let i = 0; i < 7; i++) rock(c, r, r() * w * 1.7 - w * 0.85, r() * 11 - 4, 4 + r() * 9);
}
function rock(c: Brush, r: () => number, x: number, y: number, w: number) {
  const h = w * (0.5 + r() * 0.7);
  poly(
    c,
    '#58675f',
    x - w,
    y,
    x - 0.7 * w,
    y - h * 0.75,
    x,
    y - h,
    x + w * 0.88,
    y - h * 0.45,
    x + w,
    y,
    x + 0.17 * w,
    y + 0.2 * h,
  );
  poly(c, '#adae92', x - w, y, x - 0.7 * w, y - h * 0.75, x, y - h, x + 0.22 * w, y - h * 0.45, x, y);
  poly(c, '#d2cfac', x - w, y, x - 0.7 * w, y - h * 0.75, x, y - h, x - 0.5 * w, y - h * 0.55);
}

export function plant(c: Brush, kind: SceneryKind, seed: number, season: string) {
  const r = sampler(seed + 209);
  const winter = season === 'winter';
  const p =
    season === 'autumn' && seed % 3 !== 0
      ? autumn
      : winter
        ? ['#336063', '#56908c', '#82b1a2', '#d5e4c7']
        : kind === 'gold'
          ? lime
          : woodland;
  switch (kind) {
    case 'grove':
    case 'gold':
    case 'violet_tree':
    case 'elder_oak':
      tree(c, r, kind === 'violet_tree' ? blossom : p, kind === 'elder_oak');
      break;
    case 'fir':
      evergreen(c, r, winter ? ['#21495b', '#387172', '#91beb3', '#f1f8ed'] : spruce);
      break;
    case 'crag':
    case 'summit':
      ridge(c, r, kind === 'summit');
      break;
    case 'palm':
      shape(c, '#935634', 'M-4 0 Q3 -22 -6 -48 L0 -48 Q8 -23 3 0Z');
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4,
          x = Math.cos(a) * 28,
          y = Math.sin(a) * 16;
        const u = x * 0.6,
          v = y * 0.5 - 12;
        poly(c, i % 2 ? '#418949' : '#257353', -3, -47, u, v - 49, x, y - 42, u, v - 42);
        poly(c, i % 2 ? '#96c84f' : '#73ae46', -3, -47, u, v - 49, x, y - 42, u, v - 46);
      }
      break;
    case 'boulder':
      rock(c, r, 0, 0, 11);
      rock(c, r, 11, 1, 4);
      break;
    case 'bush':
      crown(c, r, p, 0, -5, 8);
      break;
    case 'cactus':
      line(c, '#457e57', 5, 0, 0, 0, -23);
      line(c, '#609a67', 4, -7, -16, -7, -10, -1, -9, 7, -12, 7, -20);
      line(c, '#bcca74', 1, -1, -2, -1, -22);
      oval(c, '#ed7350', 6, -21, 2);
      break;
    case 'reed':
      for (let i = 0; i < 10; i++) {
        const x = (r() - 0.5) * 14,
          h = 4 + r() * 9;
        poly(c, i % 2 ? '#52884a' : '#a6c741', x - 1, 0, x * 1.4, -h, x + 1, 0);
        if (i % 4 === 0) oval(c, '#985639', x * 1.4, -h, 0.8, 1.8);
      }
      break;
    case 'white_stone':
      poly(c, '#a9bdba', -15, 0, -18, -21, -7, -41, 6, -45, 18, -28, 13, 2, 0, 4);
      poly(c, '#fff5db', -15, 0, -18, -21, -7, -41, 6, -45, 1, -21, 0, 4);
      line(c, '#ceb078', 1.5, -8, -25, -4, -31, 0, -25, -4, -19, -8, -25);
      break;
    case 'echo_cave':
      rock(c, r, 0, 0, 37);
      shape(c, '#232b39', 'M-14 2 C-16 -23 15 -28 15 2Z');
      rock(c, r, -25, 2, 10);
      rock(c, r, 22, 0, 9);
      break;
    case 'salt_flat':
      oval(c, '#f5efd5', 0, 0, 34, 12);
      for (let i = 0; i < 6; i++) oval(c, '#bcd6cf', r() * 38 - 19, r() * 12 - 6, 6, 2);
      break;
    case 'falls':
    case 'hot_spring':
    case 'twin_springs':
      if (kind === 'falls') {
        rock(c, r, 0, -8, 38);
        shape(c, '#7cd9d2', 'M-12 -26 Q3 -32 13 -27 L17 0 H-18Z');
        shape(c, '#dbfff6', 'M-12 -26 Q3 -32 13 -27 L2 -25 L-4 0 H-15Z');
      }
      for (const x of kind === 'twin_springs' ? [-15, 15] : [0]) {
        oval(c, '#edcf90', x, 0, 20, 9);
        oval(c, grad(c, 0, -9, 0, 6, '#239ab0', '#93efe1'), x, 0, 17, 7);
        oval(c, '#effffecd', x - 3, -1, 9, 1);
        rock(c, r, x + 10, 3, 5);
      }
      break;
  }
}
