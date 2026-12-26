import { conversation } from './audience.js';
import { Listeners } from './Listeners.js';
import { Portrait, Village } from './Portrait.js';
import { coveredRects } from './Drawer.js';
import { actions, sentence } from './words.js';
import { useContext, useLayoutEffect, useCallback, useEffect, useRef, useState } from 'react';
import { MESSAGE_MAX, type MessageView, type ThreadView } from '@qh/contracts';
import { api } from '../api/http.js';
import { replyTypingDelayMs } from './typingDelay.js';

interface VoiceProps {
  audience?: number[];
  worldId: string;
  humanId: number | null;
  messenger?: number | null;
  murmur?: boolean;
  typingDelay?: boolean;
  onClose: () => void;
}

export function Voice(props: VoiceProps) {
  const [ids, setIds] = useState<number[]>(
    () => props.audience ?? (props.humanId === null || props.murmur ? [] : [props.humanId]),
  );
  // Keep drafts, commandment mode and replies inside one audience.
  return <Conversation key={ids.join(',')} {...props} ids={ids} choose={setIds} />;
}

function Conversation({
  worldId,
  ids,
  choose,
  messenger,
  murmur = false,
  typingDelay = true,
  onClose,
}: VoiceProps & { ids: number[]; choose: (ids: number[]) => void }) {
  const { people, stage } = useContext(Village);
  const [editing, setEditing] = useState(false);
  const listeners = ids.map((id) => people.find((p) => p.id === id));
  const human = listeners[0];
  const shared = ids.length > 1;
  const restricted = messenger !== undefined && (shared || messenger === null || messenger !== human?.id);
  const reason = murmur
    ? null
    : restricted
      ? 'Only your chosen messenger can hear you.'
      : !ids.length
        ? 'Shape someone first.'
        : listeners.some((p) => !p?.alive)
          ? 'A listener is no longer here. Choose who should hear you.'
          : null;
  const history = useRef<HTMLDivElement>(null);
  const heroId = human?.id;
  useLayoutEffect(() => {
    if (editing || !stage || heroId == null) return;
    const frame = () => stage.frameSpeaker(heroId, coveredRects());
    frame();
    const observer = new ResizeObserver(frame);
    for (const el of document.querySelectorAll('.qh-world,.qh-dock,.qh-drawer,.qh-inspector,.qh-timebar'))
      observer.observe(el);
    return () => {
      observer.disconnect();
      stage.frameSpeaker(null);
    };
  }, [stage, heroId, editing]);
  const [thread, setThread] = useState<ThreadView | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [text, setText] = useState('');
  const [commandment, setCommandment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Keep the typing line up briefly even when an instant reply lands first.
  const [holdTyping, setHoldTyping] = useState(false);
  // C-ECO pacing: hold a newly arrived human reply back for 1.2–4 s (scaled by
  // its length) while the typing indicator shows, when typingDelay is on.
  const [now, setNow] = useState(() => Date.now());
  const currentThreadId = useRef<number | null>(null);
  const knownIds = useRef<Set<number>>(new Set());
  const revealAt = useRef<Map<number, number>>(new Map());
  const delayNewReplies = useRef(false);
  const lastSendAt = useRef<number | null>(null);
  const isHumanReply = (m: MessageView): boolean => m.author.kind === 'human' && m.kind === 'reply';
  const revealTimeFor = (text: string): number => {
    const base = lastSendAt.current ?? Date.now();
    return Math.max(Date.now(), base + replyTypingDelayMs(text));
  };

  const load = useCallback(async () => {
    try {
      const threads = await api.get<ThreadView[]>(`/worlds/${worldId}/threads`);
      const mine = conversation(threads, ids, murmur) ?? null;
      setThread(mine);
      if (!mine) {
        setMessages([]);
        return;
      }
      const list = await api.get<MessageView[]>(`/worlds/${worldId}/threads/${mine.id}/messages`);
      const threadChanged = currentThreadId.current !== mine.id;
      if (threadChanged) {
        currentThreadId.current = mine.id;
        knownIds.current = new Set();
        revealAt.current = new Map();
        const delayHistory = delayNewReplies.current;
        for (const m of list) {
          knownIds.current.add(m.id);
          if (delayHistory && isHumanReply(m) && typingDelay) {
            revealAt.current.set(m.id, revealTimeFor(m.text));
            lastSendAt.current = null;
          }
        }
        delayNewReplies.current = false;
      } else {
        delayNewReplies.current = false;
        for (const m of list) {
          if (knownIds.current.has(m.id)) continue;
          knownIds.current.add(m.id);
          if (isHumanReply(m) && typingDelay) {
            revealAt.current.set(m.id, revealTimeFor(m.text));
            lastSendAt.current = null;
          }
        }
      }
      setMessages(list);
    } catch (err) {
      setError(
        (err as Error).message.replace(
          /Human [0-9]+ cannot hear you.*/i,
          'This conversation has closed. Check your listeners and vows.',
        ),
      );
    }
  }, [worldId, ids, murmur, typingDelay]);

  useEffect(() => {
    void load();
  }, [load]);

  // P8.6: if the setting arrives after the panel opened, release any reply
  // that was held under the default-on value immediately.
  useEffect(() => {
    if (!typingDelay) {
      revealAt.current.clear();
      setNow(Date.now());
    }
  }, [typingDelay]);

  // Refresh while something is pending, so the typing line comes and goes.
  // A pending reply polls faster so its reveal time lands close to the send
  // time plus the configured typing delay.
  useEffect(() => {
    if (!thread) return;
    const timer = setInterval(() => void load(), (thread.pending ?? 0) > 0 ? 250 : 700);
    return () => clearInterval(timer);
  }, [thread, load]);

  const send = async (line = text) => {
    if (!line.trim() || busy || reason) return;
    setBusy(true);
    setHoldTyping(true);
    setError(null);
    delayNewReplies.current = true;
    lastSendAt.current = Date.now();
    try {
      let target = thread;
      if (!target) {
        target = murmur
          ? await api.post<ThreadView>(`/worlds/${worldId}/threads`, { murmur: true })
          : await api.post<ThreadView>(`/worlds/${worldId}/threads`, {
              humanIds: ids,
            });
        setThread(target);
      }
      await api.post<MessageView>(`/worlds/${worldId}/threads/${target.id}/messages`, {
        text: line.trim(),
        kind: commandment ? 'commandment' : 'speech',
      });
      setText('');
      await load();
    } catch (err) {
      setError(
        (err as Error).message.replace(
          /Human [0-9]+ cannot hear you.*/i,
          'This conversation has closed. Check your listeners and vows.',
        ),
      );
    } finally {
      setBusy(false);
      window.setTimeout(() => setHoldTyping(false), 900);
    }
  };

  const pending = thread?.pending ?? 0;
  const visibleMessages = messages.filter(
    (m) => !(isHumanReply(m) && (revealAt.current.get(m.id) ?? 0) > now),
  );
  const delaying = messages.some((m) => isHumanReply(m) && (revealAt.current.get(m.id) ?? 0) > now);

  useEffect(() => {
    if (pending === 0 && !holdTyping && !delaying) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [pending, holdTyping, delaying]);

  useLayoutEffect(() => {
    const el = history.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibleMessages.length, pending, delaying, holdTyping]);
  if (editing)
    return (
      <Listeners
        ids={ids}
        apply={(next) => {
          choose(next);
          setEditing(false);
        }}
        cancel={() => setEditing(false)}
      />
    );
  return (
    <aside
      className="qh-panel qh-voice"
      data-murmur={murmur}
      data-testid="voice-drawer"
      aria-label="The Voice"
    >
      <header className="qh-panel-head">
        {shared ? (
          <div className="qh-group-heading">
            <h2>Group · {ids.length}</h2>
            <div className="qh-voices">
              {listeners.map((p, i) =>
                p ? (
                  <span key={p.id}>
                    <Portrait person={p} size={28} />
                    {p.name}
                  </span>
                ) : (
                  <span key={ids[i]}>Absent</span>
                ),
              )}
            </div>
          </div>
        ) : human ? (
          <div className="qh-identity">
            <Portrait person={human} size={52} />
            <div>
              <h2>{human.name}</h2>
              <p>{human.action ? sentence(actions[human.action]) : 'At ease'}</p>
            </div>
          </div>
        ) : (
          <h2>{murmur ? 'The Murmur' : 'The Voice'}</h2>
        )}
        <div className="qh-audience-buttons">
          {!murmur && messenger === undefined && people.some((p) => p.alive) && (
            <button
              className="qh-small"
              data-testid="choose-listeners"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              {shared ? 'Listeners' : 'Group'}
            </button>
          )}
          <button type="button" className="qh-small" onClick={onClose} data-testid="voice-close">
            Close
          </button>
        </div>
      </header>
      <div ref={history} aria-live="polite" className="qh-voice-messages" data-testid="voice-messages">
        {!visibleMessages.length &&
          !pending &&
          !busy &&
          !delaying &&
          !holdTyping &&
          (reason ? (
            <p>{reason}</p>
          ) : human && !shared && !commandment ? (
            <div className="qh-suggestions">
              <p>Ask {human.name} a question or write your own.</p>
              {[
                'What is your name?',
                'How are you?',
                'What are you doing?',
                'Are you hungry?',
                'Where are you?',
                'What do you need?',
                'What are you afraid of?',
              ].map((line) => (
                <button type="button" key={line} onClick={() => void send(line)}>
                  {line}
                </button>
              ))}
            </div>
          ) : (
            <p>
              {murmur
                ? 'Speak into the quiet to hear the Murmur.'
                : commandment
                  ? 'Give a commandment in your own words.'
                  : 'Everyone above will hear you. What would you like to say?'}
            </p>
          ))}
        {visibleMessages.map((m) => (
          <p
            key={m.id}
            data-testid="voice-message"
            className={m.author.kind === 'creator' ? 'qh-voice-mine' : 'qh-voice-theirs'}
          >
            <strong>
              {m.author.kind === 'creator' ? 'You' : m.author.kind === 'human' ? m.author.name : 'Murmur'}:
            </strong>{' '}
            {m.text}
            {m.author.kind === 'human' && m.native ? (
              <em className="qh-native" data-testid="voice-native">
                {' '}
                {m.native.startsWith('(') ? m.native : `(${m.native})`}
              </em>
            ) : null}
          </p>
        ))}
        {pending > 0 || holdTyping || delaying ? (
          <p className="qh-voice-typing" data-testid="voice-typing">
            {murmur
              ? 'The Murmur is stirring…'
              : shared
                ? 'Waiting for the group…'
                : (human?.name ?? thread?.participants[0]?.name ?? 'Someone') + ' is thinking…'}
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
        disabled={!!reason}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MESSAGE_MAX}
        data-testid="voice-text"
        rows={3}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
        placeholder="Speak, and it will be heard."
        aria-label="Speak to them"
      />
      <button
        type="button"
        onClick={() => void send()}
        disabled={busy || !text.trim() || !!reason}
        data-testid="voice-send"
      >
        Send
      </button>
      {reason && messages.length > 0 && <p role="status">{reason}</p>}
      {error ? (
        <p className="qh-error" data-testid="voice-error">
          {error}
        </p>
      ) : null}
    </aside>
  );
}
