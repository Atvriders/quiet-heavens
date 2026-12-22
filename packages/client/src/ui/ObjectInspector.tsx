import { useContext } from 'react';
import { Village } from './Portrait.js';
import { SignPicture } from './SignPicture.js';
import { phrase } from './words.js';
import { useState } from 'react';
import type { SignObjectView, WorldSummary } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';

/**
 * ext: r3 C-SIGNS: the inspector of one movable thing. "Move this" enters
 * destination mode; a tile click on the map chooses the destination; the
 * confirm button sends POST /worlds/:id/signs.
 */
export function ObjectInspector({
  worldId,
  object,
  world,
  moveMode,
  moveDest,
  onMoveThis,
  onCancelMove,
  onClose,
  onMoved,
}: {
  worldId: string;
  object: SignObjectView;
  world: WorldSummary | null;
  moveMode: boolean;
  moveDest: [number, number] | null;
  onMoveThis: () => void;
  onCancelMove: () => void;
  onClose: () => void;
  onMoved: () => void;
}) {
  const { stage } = useContext(Village);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noWonders = world?.vows.noWonders ?? true;

  async function confirm() {
    if (!moveDest) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/worlds/${worldId}/signs`, {
        objectId: object.id,
        x: moveDest[0],
        y: moveDest[1],
        kind: object.kind,
      });
      onMoved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That sign could not be moved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="qh-inspector" aria-label="Object" data-testid="object-inspector">
      <button className="qh-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <header>
        <SignPicture object={object} />
        <h2 data-testid="object-name">{phrase(object.label)}</h2>
        <button type="button" className="qh-small" onClick={() => stage?.centreOn(object.x, object.y)}>
          Show on the map
        </button>
      </header>
      <section aria-label="Facts and stories">
        <h3>History</h3>
        {object.facts.length > 0 ? (
          <ul className="qh-memories">
            {object.facts.map((fact, i) => (
              <li key={i}>{phrase(fact)}</li>
            ))}
          </ul>
        ) : (
          <p className="qh-sub">It has a story, but no hidden fact is written here.</p>
        )}
      </section>
      {error ? (
        <p className="qh-error" role="alert" data-testid="sign-error">
          {error}
        </p>
      ) : null}
      {!moveMode ? (
        <button
          type="button"
          className="qh-small"
          data-testid="move-this"
          disabled={noWonders}
          title={noWonders ? 'You vowed: no wonders.' : 'Move this sign.'}
          onClick={onMoveThis}
        >
          Move this
        </button>
      ) : (
        <div>
          <p className="qh-hint" data-testid="move-hint">
            Click a tile on land or in the shallows, then confirm.
          </p>
          {moveDest ? (
            <p className="qh-sub" data-testid="move-destination">
              New place selected
            </p>
          ) : null}
          <button
            type="button"
            className="qh-small"
            data-testid="confirm-move"
            disabled={busy || !moveDest}
            onClick={() => void confirm()}
          >
            Confirm move
          </button>{' '}
          <button type="button" className="qh-small" onClick={onCancelMove} disabled={busy}>
            Cancel
          </button>
        </div>
      )}
    </aside>
  );
}
