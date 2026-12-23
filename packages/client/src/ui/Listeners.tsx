import { useContext, useState } from 'react';
import { Village, Portrait } from './Portrait.js';
import { actions, sentence } from './words.js';

export function Listeners({
  ids,
  apply,
  cancel,
}: {
  ids: number[];
  apply: (next: number[]) => void;
  cancel: () => void;
}) {
  const { people } = useContext(Village);
  const [draft, setDraft] = useState(ids);
  const [query, setQuery] = useState('');
  const living = people.filter((p) => p.alive);
  const matches = living.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const stale = draft.some((id) => !living.some((p) => p.id === id));
  return (
    <section className="qh-panel qh-listeners" aria-label="Choose listeners">
      <header className="qh-panel-head">
        <h2>Who can hear you?</h2>
        <button className="qh-small" onClick={cancel}>
          Cancel
        </button>
      </header>
      <p>Choose one person for a private conversation. Everyone in a group hears the same words.</p>
      <input
        type="search"
        aria-label="Find a listener"
        placeholder="Find someone…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="qh-listener-list">
        {matches.map((p) => (
          <label key={p.id}>
            <input
              type="checkbox"
              data-testid={'listen-' + p.id}
              checked={draft.includes(p.id)}
              onChange={(e) =>
                setDraft(e.target.checked ? [...draft, p.id] : draft.filter((id) => id !== p.id))
              }
            />
            <Portrait person={p} size={40} />
            <span>
              <b>{p.name}</b>
              <small>
                Age {p.ageYears} · {p.action ? sentence(actions[p.action]) : 'At ease'}
              </small>
            </span>
          </label>
        ))}
        {!matches.length && <p>No one matches that name.</p>}
      </div>
      {stale && (
        <p role="alert">
          Someone has left this conversation.{' '}
          <button
            className="qh-small"
            onClick={() => setDraft(draft.filter((id) => living.some((p) => p.id === id)))}
          >
            Keep living listeners
          </button>
        </p>
      )}
      <button
        className="qh-primary"
        data-testid="open-conversation"
        disabled={!draft.length || stale}
        onClick={() => apply(draft)}
      >
        {draft.length === 1 ? 'Open private conversation' : 'Open group · ' + draft.length}
      </button>
    </section>
  );
}
