import { useEffect, useState } from 'react';
import {
  calendarAt,
  type ChronicleEntry,
  type LedgerEntry,
  type PrayerView,
  type StatsView,
} from '@qh/contracts';
import { api } from '../api/http.js';
import { phrase, sentence } from './words.js';
import { latestRecords } from './recap.js';
import { PanelFace } from './PanelPeople.js';

type Saved = { chapters: ChronicleEntry[]; acts: LedgerEntry[]; prayers: PrayerView[]; partial: boolean };
export function Previously({
  worldId,
  stats,
  open,
  close,
  read,
}: {
  worldId: string;
  stats: StatsView | null;
  open: (panel: 'ledger' | 'chronicle' | 'charts') => void;
  close: () => void;
  read: (id: number) => void;
}) {
  const [saved, show] = useState<Saved>();
  useEffect(() => {
    let live = true;
    const base = '/worlds/' + worldId;
    void Promise.allSettled([
      api.get<ChronicleEntry[]>(base + '/chronicle?limit=12'),
      api.get<LedgerEntry[]>(base + '/ledger?limit=6'),
      api.get<PrayerView[]>(base + '/prayers?status=open'),
    ]).then(([book, ledger, inbox]) => {
      if (live)
        show({
          chapters: book.status === 'fulfilled' ? book.value : [],
          acts: ledger.status === 'fulfilled' ? ledger.value : [],
          prayers: inbox.status === 'fulfilled' ? inbox.value : [],
          partial: [book, ledger, inbox].some((r) => r.status === 'rejected'),
        });
    });
    return () => {
      live = false;
    };
  }, [worldId]);
  const records = saved && latestRecords(saved.chapters, saved.acts);
  const prayer = saved?.prayers[0];
  return (
    <section className="qh-panel qh-returning" data-testid="previously" aria-label="Previously">
      <header className="qh-panel-head">
        <h2>Previously</h2>
        <button className="qh-small" onClick={close}>
          Close
        </button>
      </header>
      {stats && (
        <button className="qh-snapshot" onClick={() => open('charts')}>
          <span>
            Year <b>{stats.calendar.year}</b>
          </span>
          <span>
            People <b>{stats.population}</b>
          </span>
          <span>
            Faith <b>{Math.round(stats.faith)}%</b>
          </span>
        </button>
      )}
      {prayer && (
        <>
          <h3>Unanswered prayers · {saved.prayers.length}</h3>
          <button className="qh-record" onClick={() => read(prayer.id)}>
            <PanelFace world={worldId} id={prayer.humanId} />
            <b>{prayer.humanName}</b>
            <span>{prayer.text}</span>
          </button>
        </>
      )}
      {saved?.partial && <p role="status">Some records could not be read.</p>}
      {!records ? (
        <p>Reading the island’s records…</p>
      ) : !records.length && !saved?.partial ? (
        <p>The first page is still blank.</p>
      ) : null}
      {records?.map((entry) => {
        const day = calendarAt(entry.tick);
        if ('chapter' in entry) {
          const c = entry.chapter;
          return (
            <button className="qh-record" key={'chapter' + c.id} onClick={() => open('chronicle')}>
              <small>
                Chronicle · Years {c.fromYear}–{c.toYear}
              </small>
              <b>{phrase(c.title)}</b>
              <span>{phrase(c.text)}</span>
            </button>
          );
        }
        return (
          <button key={entry.act.seq} className="qh-record" onClick={() => open('ledger')}>
            <small>
              Ledger · Year {day.year} · {sentence(day.season)} · Day {day.dayOfSeason}
            </small>
            <span>{phrase(entry.act.summary)}</span>
          </button>
        );
      })}
    </section>
  );
}
