import { useState, useEffect, useContext } from 'react';
import { calendarAt, type HumanDetail } from '@qh/contracts';
import { api } from '../api/http.js';
import { kinRows } from './kin.js';
import { Portrait, Village } from './Portrait.js';
import { useRoster } from './names.js';

export function FamilyTree({
  world,
  origin,
  inspect,
}: {
  world: string;
  origin: HumanDetail;
  inspect: (id: number) => void;
}) {
  const [trail, visit] = useState<number[]>([]);
  const target = trail.at(-1) ?? origin.id;
  const [relative, setRelative] = useState<HumanDetail>();
  const [failed, setFailed] = useState(false);
  const focus = target === origin.id ? origin : relative?.id === target ? relative : undefined;
  const rows = focus ? kinRows(focus) : [];
  const { people } = useContext(Village);
  const roster = useRoster(world, rows.flat(), people);
  useEffect(() => {
    if (target === origin.id) return;
    let gone = false;
    const load = () =>
      api
        .get<HumanDetail>('/worlds/' + world + '/humans/' + target)
        .then((p) => {
          if (!gone) {
            setRelative(p);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!gone) setFailed(true);
        });
    void load();
    const timer = setInterval(load, 8000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [world, target, origin.id]);
  function go(path: number[]) {
    visit(path);
    setFailed(false);
  }
  return (
    <section className="qh-lineage" aria-label="Family tree" data-testid="family-tree">
      <div className="qh-lineage-nav">
        <button className="qh-small" onClick={() => go(trail.slice(0, -1))} disabled={!trail.length}>
          Back
        </button>
        {focus && (
          <button className="qh-small" onClick={() => inspect(target)}>
            View {focus.name}’s card
          </button>
        )}
      </div>
      {!focus ? (
        <p role="status">{failed ? 'This record could not be read.' : 'Finding family…'}</p>
      ) : (
        <>
          <div aria-live="polite">
            <b>{focus.name}</b> ·{' '}
            {focus.alive
              ? 'Age ' + focus.ageYears
              : focus.deathTick != null
                ? 'Died in year ' + calendarAt(focus.deathTick).year
                : 'Died'}
          </div>
          {rows.map((row, i) => (
            <div key={i} className="qh-kin-row">
              <small>{['Parents', 'This generation', 'Children'][i]}</small>
              <div>
                {row.length === 0 && <span>None recorded</span>}
                {row.map((id) => {
                  const p = id === target ? focus : roster(id);
                  const name =
                    p?.name ?? focus.relationships.find((r) => r.otherId === id)?.otherName ?? 'Unknown';
                  return (
                    <button
                      key={id}
                      className="qh-kin"
                      aria-current={id === target}
                      data-testid={'relative-' + id}
                      onClick={() => (id === target ? inspect(target) : go([...trail, id]))}
                    >
                      {p && <Portrait person={p} size={38} />}
                      <b>{name}</b>
                      {id === focus.partnerId && <small>Partner</small>}
                      {p && !p.alive && <small>Died</small>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p>Choose a relative to trace their branch.</p>
        </>
      )}
    </section>
  );
}
