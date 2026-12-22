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
import { PIN_GLYPH, pinStyle, pinTitle } from '../render/pins.js';
import { MurmurPanel } from './MurmurPanel.js';
import { MessengerPanel } from './MessengerPanel.js';
import { VowsPanel } from './VowsPanel.js';
import { SignsPanel } from './SignsPanel.js';
import { HeraldPanel } from './HeraldPanel.js';
import { ObjectInspector } from './ObjectInspector.js';
import { FastForwardDialog } from './FastForwardDialog.js';
import { ChronicleReader } from './ChronicleReader.js';
import { Charts } from './Charts.js';
import { bubbleFromEvent, pruneBubbles, type Bubble } from '../render/bubbles.js';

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
  const humansRef = useRef<HumanView[]>([]);
  const [selected, setSelected] = useState<number | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('human');
    const id = raw ? Number(raw) : NaN;
    return Number.isFinite(id) ? id : null;
  });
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
  const [panel, setPanel] = useState<'voice' | 'prayers' | 'covenant' | 'ledger' | 'charts' | 'peoples' | 'stories' | 'murmur' | 'messenger' | 'chronicle' | 'vows' | 'signs' | 'herald' | null>(null);
  const [herald, setHerald] = useState<HeraldView | null>(null);
  const [selectedObject, setSelectedObject] = useState<SignObjectView | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [moveDest, setMoveDest] = useState<[number, number] | null>(null);
  const moveModeRef = useRef(false);
  const [pins, setPins] = useState<PinView[]>([]);
  const [murmur, setMurmur] = useState<MurmurView | null>(null);
  const [pressure, setPressure] = useState<PressureView | null>(null);
  const [murmurRipples, setMurmurRipples] = useState<Array<{ id: number; x: number; y: number; perceived: boolean; until: number }>>([]);
  const [voiceMurmur, setVoiceMurmur] = useState(false);
  const [age, setAge] = useState<AgeState | null>(null);
  const [addressMode, setAddressMode] = useState<'anyone' | 'messenger'>('anyone');
  const [eraProgress, setEraProgress] = useState<{ fraction: number; year: number } | null>(null);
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
    void s.mount(host.current!).then(() => {
      if (cancelled) return;
      const ws = new WorldSocket(worldId);
      socket.current = ws;
      ws.subscribe((msg: WorldSocketMessage) => {
        s.receive(msg);
        if (msg.t === 'hello') {
          const hello = msg as unknown as { world: WorldSummary; map: StaticMap; stats: StatsView; dyn: { animals: AnimalView[]; weather: WeatherNow; humans?: HumanView[]; structures?: StructureView[]; murmur?: MurmurView; age?: AgeState; pressure?: PressureView } };
          setWorld(hello.world);
          setAddressMode(hello.world.vows?.addressMode ?? 'anyone');
          if (hello.dyn.age) setAge(hello.dyn.age);
          setStats(hello.stats);
          setWeather(hello.dyn.weather);
          setSpeed(hello.world.speed);
          setPausedBy(hello.world.pausedBy ?? null);
          setMeadow(hello.map.meadow);
          s.setMap(hello.map);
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
          const delta = msg as unknown as { animals?: AnimalView[]; weather?: WeatherNow; humans?: HumanView[]; structures?: StructureView[]; pressure?: PressureView };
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
          setPausedBy(now.pausedBy ?? null);
        } else if (msg.t === 'era') {
          const e = msg as unknown as { fraction: number; year: number };
          setEraProgress({ fraction: e.fraction, year: e.year });
        } else if (msg.t === 'event') {
          const ev = (msg as unknown as { event: SimEvent }).event;
          setEvents((prev) => [...prev.slice(-200), ev]);
          const bubble = bubbleFromEvent(ev, Date.now());
          if (bubble) setBubbles((prev) => [...prev.slice(-11), bubble]);
          // P7.7: era progress is driven by WS `era` messages; refresh the summary at the end.
          if (ev.type === 'era.started') {
            setEraProgress({ fraction: 0, year: (ev as unknown as { fromYear?: number }).fromYear ?? 1 });
          } else if (ev.type === 'era.finished') {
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
                { id: Date.now() + Math.random(), x: h.x, y: h.y, perceived: w.perceived, until: Date.now() + 4000 },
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
      setSelected(id);
    });
    s.onTileClick((x, y) => {
      if (moveModeRef.current) setMoveDest([x, y]);
      else setCreateAt([x, y]);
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
    stage.current?.follow(following);
  }, [following]);

  /** The page shows the new speed when the server says so (`speed`), so the two never disagree. */
  async function setWorldSpeed(next: SpeedIndex) {
    await api.post<WorldSummary>(`/worlds/${worldId}/control`, { speed: next }).catch((err: Error) => setRefused(err.message));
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
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        void setWorldSpeed(speed === 0 ? (pausedBy?.resumeSpeed ?? 1) : 0);
      } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
        void setWorldSpeed(Number(e.code.slice(5)) as SpeedIndex);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [speed, pausedBy, worldId]);

  return (
    <section className="qh-world" aria-label="World">
      <FirmamentBar world={world} stats={stats} weather={weather} />
      <AiStatusPanel status={ai} />
      <div className="qh-map" ref={host} data-testid="world-canvas">
        <Bubbles
          bubbles={bubbles}
          humans={humans}
          stage={stage.current}
          translate={translate}
          showThoughts={showThoughts}
        />
        {pins.map((pin) => {
          const pos = stage.current?.screenFor(pin.x + 0.5, pin.y + 0.5);
          if (!pos) return null;
          const style = pinStyle(pin, pos);
          return (
            <span
              key={`${pin.kind}-${pin.id}`}
              className="qh-map-pin"
              data-testid="map-pin"
              data-pin-kind={pin.kind}
              style={{ left: style.left, top: style.top, color: style.color }}
              title={pinTitle(pin)}
            >
              <span aria-hidden="true">{PIN_GLYPH[pin.kind]}</span> {pin.label}
            </span>
          );
        })}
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
              const pos = stage.current?.screenFor(b.x + 0.5, b.y + 0.5);
              if (!pos) return null;
              return (
                <span
                  key={`burn-${b.structureId}-${b.tick}`}
                  className="qh-map-burned"
                  data-testid="map-burned-structure"
                  style={{ left: pos.x, top: pos.y }}
                  title={`Burned ${b.kind.replace(/_/g, ' ')}`}
                  aria-label={`Burned ${b.kind.replace(/_/g, ' ')}`}
                  role="img"
                >
                  Burned {b.kind.replace(/_/g, ' ')}
                </span>
              );
            })
          : null}
      </div>
      <Notifications events={events} nameOf={(id) => names.current.get(id) ?? 'Someone'} />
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
          worldId={worldId}
          humanId={selected}
          onClose={() => setSelected(null)}
          onFollow={(id) => setFollowing(id)}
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
            setSelected(id);
            // Refresh right away: a paused world emits no further WS delta, so
            // the new person must appear without waiting for the next event.
            void api
              .get<HumanView[]>(`/worlds/${worldId}/humans`)
              .then(showHumans)
              .catch(() => undefined);
          }}
        />
      ) : null}
      <p className="qh-hint" data-testid="human-count">
        {humans.filter((h) => h.alive).length} people · click one to watch, click empty ground to shape a new person
      </p>
      <div className="qh-view-toggles">
        <button
          type="button"
          className="qh-small"
          data-testid="open-shape-person"
          disabled={!meadow && humans.length === 0}
          onClick={() => {
            const spot = meadow ?? (humans[0] ? ([humans[0].x, humans[0].y] as [number, number]) : null);
            if (spot) setCreateAt(spot);
          }}
        >
          Shape a person
        </button>
        <button
          type="button"
          className="qh-small"
          data-testid="translate-toggle"
          aria-pressed={translate}
          onClick={() => void toggleUi('translate', !translate)}
        >
          {translate ? 'Translate: on' : 'Translate: off'}
        </button>
        <button
          type="button"
          className="qh-small"
          data-testid="thoughts-toggle"
          aria-pressed={showThoughts}
          onClick={() => void toggleUi('showThoughts', !showThoughts)}
        >
          {showThoughts ? 'Thoughts: on' : 'Thoughts: off'}
        </button>
      </div>
      <div className="qh-view-toggles qh-creator-bar">
        <button
          type="button"
          className="qh-small"
          data-testid="open-voice"
          onClick={() => {
            setVoiceMurmur(false);
            setPanel('voice');
          }}
        >
          Voice
        </button>
        <button
          type="button"
          className="qh-small"
          data-testid="open-prayers"
          onClick={() => {
            setPrayerId(null);
            setPanel('prayers');
          }}
        >
          Prayers
        </button>
        <button type="button" className="qh-small" data-testid="open-covenant" onClick={() => setPanel('covenant')}>
          Covenant
        </button>
        <button type="button" className="qh-small" data-testid="open-vows" onClick={() => setPanel('vows')}>
          Vows
        </button>
        <button type="button" className="qh-small" data-testid="open-signs" onClick={() => setPanel('signs')}>
          Signs
        </button>
        <button type="button" className="qh-small" data-testid="open-herald" onClick={() => setPanel('herald')}>
          Herald
        </button>
        <button type="button" className="qh-small" data-testid="open-ledger" onClick={() => setPanel('ledger')}>
          Ledger
        </button>
        <button type="button" className="qh-small" data-testid="open-charts" onClick={() => setPanel('charts')}>
          Charts
        </button>
        <button type="button" className="qh-small" data-testid="open-peoples" onClick={() => setPanel('peoples')}>
          Peoples
        </button>
        <button type="button" className="qh-small" data-testid="open-stories" onClick={() => setPanel('stories')}>
          Stories
        </button>
        <button type="button" className="qh-small" data-testid="open-murmur" onClick={() => setPanel('murmur')}>
          Murmur
        </button>
        <button type="button" className="qh-small" data-testid="open-messenger" onClick={() => setPanel('messenger')}>
          Messenger
        </button>
        <button type="button" className="qh-small" data-testid="open-chronicle" onClick={() => setPanel('chronicle')}>
          Chronicle
        </button>
        <button
          type="button"
          className="qh-small"
          data-testid="open-fast-forward"
          onClick={() => setShowFastForward(true)}
        >
          Let years pass…
        </button>
        {['rain', 'calm', 'heal', 'bless_harvest'].map((kind) => {
          const peopleBlocked = kind === 'heal' && (world?.vows.worldNotPeople ?? false);
          const blocked = (world?.vows.noWonders ?? true) || peopleBlocked;
          const reason = world?.vows.noWonders
            ? 'You vowed: no wonders.'
            : peopleBlocked
              ? 'You vowed: world, not people.'
              : 'Ask for a wonder.';
          return (
            <button
              key={kind}
              type="button"
              className="qh-small"
              data-testid={`miracle-${kind}`}
              disabled={blocked}
              title={reason}
              onClick={() =>
                void api
                  .post(`/worlds/${worldId}/miracles`, { kind, targetId: selected })
                  .catch((err: Error) => setRefused(err.message))
              }
            >
              {kind.replace('_', ' ')}
            </button>
          );
        })}
      </div>
      {panel === 'voice' ? (
        <Voice
          worldId={worldId}
          humanId={selected ?? humans[0]?.id ?? null}
          murmur={voiceMurmur}
          typingDelay={typingDelay}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel === 'prayers' ? (
        <PrayersInbox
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
      {panel === 'covenant' ? <CovenantPanel worldId={worldId} /> : null}
      {panel === 'ledger' ? <LedgerPanel worldId={worldId} /> : null}
      {panel === 'charts' ? <Charts worldId={worldId} humanId={selected} /> : null}
      {panel === 'peoples' ? <PeoplesPanel worldId={worldId} onClose={() => setPanel(null)} /> : null}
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
            setStats((prev) => (prev && prev.followers === null && next.messengerId !== null ? { ...prev, followers: 1 } : prev));
          }}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel === 'chronicle' ? <ChronicleReader worldId={worldId} onClose={() => setPanel(null)} /> : null}
      {showFastForward ? (
        <FastForwardDialog
          worldId={worldId}
          progress={eraProgress}
          onClose={() => setShowFastForward(false)}
          onDone={(w) => {
            setWorld(w);
            setEraProgress(null);
            setShowFastForward(false);
          }}
        />
      ) : null}
      <TimeBar
        speed={speed}
        onSpeed={(s) => void setWorldSpeed(s)}
        onForecast={() => setShowForecast((v) => !v)}
        onFastForward={() => setShowFastForward(true)}
        eraRunning={eraProgress !== null || (world?.eraRunning ?? false)}
      />
      {showForecast ? <ForecastPanel worldId={worldId} onClose={() => setShowForecast(false)} /> : null}
    </section>
  );
}
