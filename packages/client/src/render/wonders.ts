import type { LightView, SimEvent, StructureView, WonderId } from '@qh/contracts';
import { foot, type Camera } from './camera.js';
import { clamp, grad, glow, line, oval, poly, shape, type Brush, type XY } from './paint.js';

export const sources = {
  rain: 'weather',
  calm: 'weather',
  storm: 'weather',
  dry_spell: 'weather',
  dark_noon: 'weather',
  rainbow: 'weather',
  guiding_light: 'lights',
  spring: 'nodes',
  wonder_tree: 'nodes',
  dry_way: 'river and flood',
  high_water: 'flood',
  low_water: 'flood',
  heal: 'event',
  bless_child: 'event',
  dream: 'event',
  open_eyes: 'event',
  shield: 'human',
  plenty: 'event',
  call_herd: 'event',
  turn_wolves: 'event',
  bless_harvest: 'event',
  lightning: 'event',
  quake: 'event',
} satisfies Record<WonderId, string>;
type Miracle = Pick<Extract<SimEvent, { type: 'miracle' }>, 'kind' | 'x' | 'y' | 'targetId'>;
type Moment = Miracle & { start: number; length: number };

export class Effects {
  private moments: Moment[] = [];
  private lastBolt = -Infinity;
  add(e: Miracle, start: number) {
    if (sources[e.kind] !== 'event') return;
    if (e.kind === 'lightning') {
      if (start - this.lastBolt < 550) return;
      this.lastBolt = start;
    }
    this.moments.push({
      ...e,
      start,
      length: e.kind === 'lightning' ? 1900 : e.kind === 'dream' ? 4000 : 2700,
    });
    if (this.moments.length > 24) this.moments.shift();
  }
  active(now: number, reduced: boolean) {
    this.moments = this.moments.filter((m) => now < m.start + m.length);
    return this.moments.map((m) => ({ ...m, progress: reduced ? 0.52 : clamp((now - m.start) / m.length) }));
  }
  shake(now: number, reduced: boolean): XY {
    if (!reduced) {
      for (const m of this.moments)
        if (m.kind === 'quake') {
          const dt = now - m.start;
          if (dt <= 500) {
            const strength = (1 - dt / 500) * 6;
            return [Math.sin(dt * 0.15) * strength, Math.sin(dt * 0.092) * strength * 0.77];
          }
        }
    }
    return [0, 0];
  }
  paint(
    c: Brush,
    cam: Camera,
    now: number,
    reduced: boolean,
    sites: StructureView[],
    person: (id: number) => XY | undefined,
  ) {
    if (!this.moments.length) return;
    const z = cam.scale;
    for (const m of this.active(now, reduced)) {
      const p = m.progress;
      c.save();
      c.globalAlpha = clamp(4 * (1 - p));
      if (m.kind === 'lightning' && !reduced && p < 0.066) {
        c.fillStyle = 'rgba(245,249,255,' + (1 - p / 0.066) * 0.34 + ')';
        c.fillRect(0, 0, cam.width, cam.height);
      }
      c.translate(cam.x, cam.y);
      c.scale(z, z);
      if (m.x != null && m.y != null) {
        const [x, y] = foot(m.x, m.y);
        c.translate(x, y);
        if (m.kind === 'lightning') {
          glow(c, 0, -9, 95, '#e0edffbf');
          oval(c, '#fff8d9', 0, 0, 17, 5);
          if (reduced || p < 0.66) {
            const top = -(y + cam.y / z) - 60;
            const bolt = [
              0,
              0,
              -19,
              top * 0.14,
              8,
              top * 0.24,
              -16,
              top * 0.32,
              34,
              top * 0.47,
              19,
              top * 0.53,
              85,
              top * 0.78,
              52,
              top,
            ];
            c.lineJoin = 'round';
            line(c, '#3e55c77f', 24, ...bolt);
            line(c, '#8ce9ffbb', 12, ...bolt);
            line(c, '#ffffff', 4, ...bolt);
            line(c, '#fffada', 1.8, -16, top * 0.32, -57, top * 0.48, -48, top * 0.56, -115, top * 0.75);
          }
          for (let i = 0; i < 16; i++)
            oval(c, '#fff398', Math.cos(i * 8) * p * 74, -(Math.sin(i * 2) ** 2) * p * 68, 1.9);
        } else if (m.kind === 'quake') {
          const r = 452 * Math.min(1, 0.3 + p * 1.35);
          for (let i = 0; i < 67; i++) {
            const a = i * 2.4,
              d = r * (0.93 + 0.07 * Math.sin(i * 25));
            const u = Math.cos(a) * d,
              v = Math.sin(a) * d * 0.5;
            oval(c, '#b98c5d82', u, v, 19, 8);
            oval(c, '#f8dfadae', u - 5, v - p * (13 + (i % 16)), 9 + (i % 13), 7 + (i % 9));
            if (i % 4 === 0) line(c, '#78533fb3', 2, u, v, u * 0.85 + 7, v * 0.94, u * 0.8 - 7, v * 0.8);
          }
          line(c, '#604335', 3, -76, -15, -35, 0, -7, -7, 11, 6, 20, -1, 62, 13);
        } else wave(c, 0, 0, m.kind === 'plenty' ? 362 : 85, p);
      } else if (m.kind === 'turn_wolves' || m.kind === 'bless_harvest') {
        const centers = sites.filter((s) =>
          m.kind === 'turn_wolves' ? s.kind === 'hut' : s.kind === 'field',
        );
        const origins = m.kind === 'turn_wolves' ? villageOrigins(centers) : centers;
        for (const s of origins) {
          const [u, v] = foot(s.x, s.y);
          wave(c, u, v, m.kind === 'turn_wolves' ? 386 : 53, p);
        }
        if (!origins.length) wave(c, (cam.width / 2 - cam.x) / z, (cam.height / 2 - cam.y) / z, 350, p);
      } else if (m.targetId !== null) {
        const at = person(m.targetId);
        if (at) personSign(c, m.kind, at, p);
      }
      c.restore();
    }
  }
}

