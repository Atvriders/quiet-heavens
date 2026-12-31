// Prepare the island's low-resolution ground before the first wheel event.
// Only the static map and changes of season or weather cross this boundary.
import type { StaticMap } from '@qh/contracts';
import { groundSize, Landscape, type GroundStyle } from './terrain.js';
import type { Brush } from './paint.js';

let land: Landscape;
self.onmessage = ({ data }: MessageEvent<StaticMap | GroundStyle>) => {
  if ('size' in data) {
    land = new Landscape(data);
    return;
  }
  const { width, height } = groundSize(land.map.size);
  const surface = new OffscreenCanvas(width, height);
  const ctx = surface.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Terrain painting uses the subset common to both 2D context types.
  land.drawOverview(ctx as unknown as Brush, data);
  const image = surface.transferToImageBitmap();
  self.postMessage({ key: data.key, image }, { transfer: [image] });
};
