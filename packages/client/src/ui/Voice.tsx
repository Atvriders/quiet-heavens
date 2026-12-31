import type { Mailbox } from './unread.js';
import { suggestions, errandText, openItems } from './talk.js';
import { conversation } from './audience.js';
import { Listeners } from './Listeners.js';
import { Portrait, Village } from './Portrait.js';
import { coveredRects } from './Drawer.js';
import { actions, sentence } from './words.js';
import { memo, useMemo, useContext, useLayoutEffect, useCallback, useEffect, useRef, useState } from 'react';
import { MESSAGE_MAX, type TalkView, type MessageView, type ThreadView } from '@qh/contracts';
import { api } from '../api/http.js';
import { replyTypingDelayMs } from './typingDelay.js';

interface VoiceProps {
  box: Mailbox;
  list: () => void;
  tick: number;
  skipping: boolean;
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
  box,
  list,
  worldId,
  tick,
  skipping,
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
  const reason = skipping
    ? 'Wait for the years to pass.'
    : murmur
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
  const draft = useRef('');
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

  const [loaded, setLoaded] = useState(false);
  const [talk, setTalk] = useState<TalkView | null>(null);
  const [expanded, setExpanded] = useState(false);
  // Mobile browsers often shrink only the visual viewport when the keyboard opens.
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const view = window.visualViewport,
      drawer = panel.current?.parentElement;
    if (!view || !drawer) return;
    const fit = () => {
      const raised = view.scale === 1 && view.height + 100 < innerHeight;
      drawer.toggleAttribute('data-keyboard', raised);
      drawer.style.setProperty('--visible-top', view.offsetTop + 'px');
      drawer.style.setProperty('--visible-height', view.height + 'px');
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      drawer.removeAttribute('data-keyboard');
      drawer.style.removeProperty('--visible-top');
      drawer.style.removeProperty('--visible-height');
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, [editing]);
  const generation = useRef(0);
  const load = useCallback(async () => {
    try {
      const request = ++generation.current;
      if (!box.ready) return;
      const threads = [...box.threads.values()];
      if (request !== generation.current) return;
      const mine = conversation(threads, ids, murmur) ?? null;
      setThread(mine);
      if (!mine) {
        setLoaded(true);
        setMessages([]);
        return;
      }
      const list = await api.get<MessageView[]>(`/worlds/${worldId}/threads/${mine.id}/messages`);
      if (request !== generation.current) return;
      setThread({ ...mine, pending: list.filter((m) => m.status === 'pending').length });
      setLoaded(true);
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
  }, [worldId, ids, murmur, typingDelay, box]);

  useEffect(() => {
    void load();
  }, [load, box.revision]);

  // P8.6: if the setting arrives after the panel opened, release any reply
  // that was held under the default-on value immediately.
  useEffect(() => {
    if (!typingDelay) {
      revealAt.current.clear();
      setNow(Date.now());
    }
  }, [typingDelay]);

  const active = editing ? undefined : thread?.id;
  useLayoutEffect(() => {
    if (active == null) return;
    box.open(active);
    return () => box.close(active);
  }, [active, box]);

  const send = async (line: string) => {
    if (!line.trim() || busy || reason) return;
    generation.current++;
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
        box.threads.set(target.id, target);
        setThread(target);
      }
      await api.post<MessageView>(`/worlds/${worldId}/threads/${target.id}/messages`, {
        text: line.trim(),
        kind: commandment ? 'commandment' : 'speech',
      });
      await load();
      return true;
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
  // Only the next reveal can change what is visible. A quiet thread needs no clock.
  const { visibleMessages, nextReply } = useMemo(() => {
    let nextReply = Infinity;
    const visibleMessages = messages.filter((m) => {
      const at = typingDelay ? revealAt.current.get(m.id) : undefined;
      if (at === undefined || at <= now) return true;
      nextReply = Math.min(nextReply, at);
      return false;
    });
    return { visibleMessages, nextReply };
  }, [messages, now, typingDelay]);
  const delaying = Number.isFinite(nextReply);
  useEffect(() => {
    if (!delaying) return;
    const timer = window.setTimeout(
      () => setNow(Math.max(nextReply, Date.now())),
      Math.max(0, nextReply - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [nextReply, delaying]);

  const thinking = busy || holdTyping || delaying || pending > 0;
  const privateTalk =
    !shared && !murmur && messenger === undefined && !reason && !commandment && !editing && !!human?.alive;
  const latest = visibleMessages.at(-1)?.id;
  const shown = visibleMessages.filter((m) => m.author.kind !== 'creator').at(-1)?.id;
  useLayoutEffect(() => {
    if (active != null && shown != null) box.shown(active, shown);
  }, [active, box, shown]);
  // Never use the server's next suggestions to reveal a reply early.
  useEffect(() => {
    if (!privateTalk || !loaded || thinking || heroId == null) return;
    let stale = false;
    void api
      .get<TalkView>('/worlds/' + worldId + '/humans/' + heroId + '/talk')
      .then((view) => {
        if (!stale) setTalk(view);
      })
      .catch(() => {
        if (!stale) setTalk(null);
      });
    return () => {
      stale = true;
    };
  }, [worldId, heroId, privateTalk, loaded, thinking, latest]);
  const open = privateTalk && talk ? openItems(talk.open, tick) : [];
  const empty = !visibleMessages.length && !thinking;
  const prompts = privateTalk && loaded ? suggestions(talk, empty) : [];
  const trip = privateTalk && talk?.errand;
  useLayoutEffect(() => {
    const el = history.current;
    if (!el) return;
    const bottom = () => {
      el.scrollTop = el.scrollHeight;
    };
    bottom();
    const observer = new ResizeObserver(bottom);
    observer.observe(el);
    return () => observer.disconnect();
  }, [latest, thinking, editing]);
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
      ref={panel}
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
              {trip ? (
                <p data-testid="talk-errand">{errandText(trip)}</p>
              ) : (
                <p>{human.action ? sentence(actions[human.action]) : 'At ease'}</p>
              )}
            </div>
          </div>
        ) : (
          <h2>{murmur ? 'The Murmur' : 'The Voice'}</h2>
        )}
        <div className="qh-audience-buttons">
          <button
            className="qh-small qh-list-button"
            data-testid="voice-list"
            aria-label="All conversations"
            title="All conversations"
            onClick={list}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M3 5h1m4 0h9M3 10h1m4 0h9M3 15h1m4 0h9" />
            </svg>
          </button>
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
      {open.length > 0 && (
        <div className="qh-talk-open" data-testid="talk-open" data-expanded={expanded}>
          <button className="qh-open-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded
              ? 'Close'
              : open.length + (open.length === 1 ? ' thing' : ' things') + ' open between you'}
          </button>
          {open.slice(0, expanded ? undefined : 2).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {open.length > 2 && (
            <button className="qh-open-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show less' : 'and ' + (open.length - 2) + ' more'}
            </button>
          )}
        </div>
      )}
      <div ref={history} aria-live="polite" className="qh-voice-messages" data-testid="voice-messages">
        {empty && loaded && (
          <div className="qh-talk-greeting">
            {privateTalk && human && <Portrait person={human} size={72} />}
            <p className="qh-talk-welcome">
              {reason ??
                (privateTalk
                  ? 'Ask ' + human?.name + ' a question or write your own.'
                  : murmur
                    ? 'Speak into the quiet to hear the Murmur.'
                    : commandment
                      ? 'Give a commandment in your own words.'
                      : shared
                        ? 'Everyone above will hear you. What would you like to say?'
                        : 'What would you like to say?')}
            </p>
          </div>
        )}
        <HistoryLines visibleMessages={visibleMessages} />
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
      <div className="qh-compose">
        {prompts.length > 0 && <Suggestions lines={prompts} empty={empty} disabled={thinking} send={send} />}
        <VoiceInput
          draft={draft}
          busy={busy}
          reason={reason}
          send={send}
          commandment={commandment}
          setCommandment={setCommandment}
        />
      </div>
      {reason && messages.length > 0 && <p role="status">{reason}</p>}
      {error ? (
        <p className="qh-error" data-testid="voice-error">
          {error}
        </p>
      ) : null}
    </aside>
  );
}

function Suggestions({
  lines,
  empty,
  disabled,
  send,
}: {
  lines: string[];
  empty: boolean;
  disabled: boolean;
  send: (line: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const key = lines.join('\n');
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      let space = el.clientWidth;
      for (const button of el.querySelectorAll('button')) {
        button.hidden = false;
        space -= button.offsetWidth;
        button.hidden = !empty && space < 0;
        space -= 6;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [empty, key]);
  return (
    <div ref={box} className="qh-suggestions" data-empty={empty}>
      {lines.map((line) => {
        const yes = line === 'Yes.',
          no = line === 'No.';
        return (
          <button
            type="button"
            key={line}
            data-testid={yes ? 'talk-yes' : no ? 'talk-no' : 'talk-ask'}
            disabled={disabled}
            onClick={() => send(line)}
          >
            {yes ? 'Yes' : no ? 'No' : line}
          </button>
        );
      })}
    </div>
  );
}

const HistoryLines = memo(function HistoryLines({ visibleMessages }: { visibleMessages: MessageView[] }) {
  return visibleMessages.map((m) => (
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
  ));
});

// Keep keystrokes local. Updating the draft must not reconcile the conversation or the map.
function VoiceInput({
  draft,
  busy,
  reason,
  send,
  commandment,
  setCommandment,
}: {
  draft: { current: string };
  busy: boolean;
  reason: string | null;
  send: (line: string) => Promise<boolean | undefined>;
  commandment: boolean;
  setCommandment: (value: boolean) => void;
}) {
  const { stage } = useContext(Village);
  const [text, setText] = useState(() => draft.current);
  const field = useRef<HTMLTextAreaElement>(null);
  async function submit() {
    if ((await send(text)) && draft.current === text) {
      draft.current = '';
      setText('');
    }
  }
  useLayoutEffect(() => {
    const el = field.current;
    if (!el || CSS.supports('field-sizing', 'content')) return;
    const grow = () => {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 2 + 'px';
    };
    grow();
    window.addEventListener('resize', grow);
    return () => window.removeEventListener('resize', grow);
  }, [text]);

  return (
    <>
      {' '}
      <div className="qh-write">
        <textarea
          disabled={!!reason}
          value={text}
          onChange={(e) => {
            draft.current = e.target.value;
            setText(e.target.value);
            stage?.writing();
          }}
          maxLength={MESSAGE_MAX}
          data-testid="voice-text"
          ref={field}
          rows={1}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder="Speak, and it will be heard."
          aria-label="Speak to them"
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || !text.trim() || !!reason}
          data-testid="voice-send"
        >
          Send
        </button>
      </div>
      <div className="qh-talk-tools">
        <label className="qh-check">
          <input
            type="checkbox"
            checked={commandment}
            onChange={(e) => setCommandment(e.target.checked)}
            data-testid="voice-commandment"
          />
          As a commandment
        </label>
        <small>{text.length > 0 && text.length + ' / ' + MESSAGE_MAX}</small>
      </div>
    </>
  );
}
