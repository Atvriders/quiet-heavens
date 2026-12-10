import { Rng, sigilVertices, SIGILS, type SigilSpec, type StarView } from '@qh/contracts';

/** 600 background stars plus the sigil constellation (magnitude 1, flagged). */
export function makeSky(seed: number, spec: SigilSpec): StarView[] {
  const rng = Rng.fromSeed(seed, 'worldgen|sky');
  const stars: StarView[] = [];
  for (let i = 0; i < 600; i++) {
    stars.push({ x: Math.round(rng.next() * 1e4) / 1e4, y: Math.round(rng.next() * 1e4) / 1e4, mag: 1 + rng.int(0, 5), sigil: false });
  }
  const vertices = sigilVertices(spec);
  const ox = Math.round((0.18 + rng.next() * 0.55) * 1e4) / 1e4;
  const oy = Math.round((0.15 + rng.next() * 0.55) * 1e4) / 1e4;
  const scale = 0.12;
  for (const [cx, cy] of vertices) {
    stars.push({ x: ox + (cx / 4) * scale, y: oy + (cy / 4) * scale, mag: 1, sigil: true });
  }
  return stars;
}

/** Riverbed stones: points every 0.5 grid units along the strokes, mapped into the wide stretch. */
export function riverbedStones(
  spec: SigilSpec,
  stretch: { x0: number; y0: number; x1: number; y1: number },
): Array<[number, number]> {
  const strokes: Array<Array<[number, number]>> =
    spec.kind === 'custom' ? [spec.cells.map(([c, r]) => [c, r] as [number, number])] : SIGILS[spec.id].map((s) => s.map(([c, r]) => [c, r] as [number, number]));
  const pts: Array<[number, number]> = [];
  for (const stroke of strokes) {
    for (let i = 0; i < stroke.length - 1; i++) {
      const [ax, ay] = stroke[i]!;
      const [bx, by] = stroke[i + 1]!;
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.round(len / 0.5));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      }
    }
    const last = stroke[stroke.length - 1]!;
    pts.push([last[0], last[1]]);
  }
  const w = Math.max(1, stretch.x1 - stretch.x0 + 1);
  const h = Math.max(1, stretch.y1 - stretch.y0 + 1);
  return pts.map(
    ([gx, gy]) =>
      [Math.round((stretch.x0 + (gx / 4) * (w - 1)) * 100) / 100, Math.round((stretch.y0 + (gy / 4) * (h - 1)) * 100) / 100] as [
        number,
        number,
      ],
  );
}