// Space the waves in tiles. The isometric projection halves vertical distances,
// and a wave reaches about 8.5 tiles on either axis before it fades.
export function villageOrigins(huts: Pick<StructureView, 'x' | 'y'>[]) {
  const origins: typeof huts = [];
  for (const hut of huts) {
    if (!origins.some((other) => Math.hypot(hut.x - other.x, hut.y - other.y) < 16)) origins.push(hut);
  }
  return origins;
}

function wave(c: Brush, x: number, y: number, r: number, p: number) {
  for (let i = 0; i < 2; i++) {
    const size = r * clamp(p * 1.3 - i * 0.2);
    if (size < 1) continue;
    c.beginPath();
    c.ellipse(x, y, size, size * 0.5, 0, 0, Math.PI * 2);
    c.strokeStyle = '#ffb1446b';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = '#ffffb9';
    c.lineWidth = 2.4;
    c.stroke();
    for (let j = 0; j < 24; j++)
      oval(
        c,
        '#fff5a7',
        x + size * Math.cos(j * 2.4),
        y + size * 0.5 * Math.sin(j * 2.4) - p * (7 + (j % 5)),
        1.9,
      );
  }
}
function star(c: Brush, x: number, y: number, r: number) {
  poly(
    c,
    '#fffddd',
    x - r,
    y,
    x - r * 0.18,
    y - r * 0.19,
    x,
    y - r * 1.55,
    x + r * 0.18,
    y - r * 0.19,
    x + r,
    y,
    x + r * 0.18,
    y + r * 0.19,
    x,
    y + r * 1.55,
    x - r * 0.18,
    y + r * 0.19,
  );
}
function personSign(c: Brush, kind: WonderId, [x, y]: XY, p: number) {
  c.translate(x, y);
  if (kind === 'heal') {
    glow(c, 0, -24, 46, '#ffc053c9');
    for (let i = 0; i < 9; i++) star(c, Math.sin(i * 1.41) * 16, -((p * 80 + i * 15) % 75), 3.5);
  } else if (kind === 'bless_child') {
    for (const i of [-1, 1]) {
      glow(c, i * 12, -46 - p * 10, 27, i === 1 ? '#ffd45ce8' : '#f7ceffdc');
      star(c, i * 12, -46 - p * 10, 8);
    }
  } else if (kind === 'open_eyes') {
    glow(c, 0, -61, 34, '#b0fdffda');
    shape(c, '#23495b', 'M-17 -62 Q0 -82 17 -62 Q0 -45 -17 -62');
    star(c, 0, -62, 6);
  } else {
    for (let i = 0; i < 3; i++) {
      const u = Math.sin(i + p * 4) * 12,
        v = -37 - i * 16 - p * 13;
      glow(c, u, v, 21, '#a88dffdb');
      star(c, u, v, 3 + i * 1.5);
    }
    shape(c, '#fcf1cf', 'M-7 -99 Q-9 -76 11 -81 C-4 -68 -24 -88 -7 -99');
  }
}

