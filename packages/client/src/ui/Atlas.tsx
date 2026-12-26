import { Society, Journeys } from './Society.js';
import type { PressureView } from '@qh/contracts';
import { Landmarks } from './Landmarks.js';
import { Sites } from './Sites.js';
import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PeopleView, WeatherNow, PinView } from '@qh/contracts';
import { api } from '../api/http.js';
import { riverBand } from '../render/terrain.js';
import { coveredRects } from './Drawer.js';
import { Village } from './Portrait.js';
import { phrase, percent, sentence } from './words.js';
import { claimCorners, understanding } from './atlas.js';

const modes = ['Peoples', 'Faith', 'Languages', 'Weather', 'Buildings', 'Landmarks'] as const;
type Mode = (typeof modes)[number];
const bands = ['#be5a39', '#efc95c', '#36d9bf'];
const tone = (n: number) => (n < 1 / 3 ? bands[0]! : n < 2 / 3 ? bands[1]! : bands[2]!);
function colour(mode: Mode, p: PeopleView, source?: PeopleView) {
  if (mode === 'Peoples') return 'hsl(' + p.hue + ' 66% 62%)';
  const n = mode === 'Faith' ? p.faith / 100 : understanding(source, p.id);
  return n === undefined ? '#c1c1be' : tone(n);
}

