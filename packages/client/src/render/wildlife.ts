import type { AnimalView } from '@qh/contracts';
import { grad, line, oval, poly, shape, type Brush } from './paint.js';

/** Four independent legs, a hinged neck and different ear/tail silhouettes. */
export function animal(c: Brush, a: AnimalView, time: number, step: number) {
  const deer = a.kind === 'deer',
    wolf = a.kind === 'wolf';
  const coat = deer ? '#c2723e' : wolf ? '#647482' : '#f5e6bf';
  const lit = deer ? '#edab5e' : wolf ? '#99a4a9' : '#fffae1';
  const shade = deer ? '#8d4933' : wolf ? '#394453' : '#b68b66';
  const pale = '#fff0cd';
  const sleep = a.state === 'sleep';
  c.save();
  if (!deer) c.scale(0.86, 0.87);
  if (sleep) c.translate(0, 8);
  if (!sleep)
    for (const side of [-1, 1]) {
      for (const dx of [-1, 1]) {
        const x = dx * 8 + side * 1.7;
        const s = side * dx * step;
        const y = -1 - Math.max(0, s * 4);
        line(c, side === 1 ? shade : coat, 2.4, x, -12, x + dx * 1.4 + s, -6, x + s * 5, y);
        line(c, '#44303a', 2.1, x + s * 5, y, x + s * 5 + 1.5, y);
      }
    }
  c.translate(0, -Math.abs(step) * 1.6);
  if (wolf) shape(c, shade, 'M-9 -17 Q-16 -21 -25 -12 Q-21 -10 -8 -13Z');
  else oval(c, pale, -11, -17, 2.5, 4.3, -0.73);
  oval(c, grad(c, 0, -21, 0, -8, lit, coat, shade), 0, -14.4, 12.7, 6.1);
  oval(c, pale, 0, -10.7, 6.2, 1.6);
  if (deer) for (let i = 0; i < 5; i++) oval(c, pale, -8 + i * 2, -16.4 - (i % 2) * 1.8, 0.63);
  c.translate(8, -15);
  const graze = a.state === 'graze' || a.state === 'drink';
  c.rotate(
    sleep ? -1.15 : graze ? 1.53 + Math.sin(time * 3) * 0.11 : wolf ? 0.65 : 0.09 * Math.sin(time * 2 + a.id),
  );
  poly(c, coat, -3, -1, 1, -12, 6, -11, 4, 3, 1, 5);
  oval(c, coat, 4, -11, 5.2, 4.5);
  oval(c, lit, 8, -10, 4.9, 2.7, 0.2);
  oval(c, '#302431', 12, -9.5, 1.4);
  if (sleep) line(c, '#2a2231', 0.8, 4, -11, 6, -11);
  else oval(c, '#242130', 5.6, -11.6, 0.98, 1.25);
  poly(c, shade, 3, -13, -4, -15, -6, -19, 1, -17);
  poly(c, coat, 4, -15, 7, -19, 7, -13);
  if (deer && a.id % 2 === 0) {
    line(c, '#66472f', 1.2, 2, -14, -1, -20, -1, -25);
    line(c, '#66472f', 1.1, -1, -20, -5, -22, -6, -25);
    line(c, '#66472f', 0.95, -1, -21, 3, -24);
  } else if (!wolf && !deer) {
    line(c, '#776253', 1.6, 3, -15, -1, -20, -4, -21);
    poly(c, pale, 6, -7, 8, 0, 9, -8);
  }
  c.restore();
}
