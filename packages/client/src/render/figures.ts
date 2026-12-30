import { carried, loadInHand } from './work.js';
import type { HumanView } from '@qh/contracts';
import { figureScale, hairColor, skinColor } from './humans.js';
import { grad, hex, line, mix, oval, poly, shape, type Brush } from './paint.js';

export interface Pose {
  time: number;
  stride: number;
  speaking: boolean;
  prayer: boolean;
  mood?: number;
  hue?: number;
  ill?: boolean;
  pregnant?: boolean;
  servant?: boolean;
  holding?: string | null;
}

const ink = '#302335';
const brass = '#ffcf6c';
const linen = '#fff0c4';
const leather = '#754333';

export function garb(h: HumanView, hue?: number) {
  const a = h.appearance.clothingHue;
  const value = hue === undefined ? a : hue + ((h.id * 41) % 37) - 18;
  return (l: number) => 'hsl(' + value + ' 54% ' + l + '%)';
}

/** Head centred on (0,0) for reuse in portraits. The near ear and eyebrow
 * are larger so a face has a direction even at village scale. */
export function face(c: Brush, h: HumanView, pose: Pose, closed: boolean) {
  const skin = hex(skinColor(h)),
    hair = hex(hairColor(h));
  const shadow = mix(skin, '#9e3822', 0.32),
    light = mix(skin, '#ffdfad', 0.32);
  const dark = mix(hair, '#28172c', 0.35),
    sheen = mix(hair, '#ffce98', 0.25);
  const style = h.appearance.hairStyle % 6;
  const talking = pose.speaking,
    down = (pose.mood ?? 60) < 35 || pose.ill || h.action === 'MOURN';
  const blink = closed || (pose.time + h.id * 1.317) % 3.95 > 3.8;
  if (style === 1 || style === 4) {
    oval(c, dark, -5, -8, 5.6, 5);
    oval(c, hair, -6, -9, 4.7, 3.6);
    oval(c, sheen, -7, -10, 2, 0.8, -0.4);
    line(c, brass, 1.2, -9, -7, -4, -9);
  }
  oval(c, dark, -0.7, -0.6, 10, 10.5);
  shape(
    c,
    grad(c, -4, -5, 4, 11, light, skin, shadow),
    'M-8 -2 Q-8 -9 2 -9 Q9 -9 9 0 Q9 2 10 4 Q10 9 3 10 Q-6 10 -8 3Z',
  );
  oval(c, shadow, -7.9, 3.2, 2.55, 2.9);
  oval(c, light, -8.4, 2.6, 2, 2.4);
  oval(c, shadow, -8, 2.8, 1, 1.3);
  if (style % 2 === 1 || h.roles.includes('messenger')) oval(c, brass, -8.4, 5, 0.8, 1.15);
  const brows = mix(dark, ink, 0.24);
  for (const [x, b] of [
    [0, 1],
    [7, -1],
  ] as const) {
    const wide = x === 0 ? 1 : 0.8;
    if (blink) {
      line(c, brows, 0.73, x - 1.5, 2.1, x, 2.6, x + 1.3, 2.1);
    } else {
      oval(c, ink, x, 1.68, 1.05 * wide, 1.58);
      oval(c, '#ffffff', x + 0.28, 1, 0.36 * wide, 0.46);
    }
    line(
      c,
      brows,
      0.88,
      x - 1.7 * wide,
      -1.4 + (down ? b * 0.6 : 0),
      x,
      -2 - (talking ? 0.6 : 0),
      x + 1.5 * wide,
      -1.67 - (down ? b * 0.6 : 0),
    );
    oval(c, '#d45b413d', x - 1.2, 4.35, 1.9, 0.89);
  }
  poly(c, shadow, 3.7, 2, 5, 4.15, 3.2, 4.4);
  if (h.stage === 'elder' && h.sex === 'M') {
    shape(c, hair, 'M-6 4 L-1 7 L3 5 L9 6 Q8 11 4 14 Q-4 12 -6 4');
    shape(c, sheen, 'M-6 4 L-1 7 L1 11 Q-3 10 -6 4');
  }
  if (talking) {
    oval(c, '#692d38', 3.4, 6.5, 1.7, 1.02 + 0.55 * Math.sin(pose.time * 22));
    oval(c, '#ff9386', 3.5, 6.96, 1.05, 0.4);
  } else line(c, '#713c35', 0.76, 1.5, down ? 7.1 : 6.1, 3.4, down ? 6.3 : 6.87, 5, down ? 6.9 : 6.2);
  shape(c, hair, 'M-9 2 Q-13 -5 -6 -10 Q2 -14 9 -7 L10 -3 Q5 -4 3 -7 Q0 -3 -5 -2 L-6 3Z');
  if (style === 0 || style === 3) {
    shape(c, hair, 'M-8 -2 Q-11 -7 -12 -9 Q-9 -8 -6 -8 Q3 -16 10 -9 Q7 -6 4 -6 Q0 -3 -8 -2');
    shape(c, sheen, 'M-7 -6 Q-2 -12 6 -10 Q1 -10 -7 -6');
  } else if (style === 2 || style === 5) {
    for (let i = 0; i < 6; i++) {
      const x = -8 + 3 * i,
        y = -9 + Math.pow(x * 0.21, 2);
      oval(c, hair, x, y, 3.65, 3.2);
      oval(c, sheen, x - 0.6, y - 1.45, 1.5, 0.67, -0.5);
    }
  } else {
    shape(c, sheen, 'M-9 -3 Q-8 -9 0 -10 Q-5 -8 -9 -3');
    line(c, sheen, 0.66, -5, -6, -2, -8);
  }
  if (h.roles.includes('king')) {
    poly(c, '#de882b', -7, -8, -9, -15, -3, -12, 0, -17, 3, -12, 9, -15, 7, -8);
    line(c, brass, 1.8, -7, -9, 7, -9);
    oval(c, '#73dbd8', 0, -11, 1.25, 1.7);
  } else if (h.roles.includes('priest') || h.roles.includes('prophet')) {
    line(c, linen, 2.6, -8, -5, -1, -7, 8, -6);
    oval(c, brass, 3, -6.2, 1.35);
  }
}

