import { useCallback, useEffect, useState } from 'react';
import type { MessageView, ThreadView } from '@qh/contracts';
import { api } from '../api/http.js';

/**
 * The Voice (C-API threads + C-WS chat): speak to one person, with the option
 * of a commandment and of attaching a hidden fact from the inspector.
 */
export function Voice({
  worldId,
  humanId,
  murmur = false,
  onClose,
}: {
  worldId: string;
  humanId: number | null;
  murmur?: boolean;
  onClose: () => void;
}) {
  const [thread, setThread] = useState<ThreadView | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [text, setText] = useState('');
  const [commandment, setCommandment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Keep the typing line up briefly even when an instant reply lands first.
  const [holdTyping, setHoldTyping] = useState(false);

  const load = useCallback(async () => {
    try {
      const threads = await api.get<ThreadView[]>(`/worlds/${worldId}/threads`);
      const mine = murmur
        ? (threads.find((t) => t.kind === 'murmur') ?? null)
        : (humanId !== null
            ? threads.find((t) => t.participants.some((p) => p.id === humanId))
            : threads[0]) ?? null;
      setThread(mine);
      if (mine) setMessages(await api.get<MessageView[]>(`/worlds/${worldId}/threads/${mine.id}/messages`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [worldId, humanId, murmur]);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh while something is pending, so the typing line comes and goes.
  useEffect(() => {
    if (!thread) return;
    const timer = setInterval(() => void load(), 700);
    return () => clearInterval(timer);
  }, [thread, load]);

  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setHoldTyping(true);
    setError(null);
    try {
      let target = thread;
      if (!target) {
        target = murmur
          ? await api.post<ThreadView>(`/worlds/${worldId}/threads`, { murmur: true })
          : await api.post<ThreadView>(`/worlds/${worldId}/threads`, { humanIds: humanId !== null ? [humanId] : [] });
        setThread(target);
      }
      await api.post<MessageView>(`/worlds/${worldId}/threads/${target.id}/messages`, {
        text: text.trim(),
        kind: commandment ? 'commandment' : 'speech',
      });
      setText('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      window.setTimeout(() => setHoldTyping(false), 900);
    }
  };

  const pending = thread?.pending ?? 0;

  return (
    <aside className="qh-panel qh-voice" data-testid="voice-drawer" aria-label="The Voice">
      <header className="qh-panel-head">
        <h2>{murmur ? 'The Murmur' : 'The Voice'}</h2>
        <button type="button" className="qh-small" onClick={onClose} data-testid="voice-close">
          Close
        </button>
      </header>
      <div className="qh-voice-messages" data-testid="voice-messages">
        {messages.length === 0 ? <p className="qh-hint">Nothing said yet.</p> : null}
        {messages.map((m) => (
          <p
            key={m.id}
            data-testid="voice-message"
            className={m.author.kind === 'creator' ? 'qh-voice-mine' : 'qh-voice-theirs'}
          >
            <strong>{m.author.kind === 'creator' ? 'You' : m.author.kind === 'human' ? m.author.name : 'Murmur'}:</strong>{' '}
            {m.text}
            {m.author.kind === 'human' && m.native ? (
              <em className="qh-native" data-testid="voice-native"> ({m.native})</em>
            ) : null}
          </p>
        ))}
        {pending > 0 || holdTyping ? (
          <p className="qh-voice-typing" data-testid="voice-typing">
            {thread?.kind === 'murmur'
              ? 'the Murmur is answering…'
              : `${thread?.participants.map((p) => p.name).join(', ')} ${pending === 1 ? 'is' : 'are'} answering…`}
          </p>
        ) : null}
      </div>
      <label className="qh-check">
        <input
          type="checkbox"
          checked={commandment}
          onChange={(e) => setCommandment(e.target.checked)}
          data-testid="voice-commandment"
        />
        As a commandment
      </label>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        data-testid="voice-text"
        rows={2}
        placeholder="Speak, and it will be heard."
        aria-label="Speak to them"
      />
      <button type="button" onClick={() => void send()} disabled={busy} data-testid="voice-send">
        Send
      </button>
      {error ? (
        <p className="qh-error" data-testid="voice-error">
          {error}
        </p>
      ) : null}
    </aside>
  );
}
