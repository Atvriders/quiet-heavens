import { useEffect, useRef } from 'react';
import type { Biome, StaticMap } from '@qh/contracts';
import { decodeTiles } from '../render/terrain.js';
import { api } from '../api/http.js';
const palette: Record<Biome, string> = {
  ocean: '#185367',
  shallows: '#4da99e',
  beach: '#f2d18e',
  grass: '#abc465',
  forest: '#538853',
  dense_forest: '#206351',
  scrub: '#d4b764',
  desert: '#d39b59',
  hills: '#839553',
  mountain: '#878583',
  peak: '#fff3da',
  river: '#48b7bf',
  ford: '#92dacc',
  lake: '#388da5',
  marsh: '#749b76',
};
export function WorldThumbnail({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let gone = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      void api
        .get<StaticMap>('/worlds/' + id + '/map')
        .then((map) => {
          const b = canvas.getContext('2d');
          if (!b || gone) return;
          b.fillStyle = palette.ocean;
          b.fillRect(0, 0, 400, 220);
          const r = 197 / map.size;
          for (const t of decodeTiles(map).sort((a, b) => a.sy - b.sy)) {
            const x = 200 + (t.x - t.y) * r,
              y = 10 + (t.x + t.y) * r * 0.5;
            const relief =
              t.biome === 'mountain' || t.biome === 'peak'
                ? 9 * t.elevation
                : t.biome.includes('forest')
                  ? 3
                  : 0;
            b.fillStyle = palette[t.biome];
            b.beginPath();
            b.moveTo(x, y - r / 2 - relief);
            b.lineTo(x + r + 1, y);
            b.lineTo(x, y + r / 2 + 1);
            b.lineTo(x - r - 1, y);
            b.fill();
          }
        })
        .catch(() => undefined);
    });
    observer.observe(canvas);
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, [id]);
  return <canvas aria-hidden="true" className="qh-thumbnail" ref={ref} width={400} height={220} />;
}
