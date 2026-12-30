import { useContext, useEffect, useState } from 'react';
import type { MessageView } from '@qh/contracts';
import { Portrait, Village } from './Portrait.js';
import type { Mailbox } from './unread.js';
import type { Listen } from './VoiceInbox.js';

interface Props {
  box: Mailbox;
  listen: Listen;
}
function Notice({ box, listen, reply }: { reply: MessageView } & Props) {
  const { people } = useContext(Village);
  const [over, setOver] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (over || focus) return;
    const timer = window.setTimeout(() => box.expire(reply.id), 12000);
    return () => window.clearTimeout(timer);
  }, [box, reply.id, over, focus]);
  const speaker = reply.author;
  const person = speaker.kind === 'human' ? people.find((p) => p.id === speaker.humanId) : null;
  const thread = box.threads.get(reply.threadId);
  if (!thread) return null;
  return (
    <article
      data-testid="told"
      className="qh-told"
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      {person ? (
        <Portrait person={person} size={36} />
      ) : (
        <span className="qh-letter-seal" aria-hidden="true">
          ✦
        </span>
      )}
      <div>
        <strong>{speaker.kind === 'human' ? speaker.name : 'The Murmur'}</strong>
        <p>{reply.text}</p>
      </div>
      <button onClick={() => listen(thread)}>Listen</button>
    </article>
  );
}

export function Told({ box, listen }: Props) {
  if (!box.notices.length) return null;
  return (
    <section className="qh-tidings" aria-live="polite" aria-label="Someone has spoken">
      {box.notices.map((reply) => (
        <Notice key={reply.id} box={box} listen={listen} reply={reply} />
      ))}
      {box.more > 0 && (
        <small>
          and {box.more} more {box.more === 1 ? 'has' : 'have'} spoken
        </small>
      )}
    </section>
  );
}
