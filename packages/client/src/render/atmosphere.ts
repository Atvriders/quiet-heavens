import { cover } from './readability.js';
import type { Calendar, StarView, WeatherNow } from '@qh/contracts';
import { SUNRISE_MINUTE, SUNSET_MINUTE } from '@qh/contracts';
import { MURMUR_INK } from './murmur.js';
import { grad, surface, line, oval, poly, shape, glow, clamp, type XY, type Brush } from './paint.js';

export function sunlight(now: Calendar, weather: WeatherNow) {
  const start = SUNRISE_MINUTE[now.season],
    end = SUNSET_MINUTE[now.season];
  const minutes = now.minuteOfDay;
  const twilight = Math.min(minutes - start, end - minutes);
  const night = weather.dark
    ? 1
    : weather.isNight
      ? clamp(0.54 - twilight / 125, 0.54, 1)
      : clamp(0.09 - twilight / 190, 0, 0.09);
  const warmth = clamp(1 - Math.abs(twilight - 32) / 118);
  const offset = clamp((minutes - 720) / 360, -1, 1);
  const wind = weather.day.wind === 'W' || weather.day.wind === 'S' ? -1 : 1;
  return { night, warmth, offset, wind };
}
export function flame(c: Brush, x: number, y: number, time: number) {
  c.save();
  c.translate(x, y);
  glow(c, 0, -5, 38, '#ffa12bbb');
  c.scale(1, 1 + Math.sin(time * 10) * 0.08);
  shape(c, '#e94e1c', 'M-6 0 Q-11 -4 -6 -13 Q-4 -8 -2 -9 Q-5 -16 1 -23 Q0 -16 6 -11 Q12 -1 3 1 Z');
  shape(c, '#ffbd2b', 'M-4 0 Q-7 -5 0 -16 Q0 -10 4 -7 Q9 0 0 1 Z');
  shape(c, '#fffbd2', 'M-2 0 L-1 -8 L3 0Z');
  for (let i = 0; i < 6; i++) {
    const u = (i / 6 + time * 0.57) % 1;
    oval(c, '#ffdf71', 6 * Math.sin(u * 6 + i), -8 - 32 * u, 0.9 * (1 - u));
  }
  c.restore();
}

export function phantom(c: Brush, x: number, y: number, time: number, gold: boolean) {
  c.save();
  c.translate(x + 4 * Math.sin(time * 2), y - 35 + 3 * Math.cos(time * 1.9));
  glow(c, 0, 0, 40, gold ? '#fff39cb5' : '#7a34ffb0');
  if (gold) {
    for (const s of [1, -1]) {
      c.save();
      c.scale(s, 1);
      for (let i = 0; i < 3; i++) poly(c, '#ffed91', 3, 4, 22 - i * 2, -15 + i * 7, 7, 6 + i * 3);
      c.restore();
    }
    poly(c, '#fff9d3', 0, -16, 5, 0, 0, 15, -5, 0);
    oval(c, '#ffffff', 0, -10, 4);
  } else {
    shape(
      c,
      grad(c, 0, -14, 0, 23, '#21143a', MURMUR_INK.shadow, '#ac79eb15'),
      'M0 -15 Q15 -10 11 4 Q8 12 18 14 Q11 17 4 12 Q-1 12 0 24 Q-8 20 -7 11 Q-18 15 -16 17 C-5 1 -20 0 0 -15',
    );
    poly(c, '#d5baff', 0, -9, 2, -3, 0, 1, -2, -3);
    line(c, '#b388f7', 1.4, -8, 2, -5, 6, 0, 9, 5, 6, 8, 2);
  }
  c.restore();
}

/** Reuse the full-screen washes until the lighting changes. Downsampling
 * only the broad gradients keeps moving weather and the sigil stars sharp. */
