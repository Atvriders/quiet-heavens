import { line, oval, poly, shape, type Brush } from './paint.js';

const roofs = new Set(['hut', 'high_house', 'lean_to', 'granary', 'temple', 'tomb', 'shrine', 'kiln']);
export function workStage(kind: string, progress: number, great = false) {
  if (progress >= 100) return 'finished';
  if (kind === 'ship' && great)
    return progress < 25 ? 'keel' : progress < 50 ? 'ribs' : progress < 75 ? 'planks' : 'roof';
  if (kind === 'raft' || kind === 'ship' || kind === 'dock') return 'hull';
  if (!roofs.has(kind)) return 'ground';
  if (progress < 20) return 'footings';
  if (progress < 40) return 'posts';
  return progress < 70 ? 'walls' : 'rafters';
}
const loads: Partial<Record<string, string>> = {
  wood: 'logs',
  reeds: 'reeds',
  clay: 'clay',
  flint: 'rock',
  stone: 'rock',
  grain: 'grain',
  basket: 'basket',
  spear: 'spear',
  pot: 'pot',
  fish: 'fish',
  cooked_fish: 'fish',
  stone_knife: 'knife',
};
export function carried(holding?: string | null) {
  return holding ? loads[holding] : undefined;
}
/** Inventory's dominant stack, drawn only when hands are free. */
export function loadInHand(c: Brush, holding: string, x: number, y: number) {
  c.save();
  c.translate(x, y);
  switch (holding) {
    case 'logs':
      for (const d of [-2, 0, 2]) {
        line(c, '#693c2d', 2.6, -7, d - 1, 6, d - 4);
        line(c, '#ce8551', 1.4, -6, d - 1.6, 6, d - 4.5);
        oval(c, '#f3d399', 6, d - 4, 1.1);
      }
      break;
    case 'reeds':
    case 'grain':
      for (let i = -2; i <= 2; i++) {
        line(c, holding === 'grain' ? '#ecbd54' : '#99ba54', 1.25, i, 2, i * 1.9 - 2, -9 + (i % 2));
        oval(c, holding === 'grain' ? '#ffe494' : '#815339', i * 1.9 - 2, -9 + (i % 2), 0.95, 2.3);
      }
      line(c, '#754029', 1.6, -4, -3, 2, -3);
      break;
    case 'clay':
    case 'rock':
      poly(c, holding === 'rock' ? '#59616b' : '#a34728', -5, -3, -1, -8, 3, -7, 5, -2, 2, 0, -4, 0);
      poly(c, holding === 'rock' ? '#c5c7c2' : '#ed924e', -5, -3, -1, -8, 3, -7, 0, -3);
      break;
    case 'basket':
      shape(c, '#d09244', 'M-6 -6H6L4 1H-4Z');
      for (const t of [-5, -3, -1]) line(c, '#774321', 0.8, -5, t, 5, t);
      line(c, '#633e21', 1.15, -5, -6, -2, -10, 2, -10, 5, -6);
      break;
    case 'pot':
      oval(c, '#bb5b32', 0, -4, 5, 5);
      oval(c, '#eb9251', 0, -8, 4, 2);
      oval(c, '#663737', 0, -8, 3, 1);
      break;
    case 'fish':
      oval(c, '#7ab8b7', 0, -3, 5, 2.7);
      poly(c, '#439295', -4, -3, -8, -6, -8, 0);
      oval(c, '#32333c', 3, -3, 0.8);
      break;
    case 'knife':
      poly(c, '#98a4aa', -1, -1, -3, -10, 2, -6, 2, -1);
      break;
    case 'spear':
      line(c, '#684433', 1.8, -2, 7, 4, -22);
      poly(c, '#9fabad', 1, -19, 5, -27, 6, -19);
      break;
  }
  c.restore();
}
