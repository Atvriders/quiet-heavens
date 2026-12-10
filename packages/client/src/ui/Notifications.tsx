import { useEffect, useState } from 'react';
import type { SimEvent } from '@qh/contracts';

export interface Toast {
  id: number;
  text: string;
  tone: 'birth' | 'death' | 'discovery' | 'other';
}

const TONE_WORD: Record<Toast['tone'], string> = {
  birth: 'A child is born',
  death: 'A death',
  discovery: 'A discovery',
  other: 'News',
};

/** Turns world events into short toasts (birth, death, discovery, auto-pause). */
export function Notifications({
  events,
  autoPause,
  onPaused,
}: {
  events: SimEvent[];
  autoPause: Partial<Record<'birth' | 'death' | 'discovery', boolean>>;
  onPaused: (reason: string) => void;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [seen, setSeen] = useState<number>(0);

  useEffect(() => {
    const fresh = events.filter((e) => e.seq > seen);
    if (fresh.length === 0) return;
    setSeen(fresh[fresh.length - 1]!.seq);
    const next: Toast[] = [];
    for (const e of fresh) {
      if (e.type === 'human.born') next.push({ id: e.seq, text: `A child is born (${e.humanId})`, tone: 'birth' });
      else if (e.type === 'human.died') next.push({ id: e.seq, text: `Someone has died (${e.cause})`, tone: 'death' });
      else if (e.type === 'human.discovered') next.push({ id: e.seq, text: `They discovered ${e.discovery}`, tone: 'discovery' });
      else if (e.type === 'autopause') onPaused(e.reason);
    }
    if (next.length > 0) {
      setToasts((prev) => [...prev, ...next].slice(-4));
      const wantsPause =
        next.some((t) => (t.tone === 'birth' && autoPause.birth) || (t.tone === 'death' && autoPause.death) || (t.tone === 'discovery' && autoPause.discovery));
      if (wantsPause) onPaused(next[0]!.tone);
    }
  }, [events, seen, autoPause, onPaused]);

  if (toasts.length === 0) return null;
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
