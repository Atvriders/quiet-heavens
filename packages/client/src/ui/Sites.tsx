import { useRoster } from './names.js';
import { useContext, useState } from 'react';
import { calendarAt } from '@qh/contracts';
import { type Site, refugeLines, harvestReading, materialLines, statusOf } from './site.js';
import { Village } from './Portrait.js';
import { greatShip, buildings, phrase, sentence } from './words.js';

const title = (s: Site) =>
  s.great
    ? greatShip
    : s.kind === 'high_house'
      ? 'The high house'
      : s.name || sentence(buildings[s.kind as keyof typeof buildings] ?? phrase(s.kind));
export function Sites({
  inspect,
  speak,
  sites,
  world,
  focus,
  visit,
}: {
  world: string;
  sites: readonly Site[];
  focus: number | null;
  inspect: (id: number) => void;
  speak: (id: number) => void;
  visit: (s: Site) => void;
}) {
  const { stage, people } = useContext(Village);
  const [filter, setFilter] = useState('');
  const match = sites.filter((s) => title(s).toLowerCase().includes(filter.trim().toLowerCase()));
  const current = sites.find((s) => s.id === focus);
  const state = current && stage?.buildingStatus(current.id);
  const herd = stage?.herds.find((h) => h.domesticated && h.penId === current?.id && current != null);
  const refuge = current?.refuge;
  const workers = current && current.progress < 100 ? (stage?.workers(current.id) ?? []) : [];
  const person = useRoster(
    world,
    [
      current?.builderId ?? null,
      current?.forVoice ?? null,
      herd?.ownerId ?? null,
      refuge?.ownerId ?? null,
      ...(refuge?.inside ?? []),
      ...workers,
    ],
    people,
  );
  const owner = refuge?.ownerId != null ? person(refuge.ownerId) : undefined;
  const link = (id: number) => (
    <button className="qh-small" key={id} onClick={() => inspect(id)}>
      {person(id)?.name ?? 'Someone'}
    </button>
  );
  const builder = current?.builderId != null ? person(current.builderId) : null;
  const herder = herd?.ownerId != null ? person(herd.ownerId) : null;
  const built = current?.builtTick ?? state?.builtTick;
  const rows = current ? materialLines(current) : [];
  if (!sites.length) return <p>The first structure will appear here when someone starts building.</p>;
  return (
    <>
      <p className="qh-hint">
        Choose a structure to visit it. Gold marks work in progress and red marks damage.
      </p>
      {current ? (
        <article data-testid="site-record">
          <h3>{title(current)}</h3>
          {current.forVoice != null && (
            <p data-testid="site-voice">
              {link(current.forVoice)}{' '}
              {current.progress < 100 ? 'is having it built for you.' : 'had it built for you.'}
            </p>
          )}
          {(current.great || current.kind === 'high_house') && (
            <section data-testid="site-refuge" className="qh-refuge">
              {refuge ? (
                <>
                  {refugeLines(refuge, owner?.name).map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                  {refuge.inside.length > 0 && <div>{refuge.inside.map(link)}</div>}
                  {!current.storage?.length && <p>No food stored.</p>}
                  {owner?.alive && (
                    <>
                      <p>The door is theirs to open. You can ask.</p>
                      <button onClick={() => speak(owner.id)}>Speak to {owner.name}</button>
                    </>
                  )}
                </>
              ) : current.progress < 100 ? (
                <>
                  <p>
                    {current.missing?.length
                      ? 'Still needed: ' +
                        current.missing.map((m) => m.qty + ' ' + phrase(m.item)).join(', ') +
                        '.'
                      : 'The materials are here.'}
                  </p>
                  {workers.length ? (
                    <div>At work here {workers.map(link)}</div>
                  ) : (
                    <p>Nobody is working here right now.</p>
                  )}
                </>
              ) : null}
            </section>
          )}
          <p>
            {statusOf(current)} · Condition {Math.round(current.condition)}%
          </p>
          {current.progress < 100 ? (
            <>
              <label>
                Construction · {Math.floor(current.progress)}%<progress value={current.progress} max={100} />
              </label>
              {current.workDone != null && current.workTotal != null && current.workTotal > 0 && (
                <p>
                  Work {current.workDone} of {current.workTotal}
                </p>
              )}
              {rows.length > 0 && (
                <>
                  <b>Materials delivered</b>
                  {rows.map((r) => (
                    <p key={r.label}>
                      {sentence(r.label)} · {r.delivered} of {r.required}
                    </p>
                  ))}
                </>
              )}
            </>
          ) : (
            built != null && (
              <p>
                Built in year {calendarAt(built).year}
                {builder ? ' by ' + builder.name : ''}
              </p>
            )
          )}
          {!!current.storage?.length && (
            <p>
              <b>Stored here</b> · {current.storage.map((m) => m.qty + ' ' + phrase(m.item)).join(', ')}
            </p>
          )}
          {current.herd && (
            <p>
              {current.herd.headCount} animals · {current.herd.cycles} herding cycles
              {herder ? ' · Tended by ' + herder.name : ''}
            </p>
          )}
          {current.crop ? (
            <p>{harvestReading(current.crop)}</p>
          ) : (
            state?.crop != null && (
              <p>{state.crop === 100 ? 'Ready to harvest' : 'Crop growth · ' + state.crop + '%'}</p>
            )
          )}
          {current.kind === 'fire_pit' && state && (
            <p>{state.lit ? 'The fire is burning.' : 'The fire is out.'}</p>
          )}
        </article>
      ) : focus != null ? (
        <p>This structure is no longer here.</p>
      ) : null}
      {sites.length > 6 && (
        <input
          className="qh-candidate-search"
          type="search"
          aria-label="Find a building"
          placeholder="Find a building…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {match
        .slice()
        .sort((a, b) => a.progress - b.progress || a.condition - b.condition || a.id - b.id)
        .map((s) => (
          <button
            className="qh-record"
            key={s.id}
            aria-pressed={s.id === focus}
            data-testid={'site-' + s.id}
            onClick={(e) => {
              visit(s);
              e.currentTarget.closest('.qh-panel')?.scrollTo(0, 0);
            }}
          >
            <b>{title(s)}</b> ·{' '}
            {s.progress < 100 ? Math.floor(s.progress) + '% built' : Math.round(s.condition) + '% condition'}
          </button>
        ))}
    </>
  );
}