export function Atlas({
  inspect,
  speak,
  siteId,
  pins,
  pressure,
  world,
  host,
  weather,
  close,
  visit,
}: {
  pins: PinView[];
  pressure: PressureView | null;
  siteId: number | null;
  inspect: (id: number) => void;
  speak: (id: number) => void;
  world: string;
  host: HTMLElement | null;
  weather: WeatherNow | null;
  close: () => void;
  visit: () => void;
}) {
  const { stage, people } = useContext(Village);
  const [focus, setFocus] = useState(siteId);
  const [mode, show] = useState<Mode>(siteId != null ? 'Buildings' : 'Peoples');
  const [groups, setGroups] = useState<PeopleView[]>();
  const [failed, setFailed] = useState(false);
  const [sourceId, setSource] = useState<number>();
  const source = groups?.find((g) => g.id === sourceId) ?? groups?.[0];
  const layer = useRef<HTMLCanvasElement>(null);
  const day = weather?.day;
  const water = riverBand(day?.riverLevel ?? 0.5);
  useEffect(() => {
    let live = true;
    const read = () =>
      api
        .get<PeopleView[]>('/worlds/' + world + '/peoples')
        .then((items) => {
          if (live) {
            setGroups(items);
            setFailed(false);
          }
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    void read();
    const timer = setInterval(read, 4000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [world]);

  useEffect(() => {
    const canvas = layer.current,
      c = canvas?.getContext('2d');
    if (!canvas || !c || !stage || !host) return;
    const pigments = new Map(groups?.map((p) => [p.id, colour(mode, p, source)]));
    let frame = 0,
      last = 0;
    const paint = (time: number) => {
      frame = requestAnimationFrame(paint);
      if (time - last < 40) return;
      last = time;
      const w = host.clientWidth,
        h = host.clientHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      c.clearRect(0, 0, w, h);
      c.fillStyle = 'rgba(12,27,38,.30)';
      c.fillRect(0, 0, w, h);
      if (mode === 'Weather') {
        if (day) stage.drawWater(c, water === 'dry' ? '#ffbd70' : water === 'flood' ? '#daacff' : '#76e9ff');
        return;
      }
      if (mode === 'Landmarks') return;
      if (mode === 'Buildings') {
        for (const herd of stage.herds) {
          if (!herd.domesticated || herd.penId == null) continue;
          const point = stage.screenFor(herd.x, herd.y);
          if (!point) continue;
          c.beginPath();
          c.arc(point.x, point.y - 8, 5, 0, 2 * Math.PI);
          c.fillStyle = herd.penId === focus ? '#ffed83' : '#f0ffe9';
          c.fill();
          c.lineWidth = 1.4;
          c.strokeStyle = '#193439';
          c.stroke();
        }
        for (const site of stage.buildings) {
          const point = stage.screenFor(site.x, site.y);
          if (!point) continue;
          const chosen = site.id === focus;
          c.beginPath();
          c.ellipse(point.x, point.y, chosen ? 31 : 12, chosen ? 16 : 6, 0, 0, Math.PI * 2);
          c.lineWidth = chosen ? 5 : 3;
          c.strokeStyle = '#132f36';
          c.stroke();
          c.lineWidth = chosen ? 3 : 1.6;
          c.strokeStyle = site.progress < 100 ? '#f5cf6c' : site.condition < 50 ? '#f67855' : '#c4fcdb';
          c.stroke();
        }
        return;
      }
      if (mode === 'Peoples') {
        c.save();
        for (const group of groups ?? []) {
          const colour = pigments.get(group.id)!;
          for (const site of group.settlements) {
            const points = claimCorners(site.boundary).map(([x, y]) => stage.screenFor(x, y));
            if (points.length !== 4 || points.some((p) => !p)) continue;
            c.beginPath();
            points.forEach((p, i) => (i ? c.lineTo(p!.x, p!.y) : c.moveTo(p!.x, p!.y)));
            c.closePath();
            c.fillStyle = colour;
            c.globalAlpha = 0.12;
            c.fill();
            c.globalAlpha = 0.9;
            c.strokeStyle = '#132e39';
            c.lineWidth = 3;
            c.stroke();
            c.strokeStyle = colour;
            c.lineWidth = 1.7;
            c.stroke();
          }
        }
        c.restore();
      }
      for (const p of people) {
        if (!p.alive) continue;
        const point = stage.speaker(p.id) ?? stage.screenFor(p.x, p.y);
        if (!point || point.x < 0 || point.x > w || point.y < 0 || point.y > h) continue;
        c.beginPath();
        c.arc(point.x, point.y - 6, 5, 0, Math.PI * 2);
        c.fillStyle = mode === 'Faith' ? tone(p.faith / 100) : (pigments.get(p.peopleId) ?? '#c1c1be');
        c.fill();
        c.strokeStyle = '#102434';
        c.lineWidth = 1.7;
        c.stroke();
      }
      const labels: { x: number; y: number; r: number }[] = [];
      c.font = 'bold 14px Georgia, serif';
      c.textAlign = 'center';
      for (const g of groups ?? [])
        for (const site of g.settlements) {
          const point = stage.screenFor(site.x, site.y);
          if (!point) continue;
          const { x, y } = point;
          const label = site.name || g.name;
          const r = Math.min(95, c.measureText(label).width / 2 + 13);
          if (
            x < r ||
            x > w - r ||
            y < 50 ||
            y > h ||
            labels.some((l) => Math.abs(l.x - x) < l.r + r + 5 && Math.abs(l.y - y) < 31)
          )
            continue;
          labels.push({ x, y, r });
          c.fillStyle = '#112e39';
          c.beginPath();
          c.roundRect(x - r, y - 47, 2 * r, 24, 7);
          c.fill();
          c.fillStyle = '#fff3cd';
          c.fillText(label, x, y - 30, 2 * r - 12);
          c.fillStyle = pigments.get(g.id)!;
          c.beginPath();
          c.moveTo(x - 6, y - 23);
          c.lineTo(x + 6, y - 23);
          c.lineTo(x, y - 15);
          c.fill();
        }
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [stage, host, groups, mode, people, source, day, water, focus]);

  return (
    <section className="qh-panel qh-atlas" aria-label="Atlas" data-testid="atlas">
      {host && createPortal(<canvas className="qh-atlas-layer" ref={layer} aria-hidden="true" />, host)}
      <header className="qh-panel-head">
        <h2>Island atlas</h2>
        <button className="qh-small" onClick={close}>
          Close
        </button>
      </header>
      <div className="qh-scopes">
        {modes.map((m) => (
          <button key={m} aria-pressed={m === mode} onClick={() => show(m)}>
            {m}
          </button>
        ))}
      </div>
      {mode === 'Landmarks' ? (
        <Landmarks
          world={world}
          pins={pins}
          visit={(x, y) => {
            visit();
            stage?.visit(x, y, coveredRects());
          }}
        />
      ) : mode === 'Buildings' ? (
        <Sites
          inspect={inspect}
          speak={speak}
          world={world}
          sites={stage?.buildings ?? []}
          focus={focus}
          visit={(s) => {
            setFocus(s.id);
            visit();
            stage?.visit(s.x, s.y, coveredRects());
          }}
        />
      ) : mode === 'Weather' ? (
        weather && day ? (
          <article>
            <h3>
              {sentence(day.sky)} · {Math.round(weather.tempC)}°C
            </h3>
            <p>
              {sentence(day.regime)} weather · {day.precipMm} mm of precipitation today
            </p>
            <p>
              Wind from the {{ N: 'north', E: 'east', S: 'south', W: 'west' }[day.wind]} · Strength{' '}
              {day.windStrength} of 3
            </p>
            <p>
              <b>River</b> · {water === 'flood' ? 'Flooded' : water === 'dry' ? 'Dry bed' : 'Flowing'} ·{' '}
              {percent(day.riverLevel)}
            </p>
            <p className="qh-hint">
              The map highlights the river, fords and lakes. Today’s weather applies across the island.
            </p>
          </article>
        ) : (
          <p>Waiting for the weather…</p>
        )
      ) : (
        <>
          {mode === 'Languages' && source && (
            <label>
              As understood by
              <select
                aria-label="Language of"
                value={source.id}
                onChange={(e) => setSource(Number(e.target.value))}
              >
                {groups?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="qh-hint">
            {mode === 'Faith'
              ? 'Each dot shows one person’s faith. Cards show the average for their people.'
              : mode === 'Languages'
                ? 'Dots show how well the selected people understand each tongue. Grey means no reading.'
                : 'Dots mark people. Outlines show recorded claims. Choose a settlement to visit it.'}
          </p>
          {mode !== 'Peoples' && (
            <div className="qh-legend">
              {['Low', 'Middle', 'High'].map((s, i) => (
                <span key={s}>
                  <i style={{ background: bands[i] }} />
                  {s}
                </span>
              ))}
            </div>
          )}
          {failed ? (
            <p role="status">The records are unavailable. Trying again…</p>
          ) : !groups ? (
            <p>Reading the map…</p>
          ) : !groups.length ? (
            <p>No peoples have formed yet.</p>
          ) : null}
          {mode === 'Peoples' && pressure && (
            <Journeys
              routes={pressure.exoduses}
              visit={(x, y) => {
                visit();
                stage?.visit(x, y, coveredRects());
              }}
            />
          )}
          {groups?.map((p) => {
            const score = understanding(source, p.id);
            return (
              <article key={p.id}>
                <b>
                  <i style={{ background: colour(mode, p, source) }} />
                  {p.name}
                </b>
                <p>
                  {p.population} people ·{' '}
                  {mode === 'Languages'
                    ? score === undefined
                      ? 'Unknown tongue'
                      : percent(score) + ' understood'
                    : 'Faith ' + Math.round(p.faith) + '%'}
                </p>
                {mode === 'Faith' &&
                  p.deities?.map((g) => (
                    <details key={g.id} className="qh-custom">
                      <summary>
                        {g.name} · {phrase(g.domain)}
                      </summary>
                      <p>
                        {g.gloss}
                        {g.origin ? ' · ' + sentence(g.origin.kind) : ''}
                      </p>
                      {g.followers != null && (
                        <p>
                          {g.followers} followers{g.priests ? ' · ' + g.priests.length + ' priests' : ''}
                          {g.prophets ? ' · ' + g.prophets.length + ' prophets' : ''}
                        </p>
                      )}
                      {!!g.store?.length && (
                        <p>Offerings · {g.store.map((m) => m.qty + ' ' + phrase(m.item)).join(', ')}</p>
                      )}
                    </details>
                  ))}
                {mode === 'Peoples' && <Society group={p} peoples={groups ?? []} />}
                {mode === 'Languages' && p.language && p.language.words > 0 && (
                  <details className="qh-custom">
                    <summary>Shared words · {p.language.words}</summary>
                    {Object.entries(p.language.lexicon).map(([key, value]) => (
                      <p key={key}>
                        {sentence(phrase(key))} · {value}
                      </p>
                    ))}
                  </details>
                )}
                {p.settlements.map((s) => (
                  <button
                    className="qh-small"
                    key={s.id}
                    onClick={() => {
                      visit();
                      stage?.visit(s.x, s.y, coveredRects());
                    }}
                  >
                    Visit {s.name || p.name}
                  </button>
                ))}
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
