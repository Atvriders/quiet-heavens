import { workStage } from './work.js';
import { grad, line, oval, poly, sampler, shape, type Brush } from './paint.js';
import { structureAlpha, wearOf } from './structures.js';

const plank = '#a36039',
  deep = '#663d34',
  wood = '#cb8850',
  edge = '#f4bb70';
const wall = '#ffe1ab',
  shade = '#cc9869',
  ink = '#47353a',
  tile = '#b95133',
  rim = '#ff9951';

/** An isometric block whose front corner lies at the bottom of its footprint. */
function block(
  c: Brush,
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  top: string,
  left: string,
  right: string,
) {
  poly(c, left, x, y, x - w, y - w / 2, x - w, y - h - w / 2, x, y - h);
  poly(c, right, x, y, x + d, y - d / 2, x + d, y - d / 2 - h, x, y - h);
  poly(c, top, x, y - h, x - w, y - w / 2 - h, x + d - w, y - (w + d) / 2 - h, x + d, y - d / 2 - h);
}
function facade(c: Brush, temple: boolean, hue: number) {
  block(c, 0, 6, 33, 32, 4, '#ddbb8e', '#ad8366', '#835e52');
  block(c, 0, 2, 28, 27, 30, wall, wall, shade);
  for (let i = 0; i < 4; i++) {
    line(c, '#9d6a4f55', 0.8, 0, -6 - i * 6, 26, -19 - i * 6);
    if (i < 3)
      poly(
        c,
        ink,
        4 + i * 8,
        -9 - i * 4,
        9 + i * 8,
        -11.5 - i * 4,
        9 + i * 8,
        -22 - i * 4,
        4 + i * 8,
        -19.5 - i * 4,
      );
  }
  poly(c, ink, -21, -8, -21, -27, -7, -20, -7, -1);
  for (let i = 0; i < 3; i++)
    block(c, -10 - i * 3, 0 + i * 1.5, 12, 4, 4 - i, '#ffe6b6', '#cc9869', '#805146');
  if (temple)
    for (let i = 0; i < 4; i++) {
      const x = -2 - i * 8;
      block(c, x, 2 + x / 2, 3, 3, 28, wall, '#fff3d0', '#d69f70');
      block(c, x, 2 + x / 2, 4, 4, 3, wall, shade, plank);
      block(c, x, -23 + x / 2, 4, 4, 3, wall, shade, plank);
    }
  block(c, 0, -25, 32, 31, 3, edge, deep, deep);
  poly(c, tile, -33, -44, -17, -54, 14, -69, 31, -43, 0, -27);
  poly(c, '#f88a4c', -33, -44, -17, -54, -1, -28);
  poly(c, '#fadd9b', -29, -43, -17, -51, -5, -31);
  line(c, rim, 2, -17, -55, 14, -70, 31, -44);
  line(c, edge, 1.7, -33, -44, 0, -27, 31, -43);
  for (let i = 0; i < 6; i++) line(c, '#da7245', 1, -15 + i * 5, -53 - i * 2.5, 1 + i * 5, -29 - i * 2.5);
  poly(c, 'hsl(' + hue + ' 62% 38%)', 4, -22, 10, -25, 10, -12, 7, -8, 4, -10);
  oval(c, '#ffda6a', 7, -17.5, 1.5, 2);
}
function thatch(c: Brush, grain: boolean, hue: number) {
  if (grain) for (const x of [-15, 0, 15]) line(c, deep, 3, x, -17, x, -1);
  const y = grain ? -12 : 0;
  c.translate(0, y);
  shape(
    c,
    grad(c, -23, 0, 22, 0, '#e8b179', '#ffe4b0', '#dbab78', '#af6948'),
    'M-21 -24 L-21 -4 C-20 8 20 8 21 -4 L21 -24Z',
  );
  shape(c, '#513335', 'M-12 3 L-12 -12 Q-7 -18 -2 -11 L-2 5Z');
  line(c, '#c68a55', 1.7, -13, 3, -13, -12, -8, -16, -2, -14, -1, 4);
  oval(c, ink, 12, -9, 3.4, 4.4, 0.2);
  line(c, wood, 0.9, 12, -13, 12, -5);
  shape(c, '#38293652', 'M-21 -22Q0 -7 21 -22L21 -17Q0 -3 -21 -17Z');
  oval(c, deep, 0, -22, 27, 8);
  shape(
    c,
    grad(c, -20, -50, 24, -29, '#fff0a3', '#f8c15e', '#cc7839', '#9d4c2e'),
    'M-28 -22 Q-19 -32 -5 -48 L4 -48 Q13 -33 28 -22 C22 -11 -22 -11 -28 -22',
  );
  for (let i = -8; i < 9; i++) {
    const x = i * 3.1;
    line(
      c,
      i % 2 ? '#773c2e47' : '#fff7b450',
      1.15,
      x * 0.13,
      -46,
      x * 0.67,
      -29,
      x,
      -15 - Math.abs(x) * 0.19,
    );
  }
  line(c, 'hsl(' + hue + ' 55% 38%)', 2.4, -7, -43, 0, -42, 7, -43);
  line(c, edge, 2, -3, -47, 2, -53);
  line(c, wood, 2, 4, -47, -2, -53);
}
function boat(c: Brush, floating: boolean) {
  if (floating) oval(c, '#ccfff194', 0, 1, 48, 8);
  shape(c, grad(c, 0, -19, 0, 0, '#a55832', '#603736'), 'M-47 -23 Q2 -9 47 -27 L35 -5 Q9 7 -31 -3Z');
  shape(c, plank, 'M-47 -23 Q0 -32 47 -27 Q5 -8 -47 -23');
  line(c, edge, 2, -46, -23, -12, -17, 10, -17, 46, -27);
  for (let i = 0; i < 5; i++) oval(c, '#412f32', i * 12 - 26, -10, 2.6);
  line(c, deep, 2.8, -4, -21, -4, -76);
  line(c, wood, 1.7, -31, -61, 22, -60);
  shape(c, wall, 'M-30 -60 Q-22 -43 -29 -26 Q-5 -32 22 -24 Q29 -43 21 -60Z');
  shape(c, tile, 'M-7 -60 Q0 -48 -7 -29 L2 -29 Q7 -44 2 -60Z');
  poly(c, tile, -5, -76, -24, -73, -5, -70);
}
function pier(c: Brush, kind: string) {
  const n = kind === 'raft' ? 5 : 8;
  for (let i = 0; i < n; i++) block(c, 6 - i * 4, 7 - i * 2, 3.8, 19, 3, wood, plank, deep);
  if (kind === 'dock') for (const x of [-19, 7]) line(c, deep, 3.1, x, x / 2 - 4, x, x / 2 + 6);
}
function fence(c: Brush, n: number, palisade: boolean) {
  for (let i = 0; i < 2; i++) line(c, plank, 2.6, -n * 3, -7 * i, n * 3, -7 * i);
  for (let i = 0; i <= n; i++) {
    const x = i * 6 - n * 3,
      y = palisade ? -23 - (i % 3) : -11;
    line(c, wood, palisade ? 5 : 2.5, x, 2, x, y);
    if (palisade) poly(c, edge, x - 2, y, x, y - 4, x + 2, y);
  }
}
function tablet(c: Brush, stone: boolean) {
  block(c, 1, 3, 15, 6, 22, stone ? '#fff6db' : edge, stone ? '#cebaa0' : wood, stone ? '#8d867c' : plank);
  for (let i = 0; i < 3; i++)
    line(c, deep, 1, -11, -18 + i * 4, -8, -15 + i * 4, -6, -17 + i * 4, -3, -14 + i * 4);
}

