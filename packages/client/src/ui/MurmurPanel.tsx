import { PanelFace } from './PanelPeople.js';
import { useNames } from './names.js';
import { useEffect, useState } from 'react';
import type { MurmurView } from '@qh/contracts';
import { api } from '../api/http.js';

/** P6.4 the Creator-only Murmur panel: awake state, name, pressure, whispers and their outcomes. */
export function MurmurPanel({
  worldId,
  initial,
  onOpenThread,
  onClose,
}: {
  worldId: string;
  initial: MurmurView | null;
  onOpenThread: () => void;
  onClose: () => void;
}) {
  const [data, setData] = useState<MurmurView | null>(initial);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<MurmurView>(`/worlds/${worldId}/murmur`)
        .then((v) => !cancelled && setData(v))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);

  const nameOf = useNames(worldId, data?.recent.filter((w) => !w.targetName).map((w) => w.targetId) ?? []);
  return (
    <section className="qh-panel" data-testid="murmur-panel" aria-label="The Murmur">
      <header className="qh-panel-head">
        <h2>{data?.name ?? 'The Murmur'}</h2>
        <button type="button" className="qh-small" onClick={onClose} aria-label="Close Murmur">
          Close
        </button>
      </header>
      {data === null ? (
        <p className="qh-sub">Listening…</p>
      ) : (
        <>
          <p data-testid="murmur-awake" className="qh-murmur-state">
            {data.awake ? 'awake' : 'asleep'}
          </p>
          <p className="qh-sub" data-testid="murmur-pressure">
            Faith lost to whispers over 30 days · {Math.round(data.pressure)} out of 100 ·{' '}
            {data.whispersToday} whisper
            {data.whispersToday === 1 ? '' : 's'} today
          </p>
          <button type="button" className="qh-small" data-testid="open-murmur-thread" onClick={onOpenThread}>
            Speak with it
          </button>
          <ul className="qh-murmur-whispers">
            {data.recent.length === 0 ? (
              <li className="qh-sub">No whispers yet.</li>
            ) : (
              data.recent
                .slice()
                .reverse()
                .map((w, i) => (
                  <li key={`${w.tick}-${i}`} data-testid="murmur-whisper" className="qh-murmur-whisper">
                    <span
                      className={
                        w.perceived ? 'qh-whisper-status qh-whisper-up' : 'qh-whisper-status qh-whisper-down'
                      }
                      data-testid="whisper-status"
                    >
                      {w.perceived ? 'perceived' : 'dissolved'}
                    </span>{' '}
                    <PanelFace world={worldId} id={w.targetId} />
                    <span className="qh-sub">to {w.targetName ?? nameOf(w.targetId)}</span>
                    <p>{w.text}</p>
                    <span className="qh-sub" data-testid="whisper-faith">
                      {w.faithBefore == null
                        ? 'Earlier faith unknown'
                        : 'Earlier faith ' + Math.round(w.faithBefore) + '%'}
                      {w.faithAfter10d == null
                        ? ' · check again after ten days'
                        : ' · ten days later ' + Math.round(w.faithAfter10d) + '%'}
                    </span>
                  </li>
                ))
            )}
          </ul>
        </>
      )}
    </section>
  );
}
