import { ACT_LABELS, calendarAt } from '@qh/contracts';
import { WonderPicture } from './WonderPicture.js';
import { useInterventions } from './useInterventions.js';
import { headline, used, history, outcomes, when } from './interventions.js';
interface Props {
  worldId: string;
  revision: number;
  now: number;
  close: () => void;
  person: (id: number) => void;
  visit: (x: number, y: number) => void;
}
export function InterventionsPanel({ worldId, revision, now, close, person, visit }: Props) {
  const {
    data,
    error,
    refresh,
    older,
    loading,
    filter,
    setFilter: set,
  } = useInterventions(worldId, revision);

  const t = data?.tally;
  const unused = t?.acts.filter((a) => !a.count).map((a) => ACT_LABELS[a.act]) ?? [];
  return (
    <section className="qh-panel qh-acts" data-testid="interventions-panel">
      <header className="qh-panel-head">
        <h2>Interventions</h2>
        <button onClick={close} data-testid="interventions-close">
          Close
        </button>
      </header>
      {error && (
        <p role="status">
          {error} <button onClick={refresh}>Try again</button>
        </p>
      )}
      {t && data ? (
        <>
          <div className="qh-total">
            <strong>{t.total.toLocaleString('en-US')}</strong>
            <p>{headline(t.total, t.lastTick, now)}</p>
          </div>
          {used(t.acts).map((a) => (
            <button
              key={a.act}
              data-testid={'tally-' + a.act}
              className="qh-tally"
              aria-pressed={filter === a.act}
              onClick={() => set(filter === a.act ? null : a.act)}
            >
              <WonderPicture id={a.act} />
              <span>
                {ACT_LABELS[a.act]}
                {a.lastTick !== null && <small>Last used {when(a.lastTick, now)}</small>}
              </span>
              <b>{a.count}</b>
            </button>
          ))}
          {t.uncounted > 0 && <p>{t.uncounted} from before version 2.1, whose kind is not known.</p>}
          {unused.length > 0 && <p className="qh-unused">Not used yet: {unused.join(', ')}.</p>}
          {t.total > 0 && <h3>What came of it</h3>}
          {filter && <button onClick={() => set(null)}>Showing {ACT_LABELS[filter]} · Show all</button>}
          {loading && !error && <p role="status">Looking through older entries…</p>}
          <ol>
            {history(data.rows, filter).map((r) => (
              <li key={r.seq}>
                <small>Day {calendarAt(r.tick).dayIndex + 1}</small>
                <strong>{r.summary}</strong>
                {outcomes(r, now).join(' · ')}
                <div>
                  {r.target && <button onClick={() => person(r.target!.id)}>{r.target.name}</button>}
                  {r.place && <button onClick={() => visit(r.place!.x, r.place!.y)}>Show on map</button>}
                </div>
              </li>
            ))}
          </ol>
          {data.more && !loading && (
            <button data-testid="interventions-more" disabled={loading && !error} onClick={older}>
              {loading && !error ? 'Loading…' : 'Show older'}
            </button>
          )}
        </>
      ) : (
        !error && <p>Counting…</p>
      )}
    </section>
  );
}