export class Sky {
  private wash?: Brush;
  private tint?: Brush;
  private tintKey = '';
  private key = '';
  private haze?: Brush;
  private lit?: Brush;
  private litKey = '';
  private stars?: Brush;
  private starKey = '';
  paint(
    c: Brush,
    w: number,
    h: number,
    weather: WeatherNow,
    cal: Calendar,
    stars: StarView[],
    time: number,
    reduced: boolean,
    lights: XY[],
    zoom: number,
    projection: string,
    water: (x: number, y: number) => boolean,
  ) {
    const { night, warmth, wind } = sunlight(cal, weather);
    const kind = weather.day.sky;
    const storm = kind === 'storm';
    const fill = (color: string | CanvasGradient) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
    };
    const key = [w, h, kind, weather.day.regime, night, warmth].join();
    if (!this.wash || key !== this.key) {
      this.key = key;
      const b = (this.wash = surface(...cover(w, h)));
      b.scale(b.canvas.width / w, b.canvas.height / h);
      const tint = (color: string | CanvasGradient) => {
        b.fillStyle = color;
        b.fillRect(0, 0, w, h);
      };
      if (weather.day.regime === 'dry' || weather.day.regime === 'drought') tint('#e9873220');
      if (kind !== 'clear' && kind !== 'snow') tint(storm ? '#16365c63' : '#4364981b');
      if (warmth > 0) {
        b.globalAlpha = warmth;
        tint(grad(b, 0, 0, w, h, '#ffdc8961', '#ffc5610b', '#fd813832'));
      }
      if (night > 0) {
        b.globalAlpha = night;
        tint(grad(b, 0, 0, 0, h, '#0c163fd9', '#24235b9c', '#101e50b5'));
      }
      b.globalAlpha = 1;
      if (kind === 'fog') tint('#d9e2e052');
      const shade = b.createRadialGradient(w / 2, h / 2, h * 0.28, w / 2, h / 2, Math.hypot(w, h) * 0.55);
      shade.addColorStop(0, '#13234200');
      shade.addColorStop(1, '#13234236');
      tint(shade);
      if (kind === 'clear' || kind === 'cloudy' || kind === 'fog') {
        this.haze = surface(620, 620);
        glow(
          this.haze,
          310,
          310,
          310,
          kind === 'clear' ? '#1d45551e' : kind === 'fog' ? '#f4f6eb66' : '#1d45553d',
        );
      } else this.haze = undefined;
    }
    let tint = this.wash;
    let tintKey = key;
    if (night > 0 && lights.length) {
      // Let the original colour of firelit objects through the night layer.
      if (
        !this.lit ||
        this.lit.canvas.width !== this.wash.canvas.width ||
        this.lit.canvas.height !== this.wash.canvas.height
      )
        this.lit = surface(this.wash.canvas.width, this.wash.canvas.height);
      const next = [key, lights, zoom].join();
      if (next !== this.litKey) {
        this.litKey = next;
        const b = this.lit;
        b.save();
        b.globalCompositeOperation = 'copy';
        b.drawImage(this.wash.canvas, 0, 0);
        b.globalCompositeOperation = 'destination-out';
        b.scale(b.canvas.width / w, b.canvas.height / h);
        const pool = (x: number, y: number, colour: string, edge: string) => {
          const r = zoom * 94,
            g = b.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, colour + 'e0');
          g.addColorStop(0.32, colour + '92');
          g.addColorStop(0.75, edge + '1b');
          g.addColorStop(1, edge + '00');
          b.fillStyle = g;
          b.fillRect(x - r, y - r, r * 2, r * 2);
        };
        for (const [x, y] of lights) pool(x, y, '#ffffff', '#ffffff');
        b.globalCompositeOperation = 'source-over';
        b.globalAlpha = 0.55;
        for (const [x, y] of lights) pool(x, y, '#ffac44', '#e16b39');
        b.restore();
      }
      tint = this.lit;
      tintKey = this.litKey;
    }
    if (!this.tint || this.tintKey !== tintKey) {
      this.tintKey = tintKey;
      this.tint = surface(w, h);
      this.tint.drawImage(tint.canvas, 0, 0, w, h);
    }
    c.drawImage(this.tint.canvas, 0, 0);
    if (this.haze) {
      for (let i = 0; i < (kind === 'fog' ? 9 : 5); i++) {
        const x = ((i * 749 + time * 9 * (weather.day.windStrength + 1)) % (w + 660)) - 330;
        c.drawImage(
          this.haze.canvas,
          Math.round(wind < 0 ? w - x : x) - 310,
          Math.round((0.5 + Math.sin(i * 5.3) * 0.47) * h) - 310,
        );
      }
    }
    if (weather.dark || (weather.isNight && (kind === 'clear' || kind === 'cloudy'))) {
      if (
        !this.stars ||
        this.starKey !== projection ||
        this.stars.canvas.width !== w ||
        this.stars.canvas.height !== h
      ) {
        this.starKey = projection;
        const c = (this.stars = surface(w, h));
        if (weather.dark) sunRing(c, w, h, water);
        for (const s of stars) {
          const x = s.x * w,
            y = s.y * h;
          if (!water(x, y)) continue;
          const size = s.sigil ? 2.05 : 1.08 / (0.8 + s.mag * 0.29);
          if (s.sigil) {
            glow(c, x, y, 11, '#ffe09780');
            poly(
              c,
              '#fff2be',
              x - 4,
              y,
              x - 1,
              y - 1,
              x,
              y - 6,
              x + 1,
              y - 1,
              x + 4,
              y,
              x + 1,
              y + 1,
              x,
              y + 6,
              x - 1,
              y + 1,
            );
          }
          oval(c, s.sigil ? '#fffde7' : '#ddedffb8', x, y, size);
        }
      }
      c.drawImage(this.stars.canvas, 0, 0);
    }
    if (storm || kind === 'rain' || kind === 'snow') {
      const snow = kind === 'snow';
      const drift = wind * (weather.day.windStrength + 1) * (storm ? 3.1 : 1);
      c.beginPath();
      c.strokeStyle = '#dbffff80';
      c.lineWidth = 1;
      for (let i = 0; i < (snow ? 170 : storm ? 540 : 210); i++) {
        const rate = 0.72 + (i % 11) / 18;
        const u = (i * 103.15 + time * drift * rate * (snow ? 12 : 48)) % (w + 44);
        const x = u < 0 ? u + w + 22 : u - 22;
        const y = ((i * 137.7 + time * (snow ? 44 : 515) * rate) % (h + 32)) - 16;
        if (snow) oval(c, '#ffffffd7', x + 7 * Math.sin(i + time), y, rate * 1.8);
        else {
          c.moveTo(x, y);
          c.lineTo(x + drift * rate * 1.75, y + rate * 18);
        }
      }
      if (!snow) c.stroke();
      if (!reduced && storm && weather.lightning && time % 8.4 < 0.18) fill('#eeffff39');
    }
  }
}

