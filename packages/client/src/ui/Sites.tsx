import { useContext, useState } from 'react';
import { calendarAt } from '@qh/contracts';
import { type Site, materialLines, statusOf } from './site.js';
import { Village } from './Portrait.js';
import { buildings, phrase, sentence } from './words.js';

const title = (s: Site) => s.name || sentence(buildings[s.kind as keyof typeof buildings] ?? phrase(s.kind));
export function Sites({
  sites,
  focus,
  visit,
}: {
  sites: readonly Site[];
  focus: number | null;
  visit: (s: Site) => void;
}) {
  const { stage } = useContext(Village);
  const [filter, setFilter] = useState('');
  const match = sites.filter((s) => title(s).toLowerCase().includes(filter.trim().toLowerCase()));
  const current = sites.find((s) => s.id === focus);
  const state = current && stage?.buildingStatus(current.id);
  const rows = current ? materialLines(current) : [];
  if (!sites.length) return <p>The first structure will appear here when someone starts building.</p>;
  return (
    <>
      <p className="qh-hint">
        Choose a structure to visit it. Gold marks work in progress and red marks damage.
      </p>
      {current ? (
        <article data-testid="site-record">
          <h3>{title(current)}</h3>
          <p>
            {statusOf(current)} · Condition {Math.round(current.condition)}%
          </p>
          {current.progress < 100 ? (
            <>
              <label>
                Construction · {Math.floor(current.progress)}%<progress value={current.progress} max={100} />
              </label>
              {current.workDone != null && current.workTotal != null && current.workTotal > 0 && (
                <p>
                  Work {current.workDone} of {current.workTotal}
                </p>
              )}
              {rows.length > 0 && (
                <>
                  <b>Materials delivered</b>
                  {rows.map((r) => (
                    <p key={r.label}>
                      {sentence(r.label)} · {r.delivered} of {r.required}
                    </p>
                  ))}
                </>
              )}
            </>
          ) : (
            state?.builtTick != null && <p>Built in year {calendarAt(state.builtTick).year}</p>
          )}
          {state?.crop != null && (
            <p>{state.crop === 100 ? 'Ready to harvest' : 'Crop growth · ' + state.crop + '%'}</p>
          )}
          {current.kind === 'fire_pit' && state && (
            <p>{state.lit ? 'The fire is burning.' : 'The fire is out.'}</p>
          )}
        </article>
      ) : focus != null ? (
        <p>This structure is no longer here.</p>
      ) : null}
      {sites.length > 6 && (
        <input
          className="qh-candidate-search"
          type="search"
          aria-label="Find a building"
          placeholder="Find a building…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {match
        .slice()
        .sort((a, b) => a.progress - b.progress || a.condition - b.condition || a.id - b.id)
        .map((s) => (
          <button
            className="qh-record"
            key={s.id}
            aria-pressed={s.id === focus}
            data-testid={'site-' + s.id}
            onClick={(e) => {
              visit(s);
              e.currentTarget.closest('.qh-panel')?.scrollTo(0, 0);
            }}
          >
            <b>{title(s)}</b> ·{' '}
            {s.progress < 100 ? Math.floor(s.progress) + '% built' : Math.round(s.condition) + '% condition'}
          </button>
        ))}
    </>
  );
}
