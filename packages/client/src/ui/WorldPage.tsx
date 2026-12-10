import { useEffect, useRef, useState } from 'react';
import type { AnimalView, SpeedIndex, StaticMap, StatsView, WeatherNow, WorldSummary } from '@qh/contracts';
import { api } from '../api/http.js';
import { Stage } from '../render/Stage.js';
import { WorldSocket, type WorldSocketMessage } from '../ws/client.js';
import { FirmamentBar } from './FirmamentBar.js';
import { TimeBar } from './TimeBar.js';
import { ForecastPanel } from './ForecastPanel.js';

export function WorldPage({ worldId }: { worldId: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const stage = useRef<Stage | null>(null);
  const socket = useRef<WorldSocket | null>(null);
  const [world, setWorld] = useState<WorldSummary | null>(null);
  const [stats, setStats] = useState<StatsView | null>(null);
  const [weather, setWeather] = useState<WeatherNow | null>(null);
  const [speed, setSpeed] = useState<SpeedIndex>(0);
  const [showForecast, setShowForecast] = useState(false);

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
          const hello = msg as unknown as { world: WorldSummary; map: StaticMap; stats: StatsView; dyn: { animals: AnimalView[]; weather: WeatherNow } };
          setWorld(hello.world);
          setStats(hello.stats);
          setWeather(hello.dyn.weather);
          setSpeed(hello.world.speed);
          s.setMap(hello.map);
          s.setWeather(hello.dyn.weather);
          s.setAnimals(hello.dyn.animals);
        } else if (msg.t === 'delta') {
          const delta = msg as unknown as { animals?: AnimalView[]; weather?: WeatherNow };
          if (delta.animals) s.setAnimals(delta.animals);
          if (delta.weather) {
            s.setWeather(delta.weather);
            setWeather(delta.weather);
          }
        } else if (msg.t === 'stats') {
          setStats((msg as unknown as { stats: StatsView }).stats);
        } else if (msg.t === 'speed') {
          setSpeed((msg as unknown as { speed: SpeedIndex }).speed);
        }
      });
      ws.connect();
    });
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
      <TimeBar
        speed={speed}
        onSpeed={(s) => void setWorldSpeed(s)}
        onForecast={() => setShowForecast((v) => !v)}
      />
      {showForecast ? <ForecastPanel worldId={worldId} onClose={() => setShowForecast(false)} /> : null}
    </section>
  );
}
