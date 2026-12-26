import { useRef, useState } from 'react';
import type { FloodView, HumanView } from '@qh/contracts';
import { api } from '../api/http.js';
import type { Stage } from '../render/Stage.js';
import { coming, knowledge, phaseText, countText, type Where } from './flood.js';
import { coveredRects } from './Drawer.js';

type Spot = { x: number; y: number };
interface Props {
  worldId: string;
  flood: FloodView;
  now: number;
  people: HumanView[];
  stage: Stage;
  lost: Spot[];
  tell: () => void;
  focus: () => void;
  report: (error: string) => void;
}
export function FloodBar({ worldId, flood: f, now, people, stage, lost, tell, focus, report }: Props) {
  const [busy, setBusy] = useState(false);
  const cursor = useRef<Partial<Record<Where, number>>>({});
  const alive = people.filter((h) => h.alive);
  const waiting = f.phase === 'waiting';
  const until = f.phase === 'rising' ? f.highTick : f.phase === 'high' ? f.fallTick : f.endTick;
  async function stop() {
    setBusy(true);
    try {
      await api.post('/worlds/' + worldId + '/miracles', { kind: 'low_water' });
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function visit(key: Where) {
    const map = stage.map;
    if (!map) return;
    // The socket supplies counts rather than a list of displaced people.
    // Visit occupied high land and home sites, cycling through distinct tiles.
    const sites = stage.buildings;
    let points: Spot[];
    if (key === 'aboard' || key === 'inside')
      points = sites.filter(
        (s) => s.kind === (key === 'aboard' ? 'ship' : 'high_house') && s.refuge?.inside.length,
      );
    else if (key === 'lost') points = lost;
    else {
      const height = atob(map.elevation);
      const outside = alive.filter((h) => !h.refugeId);
      points = outside.filter(
        (h) => height.charCodeAt(Math.round(h.y) * map.size + Math.round(h.x)) > f.crest === (key === 'high'),
      );
      if (!points.length && key === 'home') points = sites.filter((s) => s.kind === 'hut');
      if (!points.length) points = outside;
    }
    const distinct = [...new Map(points.map((p) => [p.x + ',' + p.y, p])).values()];
    const n = cursor.current[key] ?? 0;
    cursor.current[key] = n + 1;
    const spot = distinct[n % distinct.length];
    focus();
    requestAnimationFrame(() => {
      if (spot) stage.visit(spot.x, spot.y, coveredRects());
      else {
        stage.centre();
        if (key === 'lost') report('Their last positions are no longer known.');
      }
    });
  }
  return (
    <div className="qh-flood-bar" data-testid="flood-bar" data-map-cover>
      {f.phase === 'waiting' ? (
        <span>
          {coming(f.riseTick, now)} {knowledge(f.warned, alive.length)}
        </span>
      ) : (
        <span>{phaseText(f.phase, until, now)}</span>
      )}
      {!waiting && (
        <div className="qh-water-roll">
          {countText(f.counts).map(([key, label]) => (
            <button key={key} disabled={!f.counts[key]} onClick={() => visit(key)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="qh-water-actions">
        {waiting && <button onClick={tell}>Tell them</button>}
        {f.phase !== 'falling' && (
          <button disabled={busy} onClick={() => void stop()}>
            {waiting ? 'Call it off' : 'Send the water back'}
          </button>
        )}
      </div>
    </div>
  );
}
