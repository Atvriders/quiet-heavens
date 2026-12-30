import { useContext } from 'react';
import { Village, Portrait } from './Portrait.js';
import type { ThreadView } from '@qh/contracts';
import { when } from './interventions.js';
import { threadLabel, type Mailbox } from './unread.js';

export type Listen = (thread: ThreadView) => void;
export function VoiceInbox({
  box,
  tick,
  listen,
  close,
  back,
}: {
  box: Mailbox;
  tick: number;
  listen: Listen;
  close: () => void;
  back: () => void;
}) {
  const { people } = useContext(Village);
  const threads = box.latest;
  return (
    <aside className="qh-panel qh-inbox" data-testid="voice-inbox" aria-label="Conversations">
      <header className="qh-panel-head">
        <h2>Conversations</h2>
        <button className="qh-small" onClick={close}>
          Close
        </button>
      </header>
      {!threads.length && <p>Nobody has spoken yet.</p>}
      {threads.map((t) => {
        const reply = t.lastReply;
        const who = people.find((p) => p.id === (reply?.humanId ?? t.participants[0]?.id));
        return (
          <button key={t.id} className="qh-letter" onClick={() => listen(t)}>
            {who ? (
              <Portrait person={who} size={36} />
            ) : (
              <span className="qh-letter-seal" aria-hidden="true">
                ✦
              </span>
            )}
            <span className="qh-letter-body">
              <span>
                {box.unread(t.id) && <i className="qh-fresh" aria-label="New" role="img" />}
                <strong>{threadLabel(t)}</strong>
                <small>{when(t.lastMessageTick ?? tick, tick)}</small>
              </span>
              <span>{reply?.text ?? 'Waiting for a reply…'}</span>
            </span>
          </button>
        );
      })}
      <button className="qh-small" onClick={back}>
        Back to the Voice
      </button>
    </aside>
  );
}