export function building(
  c: Brush,
  kind: string,
  hue: number,
  progress: number,
  condition: number,
  floating: boolean,
  crop?: number | null,
  great = false,
  door: Door = { full: false, open: true, occupied: false },
) {
  c.globalAlpha *= structureAlpha({ condition, progress });
  if (kind === 'ship' && great) return greatShip(c, progress, floating, door);
  if (kind === 'high_house') return highHouse(c, progress, door);
  const stage = workStage(kind, progress);
  if (stage !== 'finished') {
    const fraction = Math.floor(progress / 10) / 10;
    if (stage === 'ground') {
      block(c, 0, 6, 21, 21, 1, '#a97546', plank, deep);
      for (let i = 0; i < 1 + Math.floor(fraction * 6); i++) {
        const u = 3 * i;
        line(c, '#e3ad69', 1.9, -18 + u, -4 + u / 2, u, -13 + u / 2);
      }
      for (const x of [-20, 20]) line(c, wood, 2, x, -5, x, -12);
      return;
    }
    if (stage === 'hull') {
      line(c, deep, 3, -27, -7, 0, 4, 29, -10);
      for (let i = 0; i < 2 + Math.floor(fraction * 8); i++) {
        const x = -20 + 4 * i,
          y = 1 - Math.abs(x) / 2;
        line(c, wood, 2, x - 7, y - 10, x, y, x + 6, y - 6);
        line(c, edge, 1, x, y - 1, x + 6, y - 7);
      }
      return;
    }
    block(c, 0, 4, 21, 21, 3, '#bd9567', plank, deep);
    for (const x of [-19, 0, 19]) block(c, x, 5 - Math.abs(x) / 2, 3, 3, 3, '#ead1a0', '#916c51', '#694940');
    if (stage === 'footings') return;
    const h = 12 + Math.min(14, fraction * 20);
    if (stage === 'walls' || stage === 'rafters') {
      for (let j = 0; j < Math.floor(8 * fraction); j++) {
        const y = 1 - j * 3;
        line(c, plank, 3, -20, y - 10, 0, y, 20, y - 10);
        line(c, wood, 1.4, -20, y - 11, 0, y - 1);
      }
    }
    for (const x of [-20, 0, 20]) {
      const y = 2 - Math.abs(x) / 2;
      line(c, deep, 3, x, y, x, y - h);
      line(c, edge, 0.9, x - 0.7, y - 1, x - 0.7, y - h);
    }
    line(c, plank, 2.7, -20, -8 - h, 0, 2 - h, 20, -8 - h);
    line(c, wood, 1.8, 0, 1, 19, -7 - h);
    if (stage === 'rafters') {
      for (const sign of [-1, 1]) {
        line(c, deep, 2.6, 0, -h - 21, sign * 21, -h - 8);
        line(c, edge, 1.3, 0, -h - 22, sign * 21, -h - 9);
      }
      line(c, wood, 2.4, 0, -h - 21, 0, 2 - h);
      for (let j = 0; j < Math.round((fraction - 0.6) * 16); j++)
        line(c, '#ebbd67', 2, -20 + j * 2, -h - 9 - j, 0, -h + 1 - j * 2);
    }
    return;
  }
  switch (kind) {
    case 'hut':
    case 'granary':
      thatch(c, kind === 'granary', hue);
      break;
    case 'temple':
    case 'tomb':
      facade(c, kind === 'temple', hue);
      break;
    case 'lean_to':
      poly(c, deep, -21, -2, 0, -32, 19, 1);
      poly(c, '#4b3232', -16, -1, 0, -30, 13, 2);
      poly(c, wood, 0, -32, 19, -40, 33, -9, 16, 3);
      for (let i = 0; i < 7; i++)
        line(c, i % 2 ? edge : '#b97640', 2.6, i * 3, -32 - i, 16 + i * 3, 2 - i * 1.7);
      line(c, edge, 2.5, -20, -2, 2, -35);
      line(c, plank, 2, -3, -35, 16, 4);
      break;
    case 'fire_pit':
      oval(c, ink, 0, 0, 12, 5);
      line(c, plank, 3.2, -8, -4, 8, 2);
      line(c, plank, 3, -7, 2, 7, -4);
      for (let i = 0; i < 10; i++)
        oval(c, i % 2 ? '#ab9579' : '#847766', Math.cos(i * 0.628) * 12, Math.sin(i * 0.628) * 5, 3, 2.45);
      break;
    case 'well':
      oval(c, shade, 0, -4, 15, 8);
      oval(c, wall, 0, -8, 15, 7);
      oval(c, '#285d66', 0, -8, 11, 4.7);
      for (const x of [-12, 12]) line(c, deep, 2.6, x, -9, x, -28);
      line(c, plank, 3, -16, -21, 16, -21);
      line(c, wood, 1, 0, -20, 0, -8);
      poly(c, deep, -20, -28, -5, -39, 10, -39, 20, -27, 17, -25, -17, -25);
      poly(c, tile, -20, -28, -5, -39, 10, -39, 20, -27);
      poly(c, rim, -20, -28, -5, -39, 6, -28);
      line(c, edge, 1.2, -20, -28, 20, -27);
      for (let i = -2; i < 3; i++) line(c, '#9f735c', 0.85, i * 5, -2 - Math.abs(i), i * 5, -5 - Math.abs(i));
      block(c, 2, -9, 4, 4, 5, ink, wood, plank);
      break;
    case 'grave':
      oval(c, '#826450', 0, -1, 12, 5, 0.42);
      c.translate(-6, -4);
      c.scale(0.62, 0.62);
      tablet(c, true);
      break;
    case 'ship':
      boat(c, floating);
      break;
    case 'raft':
    case 'dock':
      pier(c, kind);
      break;
    case 'stockade':
      fence(c, 9, true);
      break;
    case 'pen':
      for (const y of [-15, 2]) {
        c.save();
        c.translate(0, y);
        fence(c, 6, false);
        c.restore();
      }
      for (const x of [-18, 18]) line(c, wood, 1.6, x, -23, x, -6);
      break;
    case 'field':
    case 'canal':
      block(c, 0, 9, 25, 25, 2, kind === 'field' ? deep : '#44b7c4', plank, shade);
      if (kind === 'field')
        for (let i = -2; i <= 2; i++) line(c, '#915939', 1.45, i * 4 - 10, i * 2 - 10, i * 4 + 10, i * 2);
      if (kind === 'field' && crop != null)
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 6; j++) {
            const x = (j - i) * 4,
              y = 4 - 2 * (i + j);
            const height = 1 + crop * 0.082;
            line(
              c,
              crop === 100 ? '#ebaf43' : i % 2 ? '#628535' : '#a9c549',
              1.45,
              x - 1,
              y - height * 0.7,
              x,
              y,
              x + 1.3,
              y - height,
            );
            if (crop >= 80) oval(c, crop === 100 ? '#ffe487' : '#cbcc61', x + 1.3, y - height, 1.1, 2.4, 0.2);
          }
      break;
    case 'workbench':
    case 'loom':
      for (const x of [-12, 0, 12]) line(c, deep, 2.4, x, 2, x, -12);
      block(c, 3, -8, 17, 13, 3, edge, plank, deep);
      if (kind === 'loom') {
        for (let x = -10; x < 9; x += 2) line(c, x % 4 ? wall : tile, 1.8, x, -12, x, -31);
        line(c, deep, 2.6, -13, -32, 10, -32);
      }
      break;
    case 'kiln':
      oval(c, plank, 0, -8, 15, 13);
      oval(c, ink, 1, -5, 6, 6);
      block(c, 0, -18, 5, 5, 9, ink, wood, deep);
      break;
    case 'shrine':
      c.scale(0.55, 0.63);
      facade(c, true, hue);
      break;
    case 'tablet':
      c.scale(0.55, 0.55);
      tablet(c, false);
      break;
    case 'stele':
      tablet(c, true);
      break;
    case 'pile':
      for (let i = 0; i < 3; i++) {
        const y = 1 - i * 4;
        line(c, plank, 5, -9, y, 9, y - 4);
        oval(c, edge, 9, y - 4, 2.7, 2.5);
      }
      break;
    case 'cairn':
      for (let i = 0; i < 4; i++) oval(c, i % 2 ? '#998a74' : '#d1bc91', 0, -i * 4, 11 - i * 2.1, 3.4);
      break;
    case 'idol':
    case 'figure':
      block(c, 0, 4, 10, 9, 5, wall, shade, plank);
      poly(c, wood, -5, -4, -3, -20, 4, -20, 6, -4);
      oval(c, edge, 0, -22, 8, 9);
      for (const x of [-3, 3]) oval(c, deep, x, -22, 1, 2);
      poly(c, plank, 0, -22, -2, -18, 2, -18);
      break;
    default:
      block(c, 0, 0, 10, 10, 6, edge, wood, plank);
  }
  const r = sampler(357);
  for (let i = 0; i < wearOf(condition) * 9 - 0.5; i++) {
    const x = (r() - 0.5) * 17,
      y = r() * -8;
    line(c, '#422d3270', 0.84, x, y, x + 1.5, y - 3, x - 0.4, y - 5);
  }
}

