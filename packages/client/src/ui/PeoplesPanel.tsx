import { highestAwareness } from './atlas.js';
import { languageMatrix } from './panels.js';
import { useEffect, useState } from 'react';
import type { PeopleView } from '@qh/contracts';
import { api } from '../api/http.js';

/** P5.8 peoples panel: populations, faith, settlements and the intelligibility matrix. */
export function PeoplesPanel({
  worldId,
  onClose,
  atlas,
}: {
  atlas: () => void;
  worldId: string;
  onClose: () => void;
}) {
  const [peoples, setPeoples] = useState<PeopleView[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<PeopleView[]>(`/worlds/${worldId}/peoples`)
        .then((list) => !cancelled && setPeoples(list))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);

  const cells = languageMatrix(peoples ?? []);
  return (
    <section className="qh-panel wide" data-testid="peoples-panel" aria-label="Peoples">
      <header className="qh-panel-head">
        <h2>Peoples</h2>
        <button className="qh-small" onClick={atlas} data-testid="open-atlas">
          Island atlas
        </button>
        <button type="button" className="qh-small" onClick={onClose} aria-label="Close peoples">
          Close
        </button>
      </header>
      {peoples === null ? (
        <p className="qh-sub">Listening for peoples…</p>
      ) : peoples.length === 0 ? (
        <p className="qh-sub">
          As families settle and build a shared language, their peoples will appear here.
        </p>
      ) : (
        <>
          <ul className="qh-peoples">
            {peoples.map((p) => (
              <li key={p.id} data-testid="people-row" className="qh-people-row">
                <span
                  className="qh-hue-chip"
                  aria-hidden="true"
                  style={{ background: `hsl(${Math.round(p.hue)} 55% 55%)` }}
                />
                <strong>{p.name}</strong> <span className="qh-sub">({p.gloss})</span>
                <span className="qh-people-stats">
                  {p.population} people · faith {Math.round(p.faith)}% · {highestAwareness(p.awareness)}
                  {p.settlements.length > 0 ? ` · ${p.settlements.map((s) => s.name).join(', ')}` : ''}
                  {p.kingdom ? (
                    <span data-testid="people-kingdom">
                      {' '}
                      · kingdom of {p.name} · king {p.kingdom.kingName ?? 'unknown'}
                      {p.kingdom.divineRight ? ' (divine right)' : ''}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {cells.length > 0 ? (
            <>
              <h3>Understanding across tongues</h3>
              <div className="qh-matrix">
                <table className="qh-intelligibility" data-testid="intelligibility-matrix">
                  <thead>
                    <tr>
                      <th scope="col">People</th>
                      {peoples.map((p) => (
                        <th key={p.id} scope="col">
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {peoples.map((p, i) => (
                      <tr key={p.id}>
                        <th scope="row">{p.name}</th>
                        {peoples.map((q, j) => (
                          <td key={q.id}>{cells[i]?.[j]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
