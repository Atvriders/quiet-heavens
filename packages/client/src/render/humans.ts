import type { HumanView } from '@qh/contracts';

/** Palette helpers for the procedural figures (no sprites, no assets). */
const SKIN = [0xf2d3b3, 0xe6bb96, 0xcfa07a, 0xa87554, 0x7d5236, 0x5a3a26];
const HAIR = [0x2a1b12, 0x4a2f1c, 0x6b4a2a, 0x9a7742, 0xc9b07a, 0xd8d4cc];

/** Age scale: infants are 0.45 of an adult, elders shrink a little again. */
export function figureScale(h: HumanView): number {
  if (h.stage === 'infant') return 0.45;
  if (h.stage === 'child') return 0.68;
  if (h.stage === 'adolescent') return 0.86;
  if (h.stage === 'elder') return 0.92;
  return 1;
}

export function skinColor(h: HumanView): number {
  return SKIN[h.appearance.skin % SKIN.length] ?? SKIN[0]!;
}

/** Grey for elders, otherwise the inherited hair colour. */
export function hairColor(h: HumanView): number {
  if (h.stage === 'elder') return 0xbfc1c4;
  return HAIR[h.appearance.hair % HAIR.length] ?? HAIR[0]!;
}

export function clothingColor(h: HumanView): number {
  const hue = h.appearance.clothingHue % 360;
  return hslToHex(hue, 0.42, 0.46);
}

const ACTION_GLYPH: Record<string, string> = {
  DRINK: '💧',
  EAT: '🍇',
  SLEEP: 'z',
  REST: 'z',
  WARM: '🔥',
  MAKE_FIRE: '🔥',
  TEND_FIRE: '🔥',
  FORAGE: '🌿',
  GATHER_WOOD: '🪵',
  GATHER_STONE: '🪨',
  GATHER_REEDS: '🌾',
  GATHER_CLAY: '🧱',
  HUNT: '🏹',
  FISH: '🎣',
  COOK: '🍲',
  CRAFT: '🔨',
  BUILD: '🏠',
  REPAIR: '🔧',
  CARE: '🤲',
  TALK: '💬',
  TEACH: '📖',
  PLAY: '✨',
  OBSERVE_SKY: '✦',
  MOVE: '→',
  WANDER: '·',
  EXPLORE: '⌖',
};

export function actionGlyph(action: string | null): string {
  if (!action) return '';
  return ACTION_GLYPH[action] ?? '·';
}

export function hslToHex(h: number, s: number, l: number): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  const to = (v: number) => Math.round((v + m) * 255);
  return (to(r1) << 16) | (to(g1) << 8) | to(b1);
}

/** Whether this person is drawn at full detail (focal/active) or as a dot. */
export function isDetailed(h: HumanView): boolean {
  return h.lod !== 'BACKGROUND' || h.stage !== 'adult';
}
