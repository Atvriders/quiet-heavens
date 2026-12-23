import type { HistoricalEventView } from '@qh/contracts';
import { useState, useEffect, useContext } from 'react';
import { api } from '../api/http.js';
import { Village } from './Portrait.js';
import { coveredRects } from './Drawer.js';
import { phrase, sentence } from './words.js';

export function History({
  world,
  inspect,
  visit,
}: {
  world: string;
  inspect: (id: number) => void;
  visit: () => void;
}) {
  const [data, set] = useState<HistoricalEventView[]>();
  const [failed, fail] = useState(false);
  const [filter, search] = useState('');
  const { stage } = useContext(Village);
  useEffect(() => {
    let active = true;
    api
      .get<HistoricalEventView[]>('/worlds/' + world + '/history?limit=200')
      .then((rows) => {
        if (active) set(rows);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [world]);
  const list = data?.filter((e) =>
    [
      e.summary,
      e.cause,
      e.place?.label,
      ...Object.values(e.humanNames ?? {}),
      ...Object.values(e.peopleNames ?? {}),
    ]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <section className="qh-history" data-testid="island-history">
      <label>
        Find a name, place or event
        <input type="search" value={filter} onChange={(e) => search(e.target.value)} />
      </label>
      {!list ? (
        <p role="status">
          {failed
            ? 'Event records are unavailable. The written chronicle is still below.'
            : 'Reading event records…'}
        </p>
      ) : !list.length ? (
        <p>{data?.length ? 'No records match.' : 'No events have been recorded yet.'}</p>
      ) : null}
      {list?.map((e) => {
        const place = e.place;
        return (
          <details key={e.id} data-testid="history-record">
            <summary>
              <small>
                Year {e.year} · {sentence(e.season)} · Day {e.dayOfSeason} ·{' '}
                {{ sim: 'Island', era: 'Passing years', creator: 'Your actions' }[e.source]}
              </small>
              {phrase(e.summary)}
            </summary>
            {e.cause && (
              <p>
                <b>Cause</b> · {phrase(e.cause)}
              </p>
            )}
            {e.humanIds.map((id) => (
              <button key={id} className="qh-small" onClick={() => inspect(id)}>
                {e.humanNames?.[id] ?? 'View person'}
              </button>
            ))}
            {place && stage && (
              <button
                className="qh-small"
                onClick={() => {
                  visit();
                  stage.visit(place.x, place.y, coveredRects());
                }}
              >
                Visit {place.label || 'this place'}
              </button>
            )}
            {e.witnessIds.length > 0 && (
              <p>Seen by {e.witnessIds.map((id) => e.humanNames?.[id] ?? 'someone').join(', ')}</p>
            )}
            {[...new Set([...e.consequences, ...e.beliefEffects, ...e.relationshipEffects])].map((text) => (
              <p key={text}>{phrase(text)}</p>
            ))}
          </details>
        );
      })}
    </section>
  );
}
