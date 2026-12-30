import { useEffect, useState } from 'react';
import { newsText, type SimEvent } from '@qh/contracts';

import { collect, type Tone, type Toast } from './happened.js';

const TONE_WORD: Record<Tone, string> = {
  announcement: 'Your words',
  birth: 'A birth',
  death: 'A death',
  discovery: 'A discovery',
  people: 'A new people',
};

function toneOf(e: SimEvent): Tone | null {
  if (e.type === 'human.born') return 'birth';
  if (e.type === 'human.died') return 'death';
  // Being taught is no discovery: only the first person alive to know something is news.
  if (e.type === 'human.discovered') return e.first ? 'discovery' : null;
  return e.type === 'people.founded' ? 'people' : null;
}

/** C-PAGE-R4 §4: the last few births, deaths, discoveries and new peoples, in a sentence with names. It never pauses the world. */
export function Notifications({
  events,
  nameOf,
  muted,
}: {
  muted?: boolean;
  events: SimEvent[];
  nameOf: (humanId: number) => string;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [seen, setSeen] = useState<number>(0);

  useEffect(() => {
    const fresh = events.filter((e) => e.seq > seen);
    if (fresh.length === 0) return;
    setSeen(fresh[fresh.length - 1]!.seq);
    if (muted) return;
    const next = fresh.flatMap((e): Toast[] => {
      const tone = toneOf(e);
      const text = tone && newsText(e, nameOf);
      return tone && text ? [{ id: e.seq, text, tone }] : [];
    });
    if (next.length || fresh.some((e) => e.type === 'foretold.resolved'))
      setToasts((prev) =>
        collect([...prev, ...next], fresh, (id) => {
          const who = nameOf(id);
          return who === 'Someone' ? undefined : who;
        }).slice(-4),
      );
  }, [events, seen, nameOf, muted]);

  useEffect(() => {
    if (!toasts.length) return;
    if (muted) {
      setToasts([]);
      return;
    }
    const timer = setTimeout(() => setToasts([]), 6500);
    return () => clearTimeout(timer);
  }, [muted, toasts]);
  if (muted || toasts.length === 0) return null;
  return (
    <div className="qh-toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`qh-toast qh-toast-${t.tone}`} data-testid="toast">
          <b>{TONE_WORD[t.tone]}</b> {t.text}
        </div>
      ))}
    </div>
  );
}
