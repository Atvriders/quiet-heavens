import { useState, useEffect, useContext } from 'react';
import { calendarAt, type HumanDetail } from '@qh/contracts';
import { api } from '../api/http.js';
import { phrase, sentence } from './words.js';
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
  const traditions = focus?.familyTraditions ?? [];
  const roster = useRoster(
    world,
    [...rows.flat(), ...traditions.flatMap((t) => [t.createdBy ?? null, ...t.passedTo])],
    people,
  );
  const remembered = (id: number) => focus?.family?.find((m) => m.id === id);
  const knownName = (id: number) =>
    (id === focus?.id ? focus.name : roster(id)?.name) ??
    remembered(id)?.name ??
    focus?.relationships.find((r) => r.otherId === id)?.otherName;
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
          {rows.map((row, i) =>
            row.length === 0 && rows.length === 5 && (i === 0 || i === 4) ? null : (
              <div key={i} className="qh-kin-row">
                <small>
                  {
                    ['Grandparents', 'Parents', 'This generation', 'Children', 'Grandchildren'][
                      i + (rows.length === 3 ? 1 : 0)
                    ]
                  }
                </small>
                <div>
                  {row.length === 0 && <span>None recorded</span>}
                  {row.map((id) => {
                    const p = id === target ? focus : roster(id);
                    const record = remembered(id);
                    const name = knownName(id) ?? 'Unknown';
                    const died = record?.deathTick;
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
                        {(id === focus.partnerId || record?.relation === 'partner') && <small>Partner</small>}
                        {record?.relation === 'sibling' && <small>Sibling</small>}
                        {(p?.alive ?? record?.alive) === false && (
                          <small>{died != null ? 'Died in year ' + calendarAt(died).year : 'Died'}</small>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ),
          )}
          <p>Choose a relative to trace their branch.</p>
          {traditions.length > 0 && (
            <section className="qh-inherited" data-testid="traditions">
              <h4>Family traditions</h4>
              {traditions.map((t) => {
                const founder = t.createdBy == null ? null : knownName(t.createdBy);
                const recipients = t.passedTo.map(knownName).filter(Boolean);
                return (
                  <div key={t.id}>
                    <b>{t.discovery ? sentence(phrase(t.discovery)) : phrase(t.label)}</b>
                    <small>
                      {sentence(t.kind)} · Year {calendarAt(t.createdTick).year}
                      {founder ? ' · ' + founder : ''}
                    </small>
                    {recipients.length > 0 && <span>Passed to {recipients.join(', ')}</span>}
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </section>
  );
}
