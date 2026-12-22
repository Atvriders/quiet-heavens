import { eraArc } from '../render/atmosphere.js';
import { useRef, useState } from 'react';
import type { WorldSummary } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';
import { useFocusTrap } from './focusTrap.js';

/**
 * P7.7 "Let years pass…": fast-forward 1–1000 years. Progress comes from the
 * WS `era` messages (fraction 0..1, year); the Creator is silent while it runs.
 */
export function FastForwardDialog({
  worldId,
  progress,
  onClose,
  onDone,
  onStart,
}: {
  worldId: string;
  progress: { fraction: number; year: number } | null;
  onClose: () => void;
  onStart: () => void;
  onDone: (world: WorldSummary) => void;
}) {
  const [years, setYears] = useState(50);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, () => {
    if (!running) onClose();
  });
  const valid = Number.isInteger(years) && years >= 1 && years <= 1000;

  async function start() {
    if (!valid || running) return;
    setError(null);
    onStart();
    setRunning(true);
    try {
      const world = await api.post<WorldSummary>(`/worlds/${worldId}/control`, { fastForwardYears: years });
      onDone(world);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The years could not pass.');
    } finally {
      setRunning(false);
    }
  }

  const pct = Math.round(Math.max(0, Math.min(1, progress?.fraction ?? (running ? 0 : 0))) * 100);

  const [sunX, sunY] = eraArc(pct / 100);
  return (
    <div
      ref={dialogRef}
      className="qh-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Let years pass"
      data-testid="fast-forward-dialog"
    >
      <section className="qh-panel">
        <header className="qh-panel-head">
          <h2>Let years pass…</h2>
          <button
            type="button"
            className="qh-small"
            data-testid="ff-close"
            disabled={running}
            onClick={onClose}
          >
            Close
          </button>
        </header>
        <p className="qh-sub">
          The world will pass {valid ? years : '…'} year{valid && years === 1 ? '' : 's'} as an age. The
          people live, love, fight and die; their story is written into the chronicle. You cannot speak to
          them while it runs.
        </p>
        <label className="qh-field">
          Years (1–1000)
          <input
            type="number"
            min={1}
            max={1000}
            step={1}
            value={years}
            data-testid="ff-years"
            disabled={running}
            aria-label="Years to pass"
            onChange={(e) => setYears(Number(e.target.value))}
          />
        </label>
        {running ? (
          <div className="qh-era-progress" data-testid="era-running">
            <svg viewBox="0 0 320 102" className="qh-year-arc" aria-hidden="true">
              <rect width="320" height="102" rx="12" fill="#162f48" />
              <path
                d="M34 86A126 68 0 0 1 286 86"
                stroke="#ccb77b"
                strokeDasharray="2 5"
                strokeWidth="2"
                fill="none"
              />
              <path d="M15 86H305M160 86V72M78 86V78M242 86V78" stroke="#93c4bb" />
              <circle cx={sunX} cy={sunY} r="16" fill="#ffca562d" />
              <circle cx={sunX} cy={sunY} r="9" fill="#ffdf84" />
              <text
                x="160"
                y="62"
                fill="#ffedbf"
                textAnchor="middle"
                fontFamily="Georgia,serif"
                fontSize="21"
              >
                Year {progress?.year ?? '…'}
              </text>
            </svg>
            <p className="qh-sub" role="status" data-testid="era-silence">
              Silence — the Creator is silent while an era runs.
            </p>
            <progress data-testid="era-progress" max={100} value={pct} aria-label="Era progress" />
            <p className="qh-sub" data-testid="era-year">
              {pct}% · Year {progress?.year ?? '…'}
            </p>
          </div>
        ) : null}
        {error ? (
          <p className="qh-error" role="alert" data-testid="ff-error">
            {error}
          </p>
        ) : null}
        <div className="qh-row">
          <button
            type="button"
            className="qh-small"
            data-testid="ff-start"
            disabled={!valid || running}
            onClick={() => void start()}
          >
            Let {valid ? years : '…'} years pass
          </button>
        </div>
      </section>
    </div>
  );
}
