import { Mailbox } from './unread.js';
import { VoiceInbox } from './VoiceInbox.js';
import { Told } from './Told.js';
import type { ThreadView, MessageView } from '@qh/contracts';
import { damageLabel, FloodLosses } from './flood.js';
import { FloodBar } from './FloodBar.js';
import { WondersPanel } from './WondersPanel.js';
import type { FloodView } from '@qh/contracts';
import { Recovery } from './Recovery.js';
import { useIslandSound } from './sound.js';
import { Previously } from './Previously.js';
import { Atlas } from './Atlas.js';
import { caption } from './atlas.js';
import { YearsPassed } from './YearsPassed.js';
import type { Before, After } from './years.js';
import { CameraControls, CinemaExit } from './CameraControls.js';
import { Village } from './Portrait.js';
import { Dock, type Panel } from './Dock.js';
import { InterventionsPanel } from './InterventionsPanel.js';
import { Drawer, coveredRects } from './Drawer.js';
import { useEffect, useRef, useState } from 'react';
import type {
  AgeState,
  AiStatus,
  AnimalView,
  HeraldView,
  HumanView,
  MurmurView,
  PauseNews,
  PinView,
  PressureView,
  SignObjectView,
  SimEvent,
  SpeedIndex,
  StaticMap,
  StatsView,
  SettingsView,
  StructureView,
  WeatherNow,
  WorldSummary,
} from '@qh/contracts';
import { api } from '../api/http.js';
import { Stage } from '../render/Stage.js';
import { WorldSocket, type WorldSocketMessage } from '../ws/client.js';
import { FirmamentBar } from './FirmamentBar.js';
import { TimeBar } from './TimeBar.js';
import { ForecastPanel } from './ForecastPanel.js';
import { Inspector } from './Inspector.js';
import { CreateHumanDialog } from './CreateHumanDialog.js';
import { PauseBanner } from './PauseBanner.js';
import { Notifications } from './Notifications.js';
import { Bubbles } from './Bubbles.js';
import { AiStatusPanel } from './AiStatus.js';
import { Voice } from './Voice.js';
import { CovenantPanel, LedgerPanel, PrayersInbox } from './CreatorPanels.js';
import { PeoplesPanel } from './PeoplesPanel.js';
import { StoryViewer } from './StoryViewer.js';
import { MapPins } from './MapPins.js';
import { MurmurPanel } from './MurmurPanel.js';
import { MessengerPanel } from './MessengerPanel.js';
import { VowsPanel } from './VowsPanel.js';
import { SignsPanel } from './SignsPanel.js';
import { HeraldPanel } from './HeraldPanel.js';
import { ObjectInspector } from './ObjectInspector.js';
import { FastForwardDialog } from './FastForwardDialog.js';
import { ChronicleReader } from './ChronicleReader.js';
import { Charts } from './Charts.js';
import { bubbleFromEvent, inTurn, pruneBubbles, type Bubble } from '../render/bubbles.js';

