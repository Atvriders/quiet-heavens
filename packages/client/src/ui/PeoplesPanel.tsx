import { useEffect, useState } from 'react';
import type { PeopleView } from '@qh/contracts';
import { api } from '../api/http.js';

/** P5.8 peoples panel: populations, faith, settlements and the intelligibility matrix. */
export function PeoplesPanel({ worldId, onClose }: { worldId: string; onClose: () => void }) {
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

  return (
    <section className="qh-panel wide" data-testid="peoples-panel" aria-label="Peoples">
      <header className="qh-panel-head">
        <h2>Peoples</h2>
        <button type="button" className="qh-small" onClick={onClose} aria-label="Close peoples">
          Close
        </button>
      </header>
      {peoples === null ? (
        <p className="qh-sub">Listening for peoples…</p>
      ) : peoples.length === 0 ? (
        <p className="qh-sub">No peoples yet.</p>
      ) : (
        <>
          <ul className="qh-peoples">
            {peoples.map((p) => (
              <li key={p.id} data-testid="people-row" className="qh-people-row">
                <span
                  className="qh-hue-chip"
                  aria-hidden="true"
                  style={{ background: `hsl(${Math.round(p.hue * 360)} 55% 55%)` }}
                />
                <strong>{p.name}</strong> <span className="qh-sub">({p.gloss})</span>
                <span className="qh-people-stats">
                  {p.population} people · faith {Math.round(p.faith)} · awareness {p.awareness}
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
          <h3>Understanding across tongues</h3>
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
              {peoples.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.name}</th>
                  {peoples.map((q) => {
                    const cell = p.intelligibility.find((c) => c.peopleId === q.id);
                    return <td key={q.id}>{Math.round((cell?.value ?? 0) * 100)}%</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