// A common timber frame makes the ship's cabin and the house read as refuges.
function refugeDoor(c: Brush, x: number, y: number, full: boolean, open: boolean) {
  c.save();
  c.translate(x, y);
  poly(c, deep, -11, 1, -11, -23, 11, -23, 11, 1);
  if (!full) {
    poly(c, grad(c, 0, -21, 0, 0, '#eb892b', '#fff5ae'), -9, 0, -9, -21, 9, -21, 9, 0);
    poly(c, '#ffc85194', -8, 0, 9, 0, 16, 6, -15, 6);
  }
  for (const side of [-1, 1]) {
    const u = side * 9,
      v = side * (full ? 0 : open ? 15 : 5);
    poly(c, side < 0 ? '#803d2b' : '#a55036', u, 0, u, -21, v, -20, v, 1);
    for (const j of [-18, -4]) line(c, wood, 1.7, u, j, v, j + 1);
    line(c, edge, 1, u, 0, u, -22);
  }
  line(c, ink, 3, -12, -23, 12, -23);
  line(c, edge, 1.5, -12, -24, 12, -24);
  if (full) line(c, deep, 4, -10, -9, 10, -9);
  c.restore();
}

function shelterRoof(c: Brush, x: number, y: number, width: number) {
  c.save();
  c.translate(x, y);
  const w = width;
  poly(c, deep, -w, 1, -w, -5, -w + 15, -25, w - 12, -21, w, 0, w, 5, 0, 1);
  poly(c, '#933928', w, 0, w - 11, -22, w - 25, -4);
  poly(
    c,
    grad(c, 0, -28, 0, 5, '#ffb849', '#ba4025', '#782f30'),
    -w,
    -4,
    -w + 15,
    -26,
    w - 11,
    -22,
    w - 24,
    -1,
  );
  for (let i = 1; i <= 6; i++) {
    const h = i / 7;
    line(c, '#feb57498', 1, -w + 15 * h, -4 - 22 * h, w - 24 + 13 * h, -1 - 21 * h);
  }
  for (let i = 0; i < 2 * w - 24; i += 9) line(c, '#772e2c90', 1, -w + i, -4, -w + 15 + i, -26);
  line(c, '#ffc05a', 2, -w + 12, -26, w - 9, -22, w + 1, -1);
  line(c, ink, 2, -w, -4, w - 24, -1, w - 11, -22);
  line(c, rim, 1.6, -w, -5, w - 25, -2);
  c.restore();
}