const seated = new Set(['SIT', 'REST', 'SIT_BY_WATER', 'WARM', 'MOURN', 'CARE', 'LOOK_REFLECTION']);
const working = new Set([
  'BUILD',
  'REPAIR',
  'CARVE',
  'BREAK',
  'DIG',
  'MAKE_FIRE',
  'TEND_FIRE',
  'BURY',
  'CRAFT',
  'GATHER_WOOD',
  'GATHER_STONE',
  'BURN',
]);
const gathering = new Set([
  'FORAGE',
  'HARVEST',
  'GATHER_REEDS',
  'GATHER_CLAY',
  'TEND',
  'PLANT',
  'INSPECT',
  'MARK_DOOR',
]);
const combat = new Set(['FIGHT', 'DEFEND', 'THROW_STONE', 'INCITE', 'JOIN_MOB']);
const reading = new Set(['WRITE', 'COPY', 'READ', 'CHECK_COPY']);
const praying = new Set(['PRAY', 'WORSHIP', 'OFFER']);
const speaking = new Set(['TALK', 'TEACH', 'PREACH', 'TELL_STORY', 'PROPHESY']);

export function figure(c: Brush, h: HumanView, pose: Pose) {
  const action = h.action ?? '';
  const t = pose.time,
    step = pose.stride;
  const walking = Math.abs(step) > 0;
  const arguing = action === 'ARGUE';
  const talk = arguing || pose.speaking || speaking.has(action);
  const prayer = pose.prayer || praying.has(action);
  const sleep = action === 'SLEEP' && !talk && !prayer;
  const drink = action === 'DRINK',
    eat = action === 'EAT';
  const sit = !walking && (seated.has(action) || drink || prayer);
  const work = working.has(action) && !walking;
  const reach = gathering.has(action) && !walking;
  const fight = combat.has(action),
    read = reading.has(action);
  const breath = Math.sin(2.9 * t + h.id) * 0.5;
  const lift = Math.sin(t * 4.4 + h.id);
  const skin = hex(skinColor(h)),
    hair = hex(hairColor(h)),
    cloth = garb(h, pose.hue);
  const shadow = mix(skin, leather, 0.45);
  const dress = h.sex === 'F' || h.roles.includes('priest');
  const scale = figureScale(h);
  c.save();
  c.scale(scale, scale);
  if (sleep) {
    c.translate(-17, -6);
    c.rotate(1.44);
    c.scale(0.8, 1);
  }
  if (pose.ill && !sleep) c.rotate(0.15);
  const play = action === 'PLAY' && !walking;
  const fishing = action === 'FISH' && !walking;
  const hop = play ? Math.max(0, 1 - (((t * 1.25 + h.id) % 1) * 3 - 1.5) ** 2) : 0;
  const bob = walking ? -2.2 * Math.abs(step) : breath;
  if (hop) c.translate(0, -hop * 4);
  // Boots and bent knees, two separate strides.
  for (const sign of [1, -1]) {
    const x = sign * (3.3 + step * 5.6),
      y = Math.min(0, -step * sign * 3.5);
    if (sit) line(c, cloth(27), 4.5, -4, 0, 6, 0, 2, -7);
    else {
      line(c, sign === 1 ? '#49353b' : '#533943', 3.9, sign * 3, -10 + bob, x, y - 1.7);
      line(c, '#3a2b32', 3.1, x, y - 1.1, x + 2.6, y - 0.8);
      line(c, '#a9653a', 1.25, x - 1.2, y - 3.8, x + 1.4, y - 3.6);
    }
  }
  c.translate(0, (sit ? 6 : 0) + bob);
  c.rotate(work ? 0.18 + lift * 0.19 : reach ? 0.46 + lift * 0.12 : drink ? 0.24 : walking ? 0.09 : 0);
  if (h.sex === 'F' || h.appearance.hairStyle === 3) {
    shape(c, hair, 'M-9 -33 Q-9 -23 -14 -15 Q-11 -10 -5 -15 L0 -30 Z');
    line(c, brass, 1.3, -12, -18, -8, -17);
  }
  if (h.roles.includes('messenger') || h.roles.includes('king')) {
    shape(c, '#a03739', 'M-6 -21 Q-8 -11 -16 -6 Q-7 -3 0 -8 L0 -21Z');
    line(c, brass, 1, -14, -6, -7, -6);
  }
  let handX = -7 - 5 * step,
    handY = -9;
  if (play) {
    handX = -10 - hop * 3;
    handY = -13 - lift * 5;
  } else if (fishing || action === 'HERD' || action === 'HUNT') {
    handX = 6 + lift * 1.5;
    handY = -15 + lift * 1.3;
  } else if (work) {
    handX = 14 + 2.5 * lift;
    handY = -19 + 7 * lift;
  } else if (reach) {
    handX = 9;
    handY = -7 + 3 * lift;
  } else if (drink || eat) {
    handX = 8;
    handY = -19 + 4 * lift;
  } else if (prayer) {
    handX = 7;
    handY = -19;
  } else if (arguing) {
    // Both palms up. The near hand stays by the face, never lunging forward.
    handX = -12 + lift * 1.5;
    handY = -24 + lift * 3;
  } else if (fight) {
    handX = 10 + lift * 5;
    handY = -17;
  } else if (read) {
    handX = 7;
    handY = -14;
  } else if (sleep || sit) {
    handX = 5;
    handY = -10;
  } else if (talk) {
    handX = -10;
    handY = -17 + lift * 3;
  }
  line(
    c,
    shadow,
    3.9,
    5,
    -19,
    8,
    -14,
    arguing ? 13 : prayer || read ? 7 : play ? 13 : 9 + step * 4,
    arguing ? -21 - lift * 3 : prayer ? -19 : read ? -14 : play ? -17 + lift * 4 : -10,
  );
  const bottom = dress ? -3 : -7;
  poly(c, cloth(28), -6, -21, 5, -21, 8, bottom, 1, bottom + 1, -9, bottom);
  poly(c, cloth(47), -6, -21, 4, -21, 5, bottom, 0, bottom + 1, -9, bottom, -6, -14);
  poly(c, cloth(58), -6, -20, -2, -20, -6, bottom, -8, bottom);
  line(c, linen, 1.25, -8, bottom - 1, 0, bottom, 7, bottom - 1);
  if (pose.pregnant) {
    oval(c, cloth(43), 4, -11, 6.5, 6);
    oval(c, cloth(58), 6, -12, 3, 3.4);
  }
  line(c, leather, 2.25, -6, -13, 6, -13);
  line(c, linen, 2.4, -5, -20, 1, -17, 6, -21);
  oval(c, brass, 1, -16.7, 1.3);
  poly(c, '#c97d37', 0, -14.4, 3, -14.4, 3, -11.7, 0, -11.7);
  c.save();
  if (!pose.servant) {
    if (h.roles.includes('farmer') || h.roles.includes('carver')) {
      poly(c, h.roles.includes('farmer') ? '#784e34' : '#88493b', -4, -14, 4, -14, 5, -5, -5, -5);
      line(c, '#dab373', 0.85, -4, -10, 4, -10);
    } else if (h.roles.includes('healer')) {
      line(c, '#fff8d7', 3, 4, -20, -5, -10);
      oval(c, '#5e8c5c', 0, -15, 1.4, 2.6, 0.8);
    } else if (h.roles.includes('hunter') || h.roles.includes('ferryman')) {
      line(c, leather, 2, 4, -20, -5, -11);
      oval(c, h.roles.includes('hunter') ? '#743929' : '#316779', -5, -11, 3.7, 3.2);
      oval(c, brass, -5, -12, 0.85);
    }
  }
  if (pose.servant) {
    line(c, '#453a54', 4, -4, -20, 4, -9);
    line(c, '#d5c8ae', 1, -5, -20, 3, -9);
  }
  c.translate(0, -30 + breath + (pose.ill ? 2 : 0));
  c.rotate(
    prayer || action === 'OBSERVE_SKY'
      ? -0.23
      : read || action === 'MOURN'
        ? 0.21
        : talk
          ? 0.09 * lift
          : -0.04,
  );
  if (h.stage === 'child' || h.stage === 'infant') c.scale(1.12, 1.12);
  face(c, h, { ...pose, speaking: talk }, sleep || prayer || action === 'MOURN');
  if (pose.ill) {
    line(c, '#f0e5d0', 2.6, -8, -3, 1, -4, 9, -3);
    oval(c, '#c77563', 6, -3, 1.2);
  }
  c.restore();
  if (work) {
    line(c, leather, 1.8, handX - 1, handY + 4, handX + 3, handY - 8);
    poly(
      c,
      '#525c62',
      handX - 1,
      handY - 10,
      handX + 8,
      handY - 7,
      handX + 7,
      handY - 4,
      handX - 2,
      handY - 7,
    );
  } else if (read) {
    poly(c, '#a25535', 4, -11, 14, -11, 18, -20, 8, -20);
    for (let i = 0; i < 3; i++) line(c, '#eeae6b', 0.8, 8, -14 - 2 * i, 13, -14 - 2 * i);
  } else if (drink || eat) {
    oval(c, eat ? '#cc5233' : '#96614d', handX + 1, handY - 1.6, 2.6, 2.2);
    oval(c, eat ? '#9cc34d' : '#8de0f0', handX + 1, handY - 3, 2.3, 0.7);
  } else if (fishing) {
    const tipX = 21 + 3 * Math.sin(t * 1.7),
      tipY = -29 + lift * 3;
    line(c, leather, 1.5, handX - 4, handY + 3, handX, handY, tipX, tipY);
    line(c, '#fffcdd', 0.65, tipX, tipY, 23, -3 + Math.sin(t * 3));
    oval(c, '#eb8155', 23, -3 + Math.sin(t * 3), 1.3);
  } else if (action === 'HUNT' || action === 'HERD') {
    if (pose.holding === 'spear') loadInHand(c, 'spear', handX, handY);
    else if (pose.holding === 'stone_knife') loadInHand(c, 'knife', handX, handY);
    else if (action === 'HERD')
      line(c, leather, 1.6, handX - 1, -2, handX, handY, handX + 2, -32, handX + 5, -33, handX + 6, -30);
  } else if (action === 'HARVEST' && !walking) {
    loadInHand(c, 'grain', handX, handY);
  }
  line(c, skin, 3.7, -6, -18, Math.min(-5, handX - 1), -12, handX, handY);
  line(c, cloth(54), 5.1, -6, -18, -6, -15);
  oval(c, skin, handX, handY, 2.05);
  if (arguing) {
    line(c, skin, 1.7, handX - 2, handY - 3, handX, handY, handX + 2, handY - 2);
    line(c, skin, 2, 12, -24 - lift * 3, 13, -21 - lift * 3, 16, -23 - lift * 3);
    // Angular raised voices, distinct from the soft breath of an ordinary chat.
    const retort = [8, -41, 13, -47, 15, -42, 21, -46];
    line(c, '#ffe7b4', 4.5, ...retort);
    line(c, '#682732', 2.4, ...retort);
    line(c, '#9f3e26', 2, 11, -35, 17, -36 + lift);
  } else if (action === 'FIGHT') {
    const burst = lift * 1.5;
    poly(
      c,
      '#952f24',
      8,
      -19,
      13,
      -22,
      13,
      -28 - burst,
      17,
      -24,
      22,
      -27,
      19,
      -21,
      23,
      -17,
      16,
      -18,
      14,
      -14,
      13,
      -18,
    );
    line(c, '#ffe3a2', 2, 12, -20, 16, -21, 18, -23);
  } else if (action === 'TALK') {
    oval(c, '#fffae8', 11, -38 + lift, 2.5);
    oval(c, '#fffae8', 15, -42 + lift, 1.75);
  }
  const item = carried(pose.holding);
  if (
    item &&
    (walking || action === 'MOVE') &&
    !prayer &&
    !fight &&
    !read &&
    !sleep &&
    action !== 'HUNT' &&
    action !== 'HERD'
  )
    loadInHand(c, item, handX, handY);
  c.restore();
}

/** Same face and cloth as the map, cropped to the shoulders. */
export function portrait(c: Brush, h: HumanView, hue?: number, mood?: number, ill?: boolean) {
  const cloth = garb(h, hue);
  c.fillStyle = grad(c, 0, 0, 25, 40, '#17394a', '#398487');
  c.fillRect(0, 0, 40, 40);
  oval(c, '#f4ce7740', 23, 14, 16);
  c.translate(20, 18);
  oval(c, cloth(32), 0, 22, 17, 13);
  oval(c, cloth(55), -2, 22, 14, 12);
  line(c, linen, 1.6, -9, 11, 0, 17, 9, 11);
  oval(c, brass, 0, 17, 2);
  if (h.stage === 'infant' || h.stage === 'child') c.scale(1.14, 1.14);
  face(
    c,
    h,
    { time: 1 - ((h.id * 1.317) % 3.95), stride: 0, speaking: false, prayer: false, hue, mood, ill },
    !h.alive || h.action === 'SLEEP',
  );
}
