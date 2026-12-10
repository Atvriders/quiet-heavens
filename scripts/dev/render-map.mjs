#!/usr/bin/env node
// Renders a StaticMap to a PNG so a human can look at the generated island.
// Usage: node scripts/dev/render-map.mjs --seed 1 --size M --out evidence/P1.2/seed1.png
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Sim } from '../../packages/sim/dist/sim.js';
import { DEFAULT_WORLD_CONFIG, BIOMES } from '../../packages/contracts/dist/index.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const seed = Number(arg('seed', '1'));
const size = arg('size', 'M');
const out = arg('out', 'evidence/P1.2/seed1.png');

const COLORS = {
  ocean: [16, 34, 64], shallows: [34, 74, 110], beach: [214, 198, 150], grass: [110, 140, 80],
  forest: [64, 104, 64], dense_forest: [40, 78, 48], scrub: [150, 150, 96], desert: [206, 186, 128],
  hills: [140, 130, 100], mountain: [120, 116, 110], peak: [225, 225, 228], river: [70, 120, 170],
  ford: [120, 160, 190], lake: [60, 110, 160], marsh: [90, 120, 90],
};

const sim = Sim.create({ worldId: 'w_render000000', config: { ...DEFAULT_WORLD_CONFIG, seed, size, name: 'render' } });
const map = sim.views.staticMap();
const n = map.size;
const biome = Buffer.from(map.biomes, 'base64');
const elev = Buffer.from(map.elevation, 'base64');
const scales = Math.max(1, Math.floor(512 / n));
const W = n * scales;
const H = n * scales;
const rgb = Buffer.alloc(W * H * 3);
for (let y = 0; y < n; y++) {
  for (let x = 0; x < n; x++) {
    const name = BIOMES[biome[y * n + x]] ?? 'ocean';
    const base = COLORS[name] ?? [0, 0, 0];
    const shade = 0.75 + 0.5 * (elev[y * n + x] / 255);
    const c = base.map((v) => Math.max(0, Math.min(255, Math.round(v * shade))));
    for (let sy = 0; sy < scales; sy++)
      for (let sx = 0; sx < scales; sx++) {
        const i = ((y * scales + sy) * W + (x * scales + sx)) * 3;
        rgb[i] = c[0]; rgb[i + 1] = c[1]; rgb[i + 2] = c[2];
      }
  }
}
// Mark landmarks with gold, fords with white, the meadow with red.
const dot = (px, py, c) => {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = Math.round(px) * scales + dx * scales + Math.floor(scales / 2);
    const y = Math.round(py) * scales + dy * scales + Math.floor(scales / 2);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = (y * W + x) * 3;
    rgb[i] = c[0]; rgb[i + 1] = c[1]; rgb[i + 2] = c[2];
  }
};
for (const l of map.landmarks) dot(l.x, l.y, [255, 215, 90]);
for (const [x, y] of map.fords) dot(x, y, [255, 255, 255]);
dot(map.meadow[0], map.meadow[1], [220, 70, 60]);
for (const [x, y] of map.riverbedSigil) dot(x, y, [255, 160, 200]);

// Minimal PNG encoder.
const crcTable = Array.from({ length: 256 }, (_, n2) => {
  let c = n2;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`wrote ${out} (${W}x${H}), seed ${seed}, ${size}, ${map.landmarks.length} landmarks, ${map.fords.length} fords`);