/** Decorative clock for an era. Its arc advances only with server progress. */
export function eraArc(fraction: number): XY {
  const a = Math.PI * clamp(fraction);
  return [160 - 126 * Math.cos(a), 86 - 68 * Math.sin(a)];
}

// Find open water inside the visible frame, clear of land on all four sides.
function sunRing(c: Brush, w: number, h: number, water: (x: number, y: number) => boolean) {
  const radius = clamp(Math.min(w, h) * 0.058, 18, 56);
  for (const u of [0.72, 0.28, 0.82, 0.16, 0.57, 0.43, 0.91, 0.08])
    for (const v of [0.28, 0.18, 0.56, 0.69, 0.82, 0.37]) {
      const x = u * w,
        y = v * h;
      if (
        !water(x, y) ||
        ![0, 1, 2, 3, 4, 5, 6, 7].every((i) =>
          water(x + Math.cos((i * Math.PI) / 4) * radius, y + Math.sin((i * Math.PI) / 4) * radius),
        )
      )
        continue;
      glow(c, x, y, radius * 2, '#ffc376b3');
      oval(c, '#ffe0a1', x, y, radius + 2);
      oval(c, '#101b39', x, y, radius);
      c.save();
      c.lineWidth = 1.7;
      c.strokeStyle = '#fff7d5';
      c.beginPath();
      c.arc(x, y, radius + 0.7, 0, Math.PI * 2);
      c.stroke();
      for (let i = 0; i < 10; i++) {
        const len = radius * (0.85 - 0.05 * i),
          u = x + Math.sin(i * 3) * 8;
        c.globalAlpha = 0.7 - i * 0.06;
        line(c, '#ffe1a5', 1.65, u - len, y + radius + i * 4, u + len, y + radius + i * 4);
      }
      c.restore();
      return;
    }
}
