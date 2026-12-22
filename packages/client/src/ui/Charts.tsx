import { useEffect, useState } from 'react';
import { api } from '../api/http.js';

interface Point {
  dayIndex: number;
  value: number;
}

function coords(points: Point[], width = 240, height = 60): Array<[number, number]> {
  if (points.length === 0) return [];
  const maxDay = Math.max(1, points[points.length - 1]!.dayIndex);
  const maxValue = Math.max(1, ...points.map((p) => p.value));
  return points.map((p) => [
    (p.dayIndex / maxDay) * (width - 4) + 2,
    height - 2 - (p.value / maxValue) * (height - 4),
  ]);
}

function line(points: Point[], width = 240, height = 60): string {
  if (points.length === 0) return '';
  const maxDay = Math.max(1, points[points.length - 1]!.dayIndex);
  const maxValue = Math.max(1, ...points.map((p) => p.value));
  return points
    .map((p, i) => {
      const x = (p.dayIndex / maxDay) * (width - 4) + 2;
      const y = height - 2 - (p.value / maxValue) * (height - 4);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** C-API stats: faith and awareness over the days that have passed. */
export function Charts({
  worldId,
  humanId,
  onClose,
}: {
  onClose: () => void;
  worldId: string;
  humanId: number | null;
}) {
  const [worldFaith, setWorldFaith] = useState<Point[]>([]);
  const [humanFaith, setHumanFaith] = useState<Point[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const w = await api.get<Point[]>(`/worlds/${worldId}/stats/series?metric=faith&scope=world`);
        if (cancelled) return;
        setWorldFaith(w);
        if (humanId !== null) {
          const h = await api.get<Point[]>(
            `/worlds/${worldId}/stats/series?metric=faith&scope=human:${humanId}`,
          );
          if (!cancelled) setHumanFaith(h);
        } else {
          setHumanFaith([]);
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId, humanId]);

  return (
    <section className="qh-panel" data-testid="charts-panel" aria-label="Charts">
      <header className="qh-panel-head">
        <h2>Faith</h2>
        <button type="button" className="qh-small" onClick={onClose}>
          Close
        </button>
      </header>
      <svg viewBox="0 0 240 60" width="240" height="60" role="img" aria-label="World faith over time">
        <path
          d={line(worldFaith)}
          fill="none"
          stroke="var(--qh-accent, #c9a227)"
          strokeWidth="1.5"
          data-testid="faith-line"
        />
        {coords(worldFaith).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={2} fill="var(--qh-accent, #c9a227)" data-testid="faith-point" />
        ))}
      </svg>
      {humanId !== null ? (
        <svg
          viewBox="0 0 240 60"
          width="240"
          height="60"
          role="img"
          aria-label="This person's faith over time"
        >
          <path
            d={line(humanFaith)}
            fill="none"
            stroke="#7aa2f7"
            strokeWidth="1.5"
            data-testid="human-faith-line"
          />
        </svg>
      ) : null}
      {worldFaith.length === 0 ? <p className="qh-hint">No day has closed yet.</p> : null}
      {error ? <p className="qh-error">{error}</p> : null}
    </section>
  );
}