function greatShip(c: Brush, progress: number, floating: boolean, door: Door) {
  const stage = workStage('ship', progress, true);
  if (floating) {
    oval(c, '#0c4052a3', 0, 2, 64, 12);
    for (const j of [-1, 1]) line(c, '#cffaf5', 1.8, j * 65, -6, j * 55, 3, j * 22, 11, j * 8, 11);
  } else {
    oval(c, '#72522770', 0, 4, 65, 11);
    for (let i = -42; i <= 42; i += 21) {
      line(c, deep, 7, i - 7, -5, i + 10, 10);
      line(c, wood, 3, i - 7, -7, i + 10, 8);
      oval(c, edge, i + 10, 10, 3, 3);
    }
  }
  shape(c, deep, 'M-69 -33 Q-58 4 -18 5 Q51 12 68 -28 L59 -26 Q40 1 -18 1 Q-51 1 -65 -31Z');
  if (stage === 'keel') return;
  for (let x = -53; x <= 53; x += 13) {
    const u = x * x * 0.003;
    line(c, deep, 4, x - 6, -29 - u, x, 3 - u, x + 7, -16 - u);
    line(c, edge, 1.5, x - 6, -29 - u, x, 1 - u, x + 6, -16 - u);
  }
  if (stage === 'ribs') return;
  shape(c, '#8b472b', 'M-68 -34 Q-49 -48 23 -37 Q56 -35 68 -31 Q28 0 -68 -34Z');
  shape(
    c,
    grad(c, 0, -29, 0, 5, '#f1a048', '#ab4726', '#572c31'),
    'M-68 -34 Q-8 -8 68 -31 Q57 10 -16 4 Q-62 3 -68 -34Z',
  );
  for (let j = 0; j < 4; j++)
    shape(
      c,
      j === 2 ? '#2d6762' : '#72392e',
      'M-65 ' +
        (-30 + j * 4) +
        ' Q0 ' +
        (-3 + 6 * j) +
        ' 65 ' +
        (-28 + j * 4) +
        ' Q0 ' +
        (0 + 6 * j) +
        ' -65 ' +
        (-28 + j * 4) +
        'Z',
    );
  line(c, edge, 3, -67, -34, -42, -24, -13, -20, 24, -21, 54, -26, 67, -32);
  for (let i = -47; i <= 48; i += 12) oval(c, '#ffe9a8', i, -12 - i * i * 0.003, 1.3);
  if (stage === 'planks') return;
  // Deckhouse, two tied spars, a turquoise pennant and a gilded prow.
  poly(c, wall, -45, -30, -45, -59, 11, -55, 11, -28);
  poly(c, shade, 11, -28, 11, -55, 30, -60, 30, -34);
  for (let i = -41; i <= 12; i += 17) line(c, plank, 2.5, i, -57, i, -29);
  for (let x = -34; x <= -17; x += 17) {
    poly(c, door.occupied ? '#ffd255' : '#4f4140', x - 5, -48, x + 4, -48, x + 4, -36, x - 5, -36);
    line(c, plank, 1, x, -48, x, -36);
  }
  refugeDoor(c, 0, -29, door.full, door.open);
  if (stage === 'finished') shelterRoof(c, -7, -55, 45);
  else for (let i = -46; i < 11; i += 14) line(c, wood, 2, i, -57, i + 15, -78, i + 28, -60);
  line(c, deep, 3, 35, -30, 35, -90);
  line(c, edge, 1.3, 36, -33, 36, -90);
  shape(c, '#216863', 'M36 -89 Q51 -94 61 -84 L54 -81 L62 -71 Q50 -77 36 -74Z');
  poly(c, '#ffce65', 45, -87, 49, -82, 45, -77, 41, -82);
  line(c, plank, 2, 58, -28, 68, -49, 60, -52);
  oval(c, '#ffe079', 61, -52, 3.1);
}