export function shield(c: Brush) {
  oval(c, '#99eaff35', 0, -22, 20, 29);
  c.beginPath();
  c.ellipse(0, -22, 20, 29, 0, 0, Math.PI * 2);
  c.lineWidth = 1.5;
  c.strokeStyle = '#caffffda';
  c.stroke();
  star(c, 13, -44, 4);
}
export function guidingLights(c: Brush, cam: Camera, guides: LightView[], tick: number) {
  for (const g of guides) {
    if (g.untilTick <= tick) continue;
    const { x, y } = cam.project(g.x, g.y);
    const reach = Math.max(65, 112 * cam.scale);
    const v = Math.max(20, y - reach);
    if (v >= y || x < 0 || x > cam.width || y > cam.height + reach) continue;
    c.save();
    c.translate(x, y);
    c.scale(1, 0.45);
    glow(c, 0, 0, Math.max(52, 90 * cam.scale), '#ffe27ee8');
    c.restore();
    poly(
      c,
      grad(c, x, v, x, y, '#fffcd55c', '#ffeb8245', '#ffd36512'),
      x - 3,
      v,
      x + 3,
      v,
      x + 22,
      y,
      x - 22,
      y,
    );
    glow(c, x, v, 44, '#fffba9ed');
    star(c, x, v, 14);
  }
}
export function rainbow(c: Brush, cam: Camera) {
  const { x, y } = cam.project(cam.size * 0.53, cam.size * 0.53);
  const r = cam.size * cam.scale * 18;
  c.save();
  c.translate(x, y);
  c.scale(1, 0.55);
  const bow = c.createRadialGradient(0, 0, r * 0.83, 0, 0, r);
  [
    '#ac85ff00',
    '#9979fa99',
    '#71cffe96',
    '#82f4a595',
    '#fff594c4',
    '#ffb86cb5',
    '#ff726ea8',
    '#ff906000',
  ].forEach((v, i) => bow.addColorStop(i / 7, v));
  c.fillStyle = bow;
  c.beginPath();
  c.arc(0, 0, r, Math.PI, 2 * Math.PI);
  c.fill();
  c.restore();
}
export function gift(c: Brush, kind: 'spring' | 'wonder_tree') {
  if (kind === 'spring') {
    oval(c, '#786344', 0, 0, 25, 12);
    oval(c, '#91f1db', 0, -1, 22, 10);
    oval(c, '#248da6', -2, -1, 16, 7);
    shape(c, '#7ce1ee', 'M6 4 Q10 12 22 9 L32 12 Q18 17 3 9Z');
    for (let j = -2; j <= 2; j++) {
      const x = j * 7;
      oval(c, j % 2 ? '#5d6c64' : '#9ea088', x, -7, 5, 3);
      line(c, '#dffffb', 1.5, x * 0.38, 0, x * 0.4, -9, x * 0.8, -14 + j * j, x, -9);
    }
    line(c, '#d7fff3', 1.6, -12, 0, 3, 2, 13, 0);
  } else {
    shape(c, '#763431', 'M-15 1 Q-1 -9 -7 -34 L-22 -53 L-2 -41 L8 -70 L7 -43 L26 -55 Q-2 -20 13 0Z');
    line(c, '#f3b054', 2, -6, 0, 2, -17, 1, -42);
    for (const [x, y] of [
      [-17, -38],
      [15, -41],
      [-7, -52],
      [6, -66],
      [21, -55],
      [-21, -56],
      [0, -41],
    ] as XY[]) {
      oval(c, '#11453d', x, y, 16, 12);
      oval(c, '#338456', x, y - 5, 15, 11);
      oval(c, '#8bb846', x - 3, y - 9, 11, 6);
      for (let j = -1; j <= 1; j += 2) {
        oval(c, '#ed6029', x + j * 7, y + 2, 3.8);
        oval(c, '#ffdd73', x + j * 7 - 1, y, 2.4);
      }
    }
    star(c, 5, -83, 6);
  }
}
