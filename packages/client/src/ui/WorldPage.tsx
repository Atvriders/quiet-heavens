import { useEffect, useRef, useState } from 'react';
import type { AnimalView, HumanView, SimEvent, SpeedIndex, StaticMap, StatsView, WeatherNow, WorldSummary } from '@qh/contracts';
import { api } from '../api/http.js';
import { Stage } from '../render/Stage.js';
import { WorldSocket, type WorldSocketMessage } from '../ws/client.js';
import { FirmamentBar } from './FirmamentBar.js';
import { TimeBar } from './TimeBar.js';
import { ForecastPanel } from './ForecastPanel.js';
import { Inspector } from './Inspector.js';
import { CreateHumanDialog } from './CreateHumanDialog.js';
import { Notifications } from './Notifications.js';

export function WorldPage({ worldId }: { worldId: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const stage = useRef<Stage | null>(null);
  const socket = useRef<WorldSocket | null>(null);
  const [world, setWorld] = useState<WorldSummary | null>(null);
  const [stats, setStats] = useState<StatsView | null>(null);
  const [weather, setWeather] = useState<WeatherNow | null>(null);
  const [speed, setSpeed] = useState<SpeedIndex>(0);
  const [showForecast, setShowForecast] = useState(false);
  const [humans, setHumans] = useState<HumanView[]>([]);
  const [selected, setSelected] = useState<number | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('human');
    const id = raw ? Number(raw) : NaN;
    return Number.isFinite(id) ? id : null;
  });
  const [following, setFollowing] = useState<number | null>(null);
  const [createAt, setCreateAt] = useState<[number, number] | null>(null);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [paused, setPaused] = useState<string | null>(null);
  const autoPause = { birth: true, death: true, discovery: false };

  useEffect(() => {
    let cancelled = false;
    const s = new Stage();
    stage.current = s;
    void s.mount(host.current!).then(() => {
      if (cancelled) return;
      const ws = new WorldSocket(worldId);
      socket.current = ws;
      ws.subscribe((msg: WorldSocketMessage) => {
        if (msg.t === 'hello') {
          const hello = msg as unknown as { world: WorldSummary; map: StaticMap; stats: StatsView; dyn: { animals: AnimalView[]; weather: WeatherNow; humans?: HumanView[] } };
          setWorld(hello.world);
          setStats(hello.stats);
          setWeather(hello.dyn.weather);
          setSpeed(hello.world.speed);
          s.setMap(hello.map);
          s.setWeather(hello.dyn.weather);
          s.setAnimals(hello.dyn.animals);
          s.setHumans(hello.dyn.humans ?? []);
          setHumans(hello.dyn.humans ?? []);
        } else if (msg.t === 'delta') {
          const delta = msg as unknown as { animals?: AnimalView[]; weather?: WeatherNow; humans?: HumanView[] };
          if (delta.animals) s.setAnimals(delta.animals);
          if (delta.humans) {
            s.setHumans(delta.humans);
            setHumans(delta.humans);
          }
          if (delta.weather) {
            s.setWeather(delta.weather);
            setWeather(delta.weather);
          }
        } else if (msg.t === 'stats') {
          setStats((msg as unknown as { stats: StatsView }).stats);
        } else if (msg.t === 'speed') {
          setSpeed((msg as unknown as { speed: SpeedIndex }).speed);
        } else if (msg.t === 'event') {
          setEvents((prev) => [...prev.slice(-200), (msg as unknown as { event: SimEvent }).event]);
        }
      });
      ws.connect();
    });
    s.onHumanClick((id) => setSelected(id));
    s.onTileClick((x, y) => setCreateAt([x, y]));
    void api
      .get<WorldSummary>(`/worlds/${worldId}`)
      .then((w: WorldSummary) => !cancelled && setWorld(w))
      .catch(() => undefined);
    return () => {
      cancelled = true;
      socket.current?.close();
      s.destroy();
      stage.current = null;
    };
  }, [worldId]);

  useEffect(() => {
    stage.current?.select(selected);
  }, [selected]);

  useEffect(() => {
    stage.current?.follow(following);
  }, [following]);

  async function setWorldSpeed(next: SpeedIndex) {
    setSpeed(next);
    await api.post<WorldSummary>(`/worlds/${worldId}/control`, { speed: next });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        void setWorldSpeed(speed === 0 ? 1 : 0);
      } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
        void setWorldSpeed(Number(e.code.slice(5)) as SpeedIndex);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [speed, worldId]);

  return (
    <section className="qh-world" aria-label="World">
      <FirmamentBar world={world} stats={stats} weather={weather} />
      <div className="qh-map" ref={host} data-testid="world-canvas" />
      <Notifications
        events={events}
        autoPause={autoPause}
        onPaused={(reason) => {
          setPaused(reason);
          void setWorldSpeed(0);
        }}
      />
      {paused ? (
        <div className="qh-autopause" role="status" data-testid="autopause">
          Paused: {paused}. <button onClick={() => setPaused(null)}>Dismiss</button>
        </div>
      ) : null}
      {selected !== null ? (
        <Inspector
          worldId={worldId}
          humanId={selected}
          onClose={() => setSelected(null)}
          onFollow={(id) => setFollowing(id)}
          following={following === selected}
        />
      ) : null}
      {createAt ? (
        <CreateHumanDialog
          worldId={worldId}
          tile={createAt}
          onClose={() => setCreateAt(null)}
          onCreated={(id) => {
            setCreateAt(null);
            setSelected(id);
          }}
        />
      ) : null}
      <p className="qh-hint" data-testid="human-count">
        {humans.filter((h) => h.alive).length} people · click one to watch, click empty ground to shape a new person
      </p>
      <TimeBar
        speed={speed}
        onSpeed={(s) => void setWorldSpeed(s)}
        onForecast={() => setShowForecast((v) => !v)}
      />
      {showForecast ? <ForecastPanel worldId={worldId} onClose={() => setShowForecast(false)} /> : null}
    </section>
  );
}
