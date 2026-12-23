import { useState, useContext, useEffect } from 'react';
import type { HumanDetail, PeopleView } from '@qh/contracts';
import { api } from '../api/http.js';
import { Village, Portrait } from './Portrait.js';
import { awareness, roles, traits, sentence } from './words.js';
import { alignDays } from './comparison.js';
import type { Point } from './panels.js';

const ink = ['#136055', '#934024'];
type Named = { id: number; name: string };
function OverlayChart({
  names,
  rows,
  metric,
}: {
  names: string[];
  rows: Point[][];
  metric: 'Faith' | 'Population';
}) {
  const [index, select] = useState<number | null>(null);
  const days = alignDays(rows[0] ?? [], rows[1] ?? []);
  const reading = days[index ?? -1] ?? days.at(-1);
  const max =
    metric === 'Faith' ? 100 : rows.reduce((a, line) => line.reduce((b, p) => Math.max(b, p.value), a), 1);
  const height = (v: number) => 94 - (84 * v) / max;
  if (!reading) return <p className="qh-hint">{metric} readings begin at midnight.</p>;
  const value = (v: number | undefined) =>
    v === undefined ? '—' : Math.round(v) + (metric === 'Faith' ? '%' : '');
  return (
    <section className="qh-trend" data-testid="compare-trend">
      <h3>
        {metric} · Day {reading.day + 1}
      </h3>
      <div className="qh-keyline" aria-live="polite">
        {names.map((name, i) => (
          <span key={i} style={{ color: ink[i] }}>
            {name} <b>{value(reading.values[i])}</b>
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 320 120"
        tabIndex={0}
        role="img"
        aria-label={metric + ' history for ' + names.join(' and ')}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          select(
            Math.max(
              0,
              Math.min(days.length - 1, (index ?? days.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1)),
            ),
          );
        }}
        onPointerLeave={() => select(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - box.left) / box.width) * 320;
          select(days.reduce((a, d, i) => (Math.abs(x - d.x) < Math.abs(x - days[a]!.x) ? i : a), 0));
        }}
      >
        <path d="M36 10V94H305M36 10H305M36 52H305" stroke="#b6a688" fill="none" />
        <g fill="#55402c" fontSize="11">
          <text x="31" y="14" textAnchor="end">
            {max}
          </text>
          <text x="31" y="96" textAnchor="end">
            0
          </text>
          <text x="36" y="112">
            Day {days[0]!.day + 1}
          </text>
          {days.length > 1 && (
            <text x="305" y="112" textAnchor="end">
              Day {days.at(-1)!.day + 1}
            </text>
          )}
        </g>
        <path d={'M' + reading.x + ' 10v84'} stroke="#948368" strokeDasharray="2 3" />
        {names.map((_, i) => (
          <g key={i} fill={ink[i]}>
            <path
              stroke={ink[i]}
              fill="none"
              strokeWidth="2.5"
              strokeDasharray={i ? '6 3' : undefined}
              d={days
                .map(({ day, values, x }, j) => {
                  const v = values[i],
                    prev = days[j - 1];
                  if (v === undefined) return '';
                  return (
                    (prev && prev.values[i] !== undefined && prev.day + 1 === day ? 'L' : 'M') +
                    x +
                    ' ' +
                    height(v)
                  );
                })
                .join(' ')}
            />
            {days.map((d, j) => {
              const v = d.values[i];
              if (
                v === undefined ||
                (d !== reading &&
                  days.length > 32 &&
                  days[j - 1]?.values[i] !== undefined &&
                  days[j + 1]?.values[i] !== undefined)
              )
                return null;
              return <circle key={d.day} cx={d.x} cy={height(v)} r={d === reading ? 4 : 2.2} />;
            })}
          </g>
        ))}
      </svg>
    </section>
  );
}
type History = { key: string; faith: Point[][]; population: Point[][]; profiles: HumanDetail[] };
export function Compare({
  world,
  communities,
  selected,
}: {
  world: string;
  communities: boolean;
  selected: number | null;
}) {
  const { people } = useContext(Village);
  const [groups, setGroups] = useState<PeopleView[]>();
  const [choice, setChoice] = useState<(number | null)[]>([communities ? null : selected, null]);
  const [data, setData] = useState<History>();
  const [failed, setFailed] = useState(false);
  const path = '/worlds/' + world;
  useEffect(() => {
    if (!communities) return;
    let active = true;
    api
      .get<PeopleView[]>(path + '/peoples')
      .then((list) => {
        if (active) setGroups(list);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [path, communities]);
  const living = people.filter((p) => p.alive);
  const pool: Named[] = communities ? (groups ?? []) : living;
  const first = pool.find((p) => p.id === choice[0]) ?? pool[0];
  const second = pool.find((p) => p.id === choice[1] && p !== first) ?? pool.find((p) => p !== first);
  const pair = [first, second].filter((p): p is Named => !!p);
  const key = pair.map((p) => p.id).join(',');
  useEffect(() => {
    if (!key) return;
    const ids = key.split(',').map(Number);
    let active = true;
    const fetchMetric = (metric: string) =>
      Promise.all(
        ids.map((id) =>
          api.get<Point[]>(
            path + '/stats/series?metric=' + metric + '&scope=' + (communities ? 'people:' : 'human:') + id,
          ),
        ),
      );
    async function load() {
      try {
        const [faith, population, profiles] = await Promise.all([
          fetchMetric('faith'),
          communities ? fetchMetric('population') : [],
          communities ? [] : Promise.all(ids.map((id) => api.get<HumanDetail>(path + '/humans/' + id))),
        ]);
        if (active) {
          setData({ key, faith, population, profiles });
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      }
    }
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [communities, key, path]);
  if (failed) return <p role="alert">Could not read these records. Reopen Charts to try again.</p>;
  if (communities && !groups) return <p>Finding communities…</p>;
  if (!first) return <p>{communities ? 'No communities have formed yet.' : 'Shape a person to begin.'}</p>;
  return (
    <>
      <div className="qh-pair">
        {pair.map((p, i) => {
          const human = communities ? undefined : living.find((h) => h.id === p.id);
          const group = groups?.find((g) => g.id === p.id);
          const profile = data?.key === key ? data.profiles[i] : undefined;
          const strongest = profile
            ? Object.keys(traits)
                .sort(
                  (a, b) =>
                    profile.traits[b as keyof typeof traits] - profile.traits[a as keyof typeof traits],
                )
                .slice(0, 2)
            : [];
          return (
            <section key={i} style={{ borderTopColor: ink[i] }}>
              {human && <Portrait person={human} size={56} />}
              <select
                aria-label={i ? 'Compare with' : 'First subject'}
                value={p.id}
                onChange={(e) =>
                  setChoice(
                    i ? [first.id, Number(e.target.value)] : [Number(e.target.value), second?.id ?? null],
                  )
                }
              >
                {pool.map((q) => (
                  <option key={q.id} value={q.id} disabled={q.id === pair[1 - i]?.id}>
                    {q.name}
                  </option>
                ))}
              </select>
              {human && (
                <>
                  <b>Age {human.ageYears}</b>
                  <span>{human.roles.map((r) => roles[r]).join(', ') || sentence(human.stage)}</span>
                  <span>Faith {Math.round(human.faith)}%</span>
                  <span>{awareness[human.awareness]}</span>
                  {profile && (
                    <span>{sentence(strongest.map((k) => traits[k as keyof typeof traits]).join(', '))}</span>
                  )}
                </>
              )}
              {group && (
                <>
                  <b>{group.population} people</b>
                  <span>Faith {Math.round(group.faith)}%</span>
                  <span>{group.settlements.map((s) => s.name).join(', ')}</span>
                </>
              )}
            </section>
          );
        })}
      </div>
      {!second && (
        <p className="qh-hint">
          {communities
            ? 'A second people will appear here when one forms.'
            : 'A second person will appear here when they arrive.'}
        </p>
      )}
      {data?.key === key ? (
        <>
          <OverlayChart key={key} metric="Faith" names={pair.map((p) => p.name)} rows={data.faith} />
          {communities && (
            <OverlayChart
              key={'population' + key}
              metric="Population"
              names={pair.map((p) => p.name)}
              rows={data.population}
            />
          )}
        </>
      ) : (
        <p>Reading the days…</p>
      )}
      <p className="qh-hint">
        Each point is a midnight reading. Gaps mark days with no record. Use the arrow keys or point at a day.
      </p>
    </>
  );
}
