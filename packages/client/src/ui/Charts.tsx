import { marks } from './interventions.js';
import { useInterventions } from './useInterventions.js';
import { Compare } from './Compare.js';
import { useEffect, useState } from 'react';
import { api } from '../api/http.js';
import { plot, type Point } from './panels.js';
import { useNames } from './names.js';
import { awareness } from './words.js';

const metrics = ['faith', 'awareness', 'population'] as const;
type Metric = (typeof metrics)[number];
const labels = { faith: 'Faith', awareness: 'Awareness', population: 'Population' };
const colours = { faith: '#256156', awareness: '#86467a', population: '#93551d' };

function Trend({
  points,
  metric,
  personal,
  acts,
}: {
  acts: Map<number, string>;
  points: Point[];
  metric: Metric;
  personal: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const end = points.at(-1);
  const max =
    metric === 'population'
      ? points.reduce((v, p) => Math.max(v, p.value), 1)
      : personal && metric === 'awareness'
        ? 3
        : 100;
  const path = plot(points, max);
  const p = points[hover ?? -1] ?? end;
  const value = (n: number) =>
    personal && metric === 'awareness' ? awareness[n] : Math.round(n) + (metric === 'population' ? '' : '%');
  const colour = colours[metric],
    label = personal && metric === 'population' ? 'Recorded presence' : labels[metric];
  return (
    <section className="qh-trend">
      <h3>{label}</h3>
      {p ? (
        <p data-testid={metric === 'faith' && !personal && !path.length ? 'faith-point' : undefined}>
          Day {p.dayIndex + 1} · <b>{value(p.value)}</b>
          {metric === 'faith' && acts.has(p.dayIndex) && ' · ' + acts.get(p.dayIndex)}
        </p>
      ) : null}
      {!path.length ? (
        <p className="qh-sub">
          {p ? 'The next day will show the first change.' : 'The first reading comes at midnight.'}
        </p>
      ) : (
        <svg
          viewBox="0 0 320 120"
          role="img"
          aria-label={label + ' over ' + path.length + ' days'}
          tabIndex={0}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect(),
              x = ((e.clientX - box.left) * 320) / box.width;
            let closest = 0;
            for (const [i, dot] of path.entries())
              if (Math.abs(dot.x - x) < Math.abs(path[closest]!.x - x)) closest = i;
            setHover(closest);
          }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              setHover((i) =>
                Math.max(
                  0,
                  Math.min(path.length - 1, (i ?? path.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1)),
                ),
              );
            }
          }}
        >
          <path d="M36 10V94H305M36 10H305M36 52H305" stroke="#af9d77" fill="none" strokeWidth=".8" />
          <g fill="#5a462d" fontSize="11">
            <text x="31" y="14" textAnchor="end">
              {max}
            </text>
            <text x="31" y="97" textAnchor="end">
              0
            </text>
            <text x="36" y="111">
              Day {points[0]!.dayIndex + 1}
            </text>
            <text x="305" y="111" textAnchor="end">
              Day {end!.dayIndex + 1}
            </text>
          </g>
          <path
            d={path.map((dot, i) => (i ? 'L' : 'M') + dot.x.toFixed(1) + ' ' + dot.y.toFixed(1)).join(' ')}
            fill="none"
            strokeWidth="2.4"
            stroke={colour}
            data-testid={(personal ? 'human-' : '') + metric + '-line'}
          />
          {path.map((dot, i) =>
            i === hover || i === path.length - 1 || path.length < 32 ? (
              <circle
                key={i}
                cx={dot.x}
                cy={dot.y}
                r={i === hover ? 4 : 2.7}
                fill={colour}
                data-testid={(personal ? 'human-' : '') + metric + '-point'}
              />
            ) : null,
          )}
          {metric === 'faith' &&
            path.map((dot, i) => {
              const title = acts.get(points[i]!.dayIndex);
              return title ? (
                <circle key={'act' + i} cx={dot.x} cy={dot.y} r={3.4} stroke="#603f16" fill="#ffce66">
                  <title>{title}</title>
                </circle>
              ) : null;
            })}
        </svg>
      )}
    </section>
  );
}
export function Charts({
  worldId,
  humanId,
  revision,
  onClose,
}: {
  worldId: string;
  revision: number;
  humanId: number | null;
  onClose: () => void;
}) {
  const { data } = useInterventions(worldId, revision, true);
  const acts = marks(data?.rows ?? []);
  const [tab, choose] = useState<'world' | 'person' | 'pair' | 'peoples'>('world');
  const personal = tab === 'person',
    comparing = tab === 'pair' || tab === 'peoples';
  const scope = personal && humanId !== null ? 'human:' + humanId : 'world';
  const name = useNames(worldId, [humanId]);
  const [series, setSeries] = useState<{ scope: string; rows: Point[][] }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (comparing) return;
    let gone = false;
    const load = async () => {
      try {
        const rows = await Promise.all(
          metrics.map((metric) =>
            api.get<Point[]>('/worlds/' + worldId + '/stats/series?metric=' + metric + '&scope=' + scope),
          ),
        );
        if (!gone) {
          setSeries({ scope, rows });
          setError(false);
        }
      } catch {
        if (!gone) setError(true);
      }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [worldId, scope, comparing]);
  return (
    <section className="qh-panel" data-testid="charts-panel" aria-label="Charts">
      <header className="qh-panel-head">
        <h2>Charts</h2>
        <button type="button" className="qh-small" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="qh-scopes">
        <button aria-pressed={tab === 'world'} onClick={() => choose('world')}>
          World
        </button>
        {humanId != null && (
          <button aria-pressed={personal} onClick={() => choose('person')}>
            {name(humanId)}
          </button>
        )}
        <button data-testid="compare-people" aria-pressed={tab === 'pair'} onClick={() => choose('pair')}>
          Compare
        </button>
        <button
          data-testid="compare-peoples"
          aria-pressed={tab === 'peoples'}
          onClick={() => choose('peoples')}
        >
          Peoples
        </button>
      </div>
      {comparing ? (
        <Compare key={tab} world={worldId} communities={tab === 'peoples'} selected={humanId} />
      ) : (
        <>
          <p className="qh-hint">
            A reading at each midnight. Point to the line or use the arrow keys to read a day.
          </p>
          {error ? (
            <p>Could not read the history. Trying again shortly.</p>
          ) : series?.scope === scope ? (
            metrics.map((metric, i) => (
              <Trend
                acts={acts}
                key={scope + metric}
                metric={metric}
                personal={scope !== 'world'}
                points={series.rows[i]!}
              />
            ))
          ) : (
            <p>Reading the days…</p>
          )}
        </>
      )}
    </section>
  );
}
