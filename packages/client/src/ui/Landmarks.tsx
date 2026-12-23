import { useEffect, useState } from 'react';
import { type HistoricalEventView, type PinView } from '@qh/contracts';
import { api } from '../api/http.js';
import { phrase, sentence } from './words.js';
import { useNames } from './names.js';
export function Landmarks({
  world,
  pins,
  visit,
}: {
  world: string;
  pins: PinView[];
  visit: (x: number, y: number) => void;
}) {
  const [history, set] = useState<HistoricalEventView[]>([]);
  const name = useNames(
    world,
    pins.map((p) => p.makerId ?? null),
  );
  const hasHistory = pins.some((p) => p.historyEventIds?.length);
  useEffect(() => {
    if (!hasHistory) return;
    let live = true;
    api
      .get<HistoricalEventView[]>('/worlds/' + world + '/history?limit=1000')
      .then((list) => {
        if (live) set(list);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [world, hasHistory]);
  if (!pins.length) return <p>No landmarks have been recorded.</p>;
  return (
    <>
      {pins.map((pin) => {
        const records = history.filter((e) => pin.historyEventIds?.includes(e.id));
        return (
          <article key={pin.kind + '-' + pin.id} data-testid="landmark">
            <h3>{phrase(pin.label)}</h3>
            <p>
              {sentence(pin.kind)} · Year {pin.year}
              {pin.makerId != null ? ' · Made by ' + name(pin.makerId) : ''}
            </p>
            {pin.text && pin.text !== pin.label && <p>{phrase(pin.text)}</p>}
            {pin.condition != null && <p>Condition {Math.round(pin.condition)}%</p>}
            {records.length > 0 && (
              <details className="qh-custom">
                <summary>Related events</summary>
                {records.map((e) => (
                  <p key={e.id}>
                    Year {e.year} · {phrase(e.summary)}
                  </p>
                ))}
              </details>
            )}
            <button className="qh-small" onClick={() => visit(pin.x, pin.y)}>
              Visit landmark
            </button>
          </article>
        );
      })}
    </>
  );
}
