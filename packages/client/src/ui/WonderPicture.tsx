import { memo, useLayoutEffect, useRef } from 'react';
import type { InterventionAct, DreamPicture } from '@qh/contracts';

type Motif = InterventionAct | DreamPicture;

// A tiny round landscape. Draw at double resolution so the same illustration
// stays crisp in both the tally and the larger control.
function paint(c: CanvasRenderingContext2D, motif: Motif) {
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 64, 64);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const ink = '#102f43',
    sea = '#25879a',
    light = '#90e8e4',
    white = '#fffae5',
    gold = '#ffca61',
    coral = '#ed7656',
    green = '#90c671';
  function dot(x: number, y: number, r: number, col: string) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  }
  function p(d: string, col: string, width = 0) {
    const path = new Path2D(d);
    if (width) {
      c.lineWidth = width;
      c.strokeStyle = col;
      c.stroke(path);
    } else {
      c.fillStyle = col;
      c.fill(path);
    }
  }
  function star(x: number, y: number, r: number, col = white) {
    c.save();
    c.translate(x, y);
    c.scale(r / 10, r / 10);
    p('M0 -11 Q1 -1 9 0 Q1 1 0 11 Q-1 1 -9 0 Q-1 -1 0 -11', col);
    c.restore();
  }
  function cloud(x: number, y: number, col = white) {
    for (const [dx, dy, r] of [
      [-12, 2, 6],
      [-3, -2, 10],
      [7, 0, 7],
      [14, 3, 5],
    ] as const)
      dot(x + dx, y + dy, r, col);
    c.fillStyle = col;
    c.fillRect(x - 12, y + 1, 26, 7);
  }
  function waves(y: number) {
    c.save();
    c.translate(0, y);
    p('M0 0Q8 5 16 0T32 0T48 0T64 0V65H0Z', sea);
    p('M2 0Q8 5 16 0T32 0T48 0T63 0M15 8Q23 3 31 8T47 8', light, 2.5);
    c.restore();
  }
  function hills() {
    p('M0 51L15 33L26 46L42 25L64 50V64H0', '#4e9480');
    p('M0 54Q29 37 64 50V64H0', green);
  }
  function moon() {
    dot(35, 24, 14, white);
    dot(41, 19, 13, ink);
  }
  function face(x: number, y: number, r: number, col: string) {
    dot(x, y, r, col);
    c.beginPath();
    c.arc(x, y + r * 2.6, r * 1.45, Math.PI, 2 * Math.PI);
    c.fill();
  }
  dot(32, 32, 31, '#c79b59');
  dot(32, 32, 29.5, ink);
  c.save();
  c.beginPath();
  c.arc(32, 32, 28.5, 0, 7);
  c.clip();
  switch (motif) {
    case 'rain':
      cloud(32, 23);
      p('M20 36l-4 8M31 36l-7 14M42 36l-5 11M49 37l-2 5', light, 3.3);
      break;
    case 'calm':
      dot(32, 27, 12, gold);
      p('M9 37h46M17 43h29M26 49h12', light, 2.7);
      break;
    case 'storm':
      cloud(30, 21, '#9baec7');
      p('M14 32h25q12 0 8-8M9 39h33q17 0 10 8M16 46h13q10 0 6 7', white, 3);
      break;
    case 'dry_spell':
      dot(32, 21, 11, gold);
      p('M3 38Q17 31 36 36T63 34V64H0', '#e99856');
      p('M29 34l8 8-9 4 5 14M34 43l-12-2-5 5M32 50l12-3 6 4', ink, 2.5);
      break;
    case 'dark_noon':
      dot(32, 31, 17, '#986741');
      dot(32, 31, 15, gold);
      dot(30, 30, 13, '#081827');
      star(44, 39, 7);
      star(15, 16, 3);
      star(24, 51, 2);
      break;
    case 'guiding_light':
      p('M32 17L21 51H43Z', '#438781');
      hills();
      p('M32 20v28', gold, 2);
      star(32, 21, 14, gold);
      star(32, 21, 7);
      break;
    case 'rainbow':
      ['#f47762', gold, green, light, '#ae9ce8'].forEach((col, i) => {
        c.strokeStyle = col;
        c.lineWidth = 3.7;
        c.beginPath();
        c.arc(32, 41, 25 - i * 3.8, Math.PI, 2 * Math.PI);
        c.stroke();
      });
      waves(45);
      break;
    case 'spring':
      p('M32 10Q13 35 32 35Q51 35 32 10', light);
      p('M25 28l2 3', white, 2);
      p('M30 42C-9 36 21 30 17 39L7 46 18 60H47L60 44 45 37Z', '#3a795e');
      waves(44);
      p('M20 39Q32 47 44 39', white, 2);
      break;
    case 'dry_way':
      waves(21);
      p('M12 62L31 18H33L52 62Z', gold);
      p('M12 61L30 20M34 20L52 61', white, 2);
      break;
    case 'high_water':
      p('M2 60Q19 -4 52 17Q30 19 48 39Q56 45 62 42V64Z', sea);
      p('M4 49Q22 -3 53 18Q30 16 41 35', light, 4);
      p('M13 52Q25 24 32 24', white, 2);
      waves(49);
      break;
    case 'low_water':
      p('M32 12V35M21 25L32 36L43 25', gold, 5);
      waves(44);
      break;
    case 'bless_harvest':
      p('M32 54V15', gold, 2);
      for (let i = 0; i < 3; i++) {
        c.save();
        c.translate(0, i * 9);
        p('M31 30Q17 30 16 17Q30 18 31 30M33 30Q47 30 48 17Q34 18 33 30', gold);
        c.restore();
      }
      p('M32 23Q23 17 32 8Q41 17 32 23', white);
      break;
    case 'plenty':
      p('M16 29Q13 14 30 22Q36 8 49 14Q44 26 35 26', green);
      dot(22, 31, 9, coral);
      dot(42, 30, 8, gold);
      dot(33, 34, 9, '#c893cd');
      p('M10 34Q32 40 54 34L45 51H19Z', '#d79855');
      p('M12 35Q32 41 52 35M18 43Q32 47 46 43', white, 2);
      break;
    case 'wonder_tree':
      hills();
      p('M32 49V27M32 39L19 26M32 34L44 24', '#79432b', 5);
      cloud(32, 24, green);
      dot(20, 29, 4, coral);
      dot(34, 20, 4, gold);
      dot(42, 33, 4, coral);
      dot(29, 34, 4, gold);
      break;
    case 'call_herd':
      p('M26 29Q12 19 20 11M38 29Q52 19 44 11M19 22L11 20M45 22L53 20', gold, 3);
      p('M25 26L11 25Q12 34 23 34L29 50H35L41 34Q52 34 53 25L39 26Z', '#e2a968');
      dot(32, 47, 3, ink);
      dot(27, 34, 2, ink);
      dot(37, 34, 2, ink);
      break;
    case 'turn_wolves':
      p('M19 32L14 14L26 21H38L50 14L45 33L32 47Z', '#aababd');
      p('M21 27L29 30M43 27L35 30', ink, 3);
      dot(32, 40, 3, ink);
      p('M11 51L51 11', coral, 5);
      break;
    case 'lightning':
      p('M33 8H48L35 27H47L20 56L28 35H16Z', gold);
      p('M36 13L24 30H38L28 42', white, 2);
      break;
    case 'quake':
      p('M4 30L18 25L29 27L25 36L33 43L27 62H0M40 22L64 26V63H32L42 41L32 34Z', '#ce9465');
      p('M12 22L25 17M37 13L49 16M15 35L25 32M43 28L54 30', gold, 3);
      break;
    case 'heal':
      p('M32 52Q-2 29 17 17Q25 12 32 22Q44 7 53 22Q61 33 32 52', coral);
      p('M32 24v15M25 31h14', white, 4);
      break;
    case 'bless_child':
      face(24, 25, 8, gold);
      face(43, 34, 5, white);
      star(42, 17, 6, light);
      break;
    case 'open_eyes':
      p('M7 33Q32 6 57 33Q32 60 7 33', white);
      dot(32, 33, 10, sea);
      dot(32, 33, 6, ink);
      dot(35, 30, 3, white);
      p('M32 10v5M17 15l3 4M47 15l-3 4', gold, 2.5);
      break;
    case 'dream':
      moon();
      star(40, 22, 6, gold);
      cloud(30, 44, '#849bce');
      star(23, 39, 5);
      break;
    case 'shield':
      p('M12 17L32 10L52 17Q51 43 32 55Q13 43 12 17', light);
      p('M17 21L32 15V48Q18 38 17 21', sea);
      star(32, 30, 9);
      break;
    case 'herald':
    case 'lost_one':
      face(32, 28, 8, motif === 'herald' ? gold : light);
      p('M19 22Q32 9 45 22', white, 2);
      break;
    case 'herald_idea':
      star(32, 25, 16, gold);
      p('M25 42h14M28 48h8', white, 3);
      break;
    case 'sign':
    case 'sign_place':
      p('M17 51L20 17L37 11L46 20L48 51Z', '#9eb1b8');
      star(33, 31, 12, ink);
      break;
    case 'high_ground':
      hills();
      star(42, 18, 5);
      break;
    case 'rising_water':
      hills();
      waves(36);
      break;
    case 'ship':
      p('M9 35H55L45 48H18ZM17 32L29 18H43L49 32Z', gold);
      waves(49);
      break;
    case 'peace':
      moon();
      hills();
      break;
  }
  c.restore();
}

export const WonderPicture = memo(function WonderPicture({ id }: { id: Motif }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (c) paint(c, id);
  }, [id]);
  return <canvas className="qh-wonder-art" width={128} height={128} ref={ref} aria-hidden="true" />;
});
