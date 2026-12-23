import { useEffect, useRef, useState } from 'react';
import { calendarAt, type SnapshotDiagnosticsView, type WorldSummary } from '@qh/contracts';
import { api } from '../api/http.js';
import { sentence } from './words.js';
function when(tick: number) {
  const c = calendarAt(tick);
  return 'Year ' + c.year + ' · ' + sentence(c.season) + ' · Day ' + c.dayOfSeason;
}
export function Recovery({ world }: { world: WorldSummary }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, read] = useState<SnapshotDiagnosticsView>();
  const [attempt, repeat] = useState(0);
  const [agreed, agree] = useState(false);
  const [working, busy] = useState(false);
  const [problem, setProblem] = useState('');
  const base = '/worlds/' + world.id;
  useEffect(() => {
    const box = dialog.current!;
    box.showModal();
    return () => box.close();
  }, []);
  useEffect(() => {
    let live = true;
    api
      .get<SnapshotDiagnosticsView>(base + '/diagnostics')
      .then((d) => {
        if (live) read(d);
      })
      .catch(() => {
        if (live) setProblem('The saved copies could not be checked.');
      });
    return () => {
      live = false;
    };
  }, [base, attempt]);
  const possible =
    !!data?.fault && !data.eraRunning && data.snapshots > 0 && (data.snapshotValid || data.snapshots > 1);
  async function recover() {
    if (working || !agreed || !possible) return;
    busy(true);
    setProblem('');
    try {
      const next = await api.post<WorldSummary>(base + '/recover', {});
      if (next.fault) throw new Error();
      window.location.reload();
    } catch {
      busy(false);
      agree(false);
      setProblem('The world could not be restored. It remains paused. Try again or return to Worlds.');
    }
  }
  return (
    <dialog
      aria-labelledby="paused-title"
      ref={dialog}
      className="qh-recovery"
      onCancel={(e) => e.preventDefault()}
    >
      <small>{world.name}</small>
      <h2 id="paused-title">World paused</h2>
      <p>This island stopped after a problem. Your other worlds can keep running.</p>
      {!data && !problem && <p role="status">Checking saved copies…</p>}
      {data && (
        <>
          <p>
            {data.snapshots} saved {data.snapshots === 1 ? 'copy' : 'copies'} · {data.events} events
          </p>
          {data.snapshotValid && data.snapshotTick != null ? (
            <p>Latest valid save · {when(data.snapshotTick)}</p>
          ) : (
            <p>The latest save could not be read.</p>
          )}
          {possible ? (
            <>
              <p>
                Restoring loads the newest usable save. Changes since then may be lost and newer unreadable
                copies will be removed.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={agreed}
                  disabled={working}
                  onChange={(e) => agree(e.currentTarget.checked)}
                />{' '}
                I understand and want to restore this world.
              </label>
            </>
          ) : (
            <p>
              {!data.fault
                ? 'The world is available again. Reopen it from Worlds.'
                : data.eraRunning
                  ? 'Wait for the years to finish passing, then check again.'
                  : 'There is no other saved copy here. Keep the world data and check your backups.'}
            </p>
          )}
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
      <footer>
        <a href="/worlds">Worlds</a>
        {possible ? (
          <button disabled={!agreed || working} onClick={() => void recover()}>
            {working ? 'Restoring…' : 'Restore saved world'}
          </button>
        ) : (
          <button
            onClick={() => {
              setProblem('');
              read(undefined);
              repeat(attempt + 1);
            }}
            disabled={!data && !problem}
          >
            Check again
          </button>
        )}
      </footer>
    </dialog>
  );
}