function highHouse(c: Brush, progress: number, door: Door) {
  const stage = workStage('high_house', progress);
  oval(c, '#654b3f59', 0, 3, 54, 13);
  for (let i = -41; i < 52; i += 21) {
    oval(c, '#887867', i, 5, 6, 3);
    if (stage === 'footings') continue;
    line(c, deep, 6, i, 5, i, -30);
    line(c, wood, 2, i - 1, 4, i - 1, -30);
    if (i < 42) line(c, plank, 3, i, 1, i + 21, -25);
  }
  if (stage === 'footings' || stage === 'posts') return;
  poly(c, deep, -53, -21, 30, -18, 53, -28, 53, -34, -53, -27);
  poly(c, '#f2b970', -53, -27, -34, -39, 53, -34, 30, -23);
  poly(c, wall, -47, -29, -47, -61, 26, -56, 26, -25);
  poly(c, shade, 26, -25, 26, -56, 47, -66, 47, -35);
  for (const i of [-46, -22, 1, 25]) line(c, plank, 3, i, -57, i, -27);
  for (const i of [-35, -12]) {
    poly(c, deep, i - 8, -51, i + 8, -51, i + 8, -36, i - 8, -36);
    poly(c, door.occupied ? '#ffe069' : '#395156', i - 6, -49, i + 6, -49, i + 6, -38, i - 6, -38);
    line(c, plank, 1.7, i, -49, i, -38);
    line(c, plank, 1.4, i - 6, -43, i + 6, -43);
  }
  refugeDoor(c, 13, -26, door.full, door.open);
  for (let i = 0; i < 8; i++) {
    const x = 12 - i * 1.7,
      y = -23 + i * 4;
    line(c, deep, 5, x - 13, y, x + 12, y + 1);
    line(c, edge, 2.1, x - 13, y - 1, x + 12, y);
  }
  for (let i = 0; i < 5; i++) line(c, plank, 1.7, -47 + i * 19, -57, -24 + i * 19, -83, -13 + i * 19, -56);
  if (stage === 'finished') shelterRoof(c, 0, -57, 57);
}
export type Door = { open: boolean; full: boolean; occupied: boolean };
