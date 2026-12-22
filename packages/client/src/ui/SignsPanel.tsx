import { SignPicture } from './SignPicture.js';
import { phrase } from './words.js';
import { useEffect, useState } from 'react';
import type { SignObjectView } from '@qh/contracts';
import { api } from '../api/http.js';

/** ext: r3 C-SIGNS: the objects with a history that the Creator may move. */
export function SignsPanel({
  worldId,
  onPick,
  onClose,
}: {
  worldId: string;
  onPick: (object: SignObjectView) => void;
  onClose: () => void;
}) {
  const [objects, setObjects] = useState<SignObjectView[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<SignObjectView[]>(`/worlds/${worldId}/signs`)
        .then((list) => !cancelled && setObjects(list))
        .catch((err: Error) => !cancelled && setError(err.message));
    void load();
    const timer = setInterval(load, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);
  return (
    <section className="qh-panel" data-testid="signs-panel" aria-label="Signs and objects">
      <header className="qh-panel-head">
        <h2>Signs</h2>
        <button
          type="button"
          className="qh-small"
          data-testid="signs-close"
          onClick={onClose}
          aria-label="Close signs"
        >
          Close
        </button>
      </header>
      {objects.length === 0 ? (
        <p className="qh-hint">
          When a stone or object acquires a history, you can place it elsewhere as a sign.
        </p>
      ) : null}
      <ul className="qh-signs-list">
        {objects.map((object) => (
          <li key={`${object.kind}-${object.id}`}>
            <button
              type="button"
              className="qh-small"
              data-testid="sign-object"
              data-sign-kind={object.kind}
              onClick={() => onPick(object)}
            >
              <SignPicture object={object} />
              <span>
                {phrase(object.label)}
                <small>{object.facts.length ? phrase(object.facts[0]!) : 'Read its history'}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {error ? <p className="qh-error">{error}</p> : null}
    </section>
  );
}