export function WorldPage({ worldId }: { worldId: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const stage = useRef<Stage | null>(null);
  const socket = useRef<WorldSocket | null>(null);
  const [world, setWorld] = useState<WorldSummary | null>(null);
  const [flood, setFlood] = useState<FloodView | null>(null);
  const [losses] = useState(() => new FloodLosses());
  const [, redrawMail] = useState(0);
  const [box] = useState(() => new Mailbox(worldId, undefined, () => redrawMail((n) => n + 1)));
  const [inbox, setInbox] = useState(false);
  function listen(thread: ThreadView) {
    setPanel('voice');
    setVoiceMurmur(thread.kind === 'murmur');
    tellAll(thread.kind === 'murmur' ? undefined : thread.participants.map((p) => p.id));
    if (thread.participants.length === 1) setSelected(thread.participants[0]!.id);
  }
  const [allListeners, tellAll] = useState<number[]>();
  const [acts, actChanged] = useState(0);
  const [stats, setStats] = useState<StatsView | null>(null);
  const [weather, setWeather] = useState<WeatherNow | null>(null);
  const sound = useIslandSound(stage, weather, flood);
  const [speed, setSpeed] = useState<SpeedIndex>(0);
  const [showForecast, setShowForecast] = useState(false);
  const [humans, setHumans] = useState<HumanView[]>([]);
  const humansRef = useRef<HumanView[]>([]);
  const [selected, setSelected] = useState<number | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('human');
    const id = raw ? Number(raw) : NaN;
    return Number.isFinite(id) ? id : null;
  });
  const [cinema, setCinema] = useState(false);
  const [shot, setShot] = useState<SimEvent | null>(null);
  useEffect(() => {
    if (!shot) return;
    const timer = setTimeout(() => setShot(null), 7200);
    return () => clearTimeout(timer);
  }, [shot]);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (!auto) setShot(null);
    stage.current?.watchEvents(auto);
  }, [auto]);
  const [following, setFollowing] = useState<number | null>(null);
  const [createAt, setCreateAt] = useState<[number, number] | null>(null);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [translate, setTranslate] = useState(true);
  const [showThoughts, setShowThoughts] = useState(true);
  const [typingDelay, setTypingDelay] = useState(true);
  /** C-AUTOPAUSE: why the world stopped by itself; null while it runs, or when the player stopped it. Only the server sets it. */
  const [pausedBy, setPausedBy] = useState<PauseNews | null>(null);
  const [prayerId, setPrayerId] = useState<number | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  /** Everybody this page has seen: whoever has just died still has a name in the news. */
  const names = useRef(new Map<number, string>());
  const [siteId, setSiteId] = useState<number | null>(null);
  const [panel, setActivePanel] = useState<Panel | null>(() =>
    window.history.state?.returningTo === worldId ? 'previously' : null,
  );
  useEffect(() => {
    if (window.history.state?.returningTo === worldId) {
      const state = { ...window.history.state };
      delete state.returningTo;
      window.history.replaceState(state, '');
    }
  }, [worldId]);
  const lastOpened = useRef<'card' | 'panel'>('card');
  function setPanel(next: Panel | null) {
    setInbox(false);
    if (next !== 'voice') tellAll(undefined);
    if (next) setPassed(null);
    if (next === 'voice') setAuto(false);
    if (next) {
      lastOpened.current = 'panel';
      setShowForecast(false);
    }
    setActivePanel(next);
  }
  function inspect(id: number) {
    setPassed(null);
    lastOpened.current = 'card';
    setSelectedObject(null);
    setSelected(id);
  }

  const [herald, setHerald] = useState<HeraldView | null>(null);
  const [selectedObject, setSelectedObject] = useState<SignObjectView | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [moveDest, setMoveDest] = useState<[number, number] | null>(null);
  const moveModeRef = useRef(false);
  const [pins, setPins] = useState<PinView[]>([]);
  const [murmur, setMurmur] = useState<MurmurView | null>(null);
  const [pressure, setPressure] = useState<PressureView | null>(null);
  const [murmurRipples, setMurmurRipples] = useState<
    Array<{ id: number; x: number; y: number; perceived: boolean; until: number }>
  >([]);
  const [voiceMurmur, setVoiceMurmur] = useState(false);
  const [age, setAge] = useState<AgeState | null>(null);
  const [addressMode, setAddressMode] = useState<'anyone' | 'messenger'>('anyone');
  const [eraProgress, setEraProgress] = useState<{ fraction: number; year: number } | null>(null);
  const beforeYears = useRef<Before | null>(null);
  const endYears = useRef<After | null>(null);
  const [passed, setPassed] = useState<{ start: Before; end: After } | null>(null);
  const [showFastForward, setShowFastForward] = useState(false);
  const [meadow, setMeadow] = useState<[number, number] | null>(null);
  const [, setPinFrame] = useState(0);

  function showHumans(list: HumanView[]) {
    for (const h of list) names.current.set(h.id, h.name);
    humansRef.current = list;
    setHumans(list);
    stage.current?.setHumans(list);
  }

  useEffect(() => {
    let cancelled = false;
    const s = new Stage();
    stage.current = s;
    s.onShot = setShot;
    void s.mount(host.current!).then(() => {
      if (cancelled) return;
      const ws = new WorldSocket(worldId);
      socket.current = ws;
      let refreshing: Promise<void> | undefined;
      function refresh() {
        if (!refreshing)
          refreshing = api
            .get<ThreadView[]>('/worlds/' + worldId + '/threads')
            .then((rows) => {
              if (!cancelled) box.sync(rows);
            })
            .catch(() => {
              if (!cancelled && !box.ready) box.sync([]);
            })
            .finally(() => {
              refreshing = undefined;
            });
        return refreshing;
      }
      ws.subscribe((msg: WorldSocketMessage) => {
        s.receive(msg);
        if (msg.t === 'chat') {
          const m = msg.message as MessageView;
          if (box.threads.has(m.threadId)) box.receive(m);
          else
            void refresh().then(() => {
              if (!cancelled) box.receive(m);
            });
        } else if (msg.t === 'hello') {
          void refresh();
          const hello = msg as unknown as {
            world: WorldSummary;
            map: StaticMap;
            stats: StatsView;
            dyn: {
              flood?: FloodView | null;
              silt?: import('@qh/contracts').SiltView | null;
              lights?: import('@qh/contracts').LightView[];
              animals: AnimalView[];
              weather: WeatherNow;
              humans?: HumanView[];
              structures?: StructureView[];
              murmur?: MurmurView;
              age?: AgeState;
              pressure?: PressureView;
            };
          };
          setWorld(hello.world);
          setAddressMode(hello.world.vows?.addressMode ?? 'anyone');
          if (hello.dyn.age) setAge(hello.dyn.age);
          setStats(hello.stats);
          losses.sync(hello.dyn.flood ?? null);
          setFlood(hello.dyn.flood ?? null);
          setWeather(hello.dyn.weather);
          setSpeed(hello.world.speed);
          setPausedBy(hello.world.pausedBy ?? null);
          setMeadow(hello.map.meadow);
          s.setMap(hello.map);
          s.setWater({
            flood: hello.dyn.flood ?? null,
            silt: hello.dyn.silt ?? null,
            lights: hello.dyn.lights ?? [],
          });
          s.setWeather(hello.dyn.weather);
          s.setAnimals(hello.dyn.animals);
          s.setStructures(hello.dyn.structures ?? []);
          if (hello.dyn.murmur) {
            s.setMurmur(hello.dyn.murmur);
            setMurmur(hello.dyn.murmur);
          }
          setPressure(hello.dyn.pressure ?? null);
          showHumans(hello.dyn.humans ?? []);
        } else if (msg.t === 'delta') {
          const delta = msg as unknown as {
            flood?: FloodView | null;
            silt?: import('@qh/contracts').SiltView | null;
            lights?: import('@qh/contracts').LightView[];
            animals?: AnimalView[];
            weather?: WeatherNow;
            humans?: HumanView[];
            structures?: StructureView[];
            pressure?: PressureView;
          };
          s.setWater(delta);
          if (delta.flood !== undefined) {
            losses.sync(delta.flood);
            setFlood(delta.flood);
          }
          if (delta.animals) s.setAnimals(delta.animals);
          if (delta.structures) s.setStructures(delta.structures);
          if (delta.pressure) setPressure(delta.pressure);
          if (delta.humans) showHumans(delta.humans);
          if (delta.weather) {
            s.setWeather(delta.weather);
            setWeather(delta.weather);
          }
        } else if (msg.t === 'stats') {
          setStats((msg as unknown as { stats: StatsView }).stats);
        } else if (msg.t === 'speed') {
          const now = msg as unknown as { speed: SpeedIndex; pausedBy?: PauseNews | null };
          setSpeed(now.speed);
          if (now.speed === 0 && !now.pausedBy) {
            void api
              .get<WorldSummary>('/worlds/' + worldId)
              .then((w) => {
                if (!cancelled && w.fault) setWorld(w);
              })
              .catch(() => undefined);
          }
          setPausedBy(now.pausedBy ?? null);
        } else if (msg.t === 'era') {
          const e = msg as unknown as { fraction: number; year: number };
          setEraProgress({ fraction: e.fraction, year: e.year });
        } else if (msg.t === 'event') {
          const ev = (msg as unknown as { event: SimEvent }).event;
          if (ev.type === 'flood.called') losses.sync(ev);
          if (ev.type === 'human.died') losses.record(ev, humansRef.current);
          if (ev.type === 'miracle') sound.effect(ev.kind);
          if (ev.type === 'intervention.counted' || ev.type === 'miracle') actChanged((n) => n + 1);
          setEvents((prev) => [...prev.slice(-200), ev]);
          const bubble = bubbleFromEvent(ev, Date.now());
          if (bubble) setBubbles((prev) => [...prev.slice(-23), inTurn(prev, bubble)]);
          // P7.7: era progress is driven by WS `era` messages; refresh the summary at the end.
          if (ev.type === 'era.started') {
            setEraProgress({ fraction: 0, year: (ev as unknown as { fromYear?: number }).fromYear ?? 1 });
          } else if (ev.type === 'era.finished') {
            endYears.current = ev;
            setPassed((old) => (old && old.end.toYear === ev.toYear ? { ...old, end: ev } : old));
            setBubbles([]);
            setEraProgress(null);
            void api
              .get<WorldSummary>(`/worlds/${worldId}`)
              .then(setWorld)
              .catch(() => undefined);
          }
          // P6.4: a whisper makes a ripple (or a dissolve) over its target.
          if (ev.type === 'whisper') {
            const w = ev as unknown as { targetId: number; perceived: boolean };
            s.murmurWhisper(w.targetId, w.perceived);
            const h = humansRef.current.find((x) => x.id === w.targetId);
            if (h) {
              setMurmurRipples((prev) => [
                ...prev.slice(-7),
                {
                  id: Date.now() + Math.random(),
                  x: h.x,
                  y: h.y,
                  perceived: w.perceived,
                  until: Date.now() + 4000,
                },
              ]);
            }
          }
        } else if (msg.t === 'ai') {
          setAi((msg as unknown as { status: AiStatus }).status);
        }
      });
      ws.connect();
    });
    s.onHumanClick((id) => {
      if (moveModeRef.current) {
        const h = humansRef.current.find((x) => x.id === id);
        if (h) setMoveDest([h.x, h.y]);
        return;
      }
      inspect(id);
    });
    s.onTileClick((x, y, siteId) => {
      if (moveModeRef.current) setMoveDest([x, y]);
      else {
        const site = s.buildings.find((b) =>
          siteId === undefined ? b.x === x && b.y === y : b.id === siteId,
        );
        if (s.covered(site?.x ?? x, site?.y ?? y) && !site?.floating) return;
        if (!site) {
          setCreateAt([x, y]);
          return;
        }
        setSiteId(site.id);
        setPanel('atlas');
        setAuto(false);
        setFollowing(null);
      }
    });
    void api
      .get<WorldSummary>(`/worlds/${worldId}`)
      .then((w: WorldSummary) => !cancelled && setWorld(w))
      .catch(() => undefined);
    void api
      .get<SettingsView>('/settings')
      .then((v) => {
        if (cancelled) return;
        setTranslate(v.ui.translate);
        setShowThoughts(v.ui.showThoughts);
        setTypingDelay(v.ai.eco.typingDelay);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      socket.current?.close();
      s.destroy();
      stage.current = null;
    };
  }, [worldId]);

  useEffect(() => {
    const timer = setInterval(() => setBubbles((prev) => pruneBubbles(prev, Date.now())), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<PinView[]>(`/worlds/${worldId}/pins`)
        .then((list) => !cancelled && setPins(list))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<HeraldView>(`/worlds/${worldId}/herald`)
        .then((v) => !cancelled && setHerald(v))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);

  useEffect(() => {
    const timer = setInterval(() => {
      setPinFrame((v) => v + 1);
      setMurmurRipples((prev) => prev.filter((r) => r.until > Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<MurmurView>(`/worlds/${worldId}/murmur`)
        .then((v) => {
          if (cancelled) return;
          setMurmur(v);
          stage.current?.setMurmur(v);
        })
        .catch(() => undefined);
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);

  async function toggleUi(key: 'translate' | 'showThoughts', value: boolean) {
    if (key === 'translate') setTranslate(value);
    else setShowThoughts(value);
    await api.put<SettingsView>('/settings', { ui: { [key]: value } }).catch(() => undefined);
  }

  useEffect(() => {
    moveModeRef.current = moveMode;
  }, [moveMode]);

  useEffect(() => {
    stage.current?.select(selected);
  }, [selected]);

  useEffect(() => {
    if (following != null && !humans.some((h) => h.id === following && h.alive)) {
      setFollowing(null);
      return;
    }
    stage.current?.follow(following);
  }, [following, humans]);

  /** The page shows the new speed when the server says so (`speed`), so the two never disagree. */
  async function setWorldSpeed(next: SpeedIndex) {
    await api
      .post<WorldSummary>(`/worlds/${worldId}/control`, { speed: next })
      .then((w) => {
        if (w?.fault) setWorld(w);
      })
      .catch((err: Error) => setRefused(err.message));
  }

  async function dontStopForThisAgain(news: PauseNews) {
    try {
      await api.put<SettingsView>('/settings', { ui: { autoPause: { [news.trigger]: false } } });
      await setWorldSpeed(news.resumeSpeed);
    } catch (err) {
      setRefused((err as Error).message);
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (world?.fault) return;
      if (
        e.defaultPrevented ||
        (e.code === 'Space' && (e.target as Element)?.closest?.('button')) ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target as Element)?.closest?.('input,textarea,select,[contenteditable],[role=dialog]')
      )
        return;
      if (e.code === 'Space') {
        e.preventDefault();
        void setWorldSpeed(speed === 0 ? (pausedBy?.resumeSpeed ?? 1) : 0);
      } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
        void setWorldSpeed(Number(e.code.slice(5)) as SpeedIndex);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [speed, pausedBy, worldId, world?.fault]);

  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (cinema) {
        setCinema(false);
        return;
      }
      if (passed) {
        setPassed(null);
        return;
      }
      if (showForecast) {
        setShowForecast(false);
        return;
      }
      if (panel && (lastOpened.current === 'panel' || selected === null)) {
        setPanel(null);
        return;
      }
      if (selectedObject) {
        setSelectedObject(null);
        setMoveMode(false);
        setMoveDest(null);
        return;
      }
      setSelected(null);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [panel, selected, selectedObject, showForecast, cinema, passed]);
  const listenerId =
    selected ?? (addressMode === 'messenger' ? age?.messengerId : humans.find((h) => h.alive)?.id) ?? null;
  return (
    <Village.Provider
      value={{ stage: stage.current, people: humans, tick: stats?.tick ?? world?.tick ?? 0, box }}
    >
      {world?.fault && <Recovery key={world.id} world={world} />}
      <section className="qh-world" data-cinema={cinema} data-front={lastOpened.current} aria-label="World">
        {cinema && <CinemaExit leave={() => setCinema(false)} />}
        <FirmamentBar
          active={panel === 'interventions'}
          toggle={() => setPanel(panel === 'interventions' ? null : 'interventions')}
          count={humans.filter((h) => h.alive).length}
          world={world}
          stats={stats}
          weather={weather}
        />
        {flood && stage.current && (
          <FloodBar
            key={flood.calledTick}
            flood={flood}
            people={humans}
            worldId={worldId}
            now={stats?.tick ?? world?.tick ?? 0}
            stage={stage.current}
            lost={losses.places}
            report={setRefused}
            focus={() => {
              setFollowing(null);
              setAuto(false);
              setPanel(null);
            }}
            tell={() => {
              setVoiceMurmur(false);
              tellAll(
                addressMode === 'messenger' ? undefined : humans.filter((h) => h.alive).map((h) => h.id),
              );
              if (addressMode === 'messenger') setSelected(age?.messengerId ?? null);
              setPanel('voice');
            }}
          />
        )}
        {ai && ai.preset !== 'eco' && ai.mode !== 'eco' ? (
          <div className="qh-ai-float" data-map-cover>
            <AiStatusPanel status={ai} />
          </div>
        ) : null}
        <div
          className="qh-map"
          ref={host}
          data-testid="world-canvas"
          data-following={following ?? undefined}
          onPointerDownCapture={() => setAuto(false)}
          onWheelCapture={() => setAuto(false)}
        >
          {meadow && humans.length === 0 && !createAt && !panel && !showForecast && (
            <div className="qh-empty-island" data-testid="empty-island" data-map-cover>
              <strong>Who will live here?</strong>Tap open ground or choose <b>Shape a person</b> to begin in
              the meadow.
            </div>
          )}
          <Bubbles
            bubbles={bubbles}
            humans={humans}
            stage={stage.current}
            translate={translate}
            showThoughts={showThoughts}
          />
          {stage.current && <MapPins stage={stage.current} pins={pins} />}
          {herald?.pending
            ? (() => {
                const target = humans.find((h) => h.id === herald.pending!.targetId);
                const pos = target ? stage.current?.screenFor(target.x + 0.5, target.y + 0.5) : null;
                if (!pos || !target) return null;
                return (
                  <span
                    className="qh-herald-light"
                    data-testid="herald-light"
                    style={{ left: pos.x, top: pos.y }}
                    title={`The Herald waits for ${target.name}`}
                    aria-hidden="true"
                  />
                );
              })()
            : null}
          {murmurRipples.map((r) => {
            const pos = stage.current?.screenFor(r.x + 0.5, r.y + 0.5);
            if (!pos) return null;
            return (
              <span
                key={r.id}
                className={r.perceived ? 'qh-whisper-ripple' : 'qh-whisper-dissolve'}
                data-testid={r.perceived ? 'murmur-ripple' : 'murmur-dissolve'}
                style={{ left: pos.x, top: pos.y }}
                aria-hidden="true"
              />
            );
          })}
          {pressure && stage.current
            ? pressure.exoduses
                .filter((ex) => !ex.arrived)
                .map((ex) => {
                  const a = stage.current?.screenFor(ex.fromX + 0.5, ex.fromY + 0.5);
                  const b = stage.current?.screenFor(ex.toX + 0.5, ex.toY + 0.5);
                  if (!a || !b) return null;
                  return (
                    <svg
                      key={`exodus-${ex.id}`}
                      className="qh-exodus-route"
                      data-testid="exodus-route"
                      aria-label="The exodus route"
                      role="img"
                    >
                      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                      <circle cx={b.x} cy={b.y} r={6} />
                    </svg>
                  );
                })
            : null}
          {pressure && stage.current
            ? pressure.markedDoors.map((m) => {
                const pos = stage.current?.screenFor(m.x + 0.5, m.y + 0.5);
                if (!pos) return null;
                return (
                  <span
                    key={`mark-${m.persecutionId}-${m.structureId}`}
                    className="qh-map-marked"
                    data-testid="map-marked-door"
                    style={{ left: pos.x, top: pos.y }}
                    title="A marked door"
                    aria-label="A marked door"
                    role="img"
                  >
                    Marked door
                  </span>
                );
              })
            : null}
          {pressure && stage.current
            ? pressure.burnedStructures.map((b) => {
                const label = damageLabel(b, stats?.tick ?? world?.tick ?? 0);
                if (!label) return null;
                const pos = stage.current?.screenFor(b.x + 0.5, b.y + 0.5);
                if (!pos) return null;
                return (
                  <span
                    key={`burn-${b.structureId}-${b.tick}`}
                    className="qh-map-burned"
                    data-testid="map-burned-structure"
                    style={{ left: pos.x, top: pos.y }}
                    title={label}
                    aria-label={label}
                    role="img"
                  >
                    {label}
                  </span>
                );
              })
            : null}
        </div>
        {auto && shot && !pausedBy && (
          <div data-map-cover data-testid="scene-caption" className="qh-scene-caption" role="status">
            {caption(shot, (id) => names.current.get(id) ?? 'Someone')}
          </div>
        )}
        {!cinema && <Told box={box} listen={listen} />}
        <Notifications events={events} muted={auto} nameOf={(id) => names.current.get(id) ?? 'Someone'} />
        {pausedBy && speed === 0 ? (
          <PauseBanner
            news={pausedBy}
            onGoOn={() => void setWorldSpeed(pausedBy.resumeSpeed)}
            onOpenPrayer={(id) => {
              setPrayerId(id);
              setPanel('prayers');
            }}
            onDontStop={() => void dontStopForThisAgain(pausedBy)}
          />
        ) : null}
        {refused ? (
          <div className="qh-autopause" role="alert" data-testid="refused">
            <span>{refused}</span>
            <button type="button" className="qh-small" onClick={() => setRefused(null)}>
              Dismiss
            </button>
          </div>
        ) : null}
        {selected !== null ? (
          <Inspector
            key={selected}
            risen={!!flood && flood.phase !== 'waiting'}
            refugeKind={
              stage.current?.buildings.find((s) => s.id === humans.find((h) => h.id === selected)?.refugeId)
                ?.kind
            }
            inspect={inspect}
            onTalk={() => {
              tellAll(undefined);
              setVoiceMurmur(false);
              setPanel('voice');
            }}
            worldId={worldId}
            humanId={selected}
            onClose={() => setSelected(null)}
            onFollow={(id) => {
              setAuto(false);
              setFollowing(id);
            }}
            following={following === selected}
          />
        ) : null}
        {selectedObject ? (
          <ObjectInspector
            worldId={worldId}
            object={selectedObject}
            world={world}
            moveMode={moveMode}
            moveDest={moveDest}
            onMoveThis={() => {
              setSelected(null);
              setMoveMode(true);
              setMoveDest(null);
            }}
            onCancelMove={() => {
              setMoveMode(false);
              setMoveDest(null);
            }}
            onClose={() => {
              setSelectedObject(null);
              setMoveMode(false);
              setMoveDest(null);
            }}
            onMoved={() => {
              setSelectedObject(null);
              setMoveMode(false);
              setMoveDest(null);
              void api
                .get<PinView[]>(`/worlds/${worldId}/pins`)
                .then(setPins)
                .catch(() => undefined);
            }}
          />
        ) : null}
        {createAt ? (
          <CreateHumanDialog
            worldId={worldId}
            tile={createAt}
            onClose={() => setCreateAt(null)}
            onCreated={(id) => {
              setCreateAt(null);
              inspect(id);
              // Refresh right away: a paused world emits no further WS delta, so
              // the new person must appear without waiting for the next event.
              void api
                .get<HumanView[]>(`/worlds/${worldId}/humans`)
                .then(showHumans)
                .catch(() => undefined);
            }}
          />
        ) : null}
        <Dock
          unread={box.count}
          camera={
            <CameraControls
              stage={stage}
              auto={auto}
              setAuto={setAuto}
              selected={selected}
              following={following}
              follow={setFollowing}
              cinema={() => setCinema(true)}
              leaveTalk={() => {
                if (panel === 'voice') setPanel(null);
              }}
            />
          }
          active={panel}
          open={(next) => {
            if (next === 'voice') setVoiceMurmur(false);
            if (next === 'prayers') setPrayerId(null);
            setPanel(next);
            if (next === 'voice' && selected == null && box.count > 0) setInbox(true);
          }}
          canShape={!!meadow || humans.length > 0}
          shape={() => {
            const first = humans[0];
            setCreateAt(meadow ?? (first ? [first.x, first.y] : null));
          }}
          water={!!flood}
          years={() => !flood && setShowFastForward(true)}
          translate={translate}
          thoughts={showThoughts}
          toggle={toggleUi}
        />
        {panel ? (
          <Drawer key={panel}>
            {panel === 'interventions' && (
              <InterventionsPanel
                worldId={worldId}
                now={stats?.tick ?? world?.tick ?? 0}
                revision={acts + (stats?.interventions ?? 0)}
                close={() => setPanel(null)}
                person={(id) => {
                  setPanel(null);
                  inspect(id);
                }}
                visit={(x, y) => {
                  setFollowing(null);
                  setAuto(false);
                  setPanel(null);
                  requestAnimationFrame(() => stage.current?.visit(x, y, coveredRects()));
                }}
              />
            )}
            {panel === 'wonders' && world && (
              <WondersPanel
                worldId={worldId}
                people={humans}
                selected={selected}
                stage={stage.current}
                vows={world.vows}
                flood={!!flood}
                revision={acts + (stats?.interventions ?? 0)}
                close={() => setPanel(null)}
                vowsPanel={() => setPanel('vows')}
              />
            )}
            {panel === 'atlas' && (
              <Atlas
                inspect={(id) => {
                  setPanel(null);
                  inspect(id);
                }}
                speak={(id) => {
                  inspect(id);
                  setVoiceMurmur(false);
                  setPanel('voice');
                }}
                pins={pins}
                pressure={pressure}
                key={siteId ?? 'atlas'}
                siteId={siteId}
                world={worldId}
                host={host.current}
                weather={weather}
                close={() => setPanel(null)}
                visit={() => {
                  setFollowing(null);
                  setAuto(false);
                }}
              />
            )}
            {panel === 'voice' && inbox ? (
              <VoiceInbox
                tick={stats?.tick ?? world?.tick ?? 0}
                box={box}
                listen={listen}
                close={() => setPanel(null)}
                back={() => setInbox(false)}
              />
            ) : panel === 'voice' ? (
              <Voice
                box={box}
                list={() => setInbox(true)}
                audience={allListeners}
                key={
                  voiceMurmur
                    ? 'murmur'
                    : allListeners
                      ? 'all:' + allListeners.join(',')
                      : (listenerId ?? 'empty')
                }
                worldId={worldId}
                humanId={listenerId}
                messenger={addressMode === 'messenger' ? (age?.messengerId ?? null) : undefined}
                murmur={voiceMurmur}
                tick={stats?.tick ?? world?.tick ?? 0}
                skipping={!!eraProgress}
                typingDelay={typingDelay}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'prayers' ? (
              <PrayersInbox
                onClose={() => setPanel(null)}
                worldId={worldId}
                openId={prayerId}
                onAnswer={(humanId) => {
                  setSelected(humanId);
                  setVoiceMurmur(false);
                  setPanel('voice');
                }}
              />
            ) : null}
            {panel === 'vows' ? (
              <VowsPanel
                worldId={worldId}
                world={world}
                addressMode={addressMode}
                onWorld={setWorld}
                onAddressMode={setAddressMode}
                onAge={setAge}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'signs' ? (
              <SignsPanel
                worldId={worldId}
                onPick={(object) => {
                  setSelectedObject(object);
                  setMoveMode(false);
                  setMoveDest(null);
                  setPanel(null);
                }}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'herald' ? (
              <HeraldPanel
                worldId={worldId}
                humans={humans}
                herald={herald}
                onHerald={setHerald}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'covenant' ? <CovenantPanel onClose={() => setPanel(null)} worldId={worldId} /> : null}
            {panel === 'ledger' ? <LedgerPanel onClose={() => setPanel(null)} worldId={worldId} /> : null}
            {panel === 'charts' ? (
              <Charts
                revision={acts + (stats?.interventions ?? 0)}
                onClose={() => setPanel(null)}
                worldId={worldId}
                humanId={selected}
              />
            ) : null}
            {panel === 'peoples' ? (
              <PeoplesPanel
                atlas={() => {
                  setSiteId(null);
                  setPanel('atlas');
                }}
                worldId={worldId}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'stories' ? <StoryViewer worldId={worldId} onClose={() => setPanel(null)} /> : null}
            {panel === 'murmur' ? (
              <MurmurPanel
                worldId={worldId}
                initial={murmur}
                onOpenThread={() => {
                  setVoiceMurmur(true);
                  setPanel('voice');
                }}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'messenger' ? (
              <MessengerPanel
                worldId={worldId}
                humans={humans}
                age={age}
                addressMode={addressMode}
                onAddressMode={setAddressMode}
                onAge={(next) => {
                  setAge(next);
                  // Choosing a messenger flips StatsView.followers from null to the
                  // new messenger's follower count (the chosen person follows).
                  setStats((prev) =>
                    prev && prev.followers === null && next.messengerId !== null
                      ? { ...prev, followers: 1 }
                      : prev,
                  );
                }}
                onClose={() => setPanel(null)}
              />
            ) : null}
            {panel === 'previously' && (
              <Previously
                worldId={worldId}
                stats={stats}
                close={() => setPanel(null)}
                open={setPanel}
                read={(id) => {
                  setPrayerId(id);
                  setPanel('prayers');
                }}
              />
            )}
            {panel === 'chronicle' ? (
              <ChronicleReader
                inspect={(id) => {
                  setPanel(null);
                  inspect(id);
                }}
                visit={() => {
                  setFollowing(null);
                  setAuto(false);
                }}
                recap={() => setPanel('previously')}
                worldId={worldId}
                onClose={() => setPanel(null)}
              />
            ) : null}
          </Drawer>
        ) : null}
        {passed && !panel && (
          <Drawer>
            <YearsPassed
              worldId={worldId}
              start={passed.start}
              end={passed.end}
              close={() => setPassed(null)}
              open={setPanel}
              inspect={inspect}
              visit={() => {
                setPassed(null);
                setFollowing(null);
                setAuto(false);
                stage.current?.view('village', []);
              }}
            />
          </Drawer>
        )}
        {showFastForward ? (
          <FastForwardDialog
            worldId={worldId}
            progress={eraProgress}
            onStart={() => {
              beforeYears.current = {
                year: stats?.calendar.year ?? world?.year ?? 1,
                tick: stats?.tick ?? world?.tick ?? 0,
                people: humansRef.current.filter((h) => h.alive).map(({ id, name }) => ({ id, name })),
              };
              endYears.current = null;
              setAuto(false);
              setPassed(null);
            }}
            onClose={() => setShowFastForward(false)}
            onDone={(w) => {
              const start = beforeYears.current;
              if (start) {
                setPanel(null);
                setShowForecast(false);
                lastOpened.current = 'panel';
                setPassed({
                  start,
                  end: endYears.current ?? { fromYear: start.year, toYear: w.year, population: w.population },
                });
                beforeYears.current = null;
              }
              setWorld(w);
              setEraProgress(null);
              setShowFastForward(false);
            }}
          />
        ) : null}
        <TimeBar
          speed={speed}
          onSpeed={(s) => void setWorldSpeed(s)}
          onForecast={() => {
            setPanel(null);
            setShowForecast((v) => !v);
          }}

          eraRunning={eraProgress !== null || (world?.eraRunning ?? false)}
        />
        {showForecast ? (
          <ForecastPanel sound={sound} worldId={worldId} onClose={() => setShowForecast(false)} />
        ) : null}
      </section>
    </Village.Provider>
  );
}
