import { clamp, fbm } from './noise.js';

export interface Terrain {
  size: number;
  elevation: number[]; // 0..1, land elevation normalised above sea level; ocean tiles keep their raw depth in [0,1)
  moisture: number[];
  isLand: Uint8Array;
  seaLevel: number;
}

/** Radial island mask plus layered noise, with an eastern highland and a drier south. */
export function buildTerrain(seed: number, size: number): Terrain {
  const raw: number[] = new Array(size * size);
  const centre = (size - 1) / 2;
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - centre) / half;
      const dy = (y - centre) / half;
      const d = Math.sqrt(dx * dx + dy * dy);
      const mask = clamp(1 - Math.pow(d, 1.6), 0, 1);
      const n = fbm(seed, x / 16, y / 16, 4);
      const east = clamp((x / size - 0.3) / 0.7, 0, 1);
      const south = clamp((y / size - 0.45) / 0.55, 0, 1);
      raw[y * size + x] = mask * (0.38 + 0.3 * n + 1.05 * Math.pow(east, 1.15)) - 0.08 * south * mask;
    }
  }
  // Sea level chosen so the land fraction is 0.55 (inside the 0.45..0.65 contract band).
  const sorted = [...raw].sort((a, b) => a - b);
  const targetLand = 0.55;
  const seaLevel = sorted[Math.floor(sorted.length * (1 - targetLand))]!;

  const isLand = new Uint8Array(size * size);
  const elevation = new Array<number>(size * size).fill(0);
  const moisture = new Array<number>(size * size).fill(0);
  let maxE = seaLevel + 1e-9;
  for (const v of raw) if (v > maxE) maxE = v;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const v = raw[i]!;
      if (v > seaLevel) {
        isLand[i] = 1;
        elevation[i] = clamp((v - seaLevel) / (maxE - seaLevel), 0, 1);
      } else {
        elevation[i] = clamp((seaLevel - v) / (seaLevel + 1e-9), 0, 1);
      }
      const north = 1 - y / size;
      const m = fbm(seed + 7777, x / 12, y / 12, 4) * 0.62 + north * 0.5 - 0.08;
      moisture[i] = clamp(m, 0, 1);
    }
  }
  return { size, elevation, moisture, isLand, seaLevel };
}
