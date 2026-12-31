import { ACT_LABELS, type InterventionAct } from '@qh/contracts';
import { recountInterventions } from '../creator/interventions.js';
import {
  clipText,
  DEFAULT_WORLD_CONFIG,
  SPEED_TICKS_PER_SECOND,
  calendarAt,
  type MindRequest,
  type MindResult,
  type PauseNews,
  type SimEvent,
  newsText,
  type SpeedIndex,
  type WorldConfig,
  type WorldFaultView,
  type WorldSummary,
  type SnapshotDiagnosticsView,
} from '@qh/contracts';
import { Sim, biomeName, needsText, peopleFaith, signMoveSummary, worldAwareness } from '@qh/sim';
import type { CreatorMessageInput, Human } from '@qh/sim';
import type { Db } from '../db/db.js';
import type { MindService } from '../ai/mindService.js';
import { insertWorldFile } from '../export/import.js';
import { pauseFor } from './autoPause.js';
import { pruneRetention, replayUndeliveredCreatorMessages } from './durability.js';
import { latestValidSnapshot, snapshotDiagnostics } from './diagnostics.js';
import { newWorldId } from './ids.js';

export { newWorldId } from './ids.js';

export interface RunnerHost {
  db: Db;
  now: () => number;
  /** the AI mind service; absent in sim-only tests */
  mind?: MindService;
  /** the live settings, for auto-pause; absent means "never auto-pause" */
  settings?: () => { ui: { autoPause: Record<string, boolean> } };
}

/** C-SPEED: real time one turn of the timer may take, so requests, the page and Pause are answered in between. */
const TURN_MS = 80;

/** C-TALK: only the Creator's own words ask for these, so their answers may land while the world is paused. */
const CONVERSATION: ReadonlySet<MindRequest['kind']> = new Set(['REPLY', 'COMPILE', 'MURMUR_CHAT']);

/**
 * Paces one world: convert elapsed real time into ticks, step in chunks, persist snapshots and events,
 * and hand events to subscribers. Never waits for anything.
 */
/** The day.started payload carries the day that begins now. */
function dayIndexFromPayload(payload: Record<string, unknown>): number {
  return typeof payload.dayIndex === 'number' ? payload.dayIndex : 0;
}

/** Normalize persisted config JSON without letting a malformed field abort loading other worlds. */
function normalizeLoadedConfig(raw: Partial<WorldConfig>, fallbackName: string): WorldConfig {
  const size = raw.size === 'S' || raw.size === 'M' || raw.size === 'L' ? raw.size : DEFAULT_WORLD_CONFIG.size;
  const vows = raw.vows && typeof raw.vows === 'object' ? raw.vows : undefined;
  const murmur = raw.murmur && typeof raw.murmur === 'object' ? raw.murmur : undefined;
  const base: WorldConfig = {
    ...DEFAULT_WORLD_CONFIG,
    ...raw,
    name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : fallbackName || DEFAULT_WORLD_CONFIG.name,
    seed: typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? raw.seed >>> 0 : 0,
    size,
    vows: {
      ...DEFAULT_WORLD_CONFIG.vows,
      ...(vows ?? {}),
      addressMode: vows?.addressMode === 'messenger' ? 'messenger' : 'anyone',
    },
    murmur: { ...DEFAULT_WORLD_CONFIG.murmur, ...(murmur ?? {}) },
    sigil: raw.sigil ?? DEFAULT_WORLD_CONFIG.sigil,
  };
  return base;
}

export class WorldRunner {
  sim: Sim;
  speed: SpeedIndex = 0;
  private lastPumpMs: number;
  // The event's messageId names the question. Keep each answer's own row id
  // until every subscriber has seen this batch, without changing replay data.
  private readonly replyIds = new WeakMap<SimEvent, number>();

  replyId(event: SimEvent): number {
    return this.replyIds.get(event) ?? 0;
  }

  private listeners: Array<(events: SimEvent[]) => void> = [];
  private eraListeners: Array<(fraction: number, year: number) => void> = [];
  private speedListeners: Array<(speed: SpeedIndex, pausedBy: PauseNews | null) => void> = [];
  /** C-AUTOPAUSE: why the world stopped itself; null once it runs again. */
  pausedBy: PauseNews | null = null;
  /** ext: r5 C-RELIABILITY — set when this world failed; non-null blocks running until recovery. */
  fault: WorldFaultView | null = null;
  /** true while an era (fast-forward) is running; the pump is frozen */
  eraRunning = false;
  private lastSnapshotDay = -1;
  private timer: NodeJS.Timeout | null = null;
  private dispatching = false;
  ticksThisSecond = 0;
  private secondMark: number;
  /** mind requests created in the last five real minutes, for createdPerMin */
  private createdTimes: number[] = [];
  /** results whose creation tick is not yet behind the boundary */
  private deferredResults: MindResult[] = [];
  private createdTickById = new Map<string, number>();
  /** fractional tick carry so slow speeds advance on a 100 ms timer */
  private tickAcc = 0;

  constructor(
    private host: RunnerHost,
    public readonly id: string,
    public readonly createdAt: string,
    sim: Sim,
    private config: WorldConfig,
  ) {
    this.sim = sim;
    this.lastPumpMs = host.now();
    this.secondMark = host.now();
    // A restored world resumes on the day of its snapshot: the next auto
    // snapshot waits for a new game day (never overwrites the crash boundary).
    this.lastSnapshotDay = calendarAt(sim.tick).dayIndex;
    recountInterventions(host.db, id, sim);
  }

  get mind(): MindService | undefined {
    return this.host.mind;
  }

  private safeTick(): number {
    const tick = this.sim?.state?.tick;
    return typeof tick === 'number' && Number.isFinite(tick) ? tick : 0;
  }

  /** ext: r5 C-RELIABILITY — isolate a failure in this world, pause it and keep diagnostics. */
  private noteError(err: unknown, fallbackCode: string): void {
    const error = err instanceof Error ? err : new Error(String(err));
    const rawCode = (err as { code?: unknown } | null)?.code;
    const code = typeof rawCode === 'string' && rawCode.length > 0 ? rawCode : fallbackCode;
    const previousCount = this.fault?.count ?? 0;
    this.fault = {
      code,
      message: error.message.slice(0, 500) || fallbackCode,
      tick: this.safeTick(),
      at: new Date(this.host.now()).toISOString(),
      count: previousCount + 1,
      ...(error.stack ? { stack: error.stack.slice(0, 2000) } : {}),
    };
    this.speed = 0;
    this.tickAcc = 0;
    this.pausedBy = null;
    this.lastPumpMs = this.host.now();
    // Keep the live world consistent with the last durable snapshot while
    // preserving the fault diagnostics; full recovery also takes back rows
    // written after that snapshot.
    this.restoreSnapshotMemory();
    this.notifySpeed();
  }

  private restoreSnapshotMemory(): boolean {
    try {
      const found = latestValidSnapshot(this.host.db, this.id, 3);
      if (!found.valid) return false;
      this.sim = found.valid.sim;
      this.lastSnapshotDay = calendarAt(this.sim.tick).dayIndex;
      return true;
    } catch {
      return false;
    }
  }

  /** ext: r5 C-RELIABILITY — restore the latest valid snapshot, replay undelivered messages and clear the fault. */
  recover(): boolean {
    if (!this.fault) return true;
    try {
      const found = latestValidSnapshot(this.host.db, this.id, 20);
      if (!found.valid) return false;
      // Remove proven-unusable newer snapshots so recovery leaves the newest row valid.
      this.host.db.prepare('DELETE FROM snapshots WHERE world_id = ? AND tick > ?').run(this.id, found.valid.row.tick);
      this.sim = found.valid.sim;
      this.deferredResults = [];
      this.createdTickById.clear();
      this.tickAcc = 0;
      this.lastPumpMs = this.host.now();
      this.lastSnapshotDay = calendarAt(this.sim.tick).dayIndex;
      this.fault = null;
      replayUndeliveredCreatorMessages(this.host.db, this, found.valid.row.tick);
      this.pausedBy = null;
      this.speed = 0;
      this.notifySpeed();
      return true;
    } catch (err) {
      this.noteError(err, 'recovery_error');
      return false;
    }
  }

  diagnostics(): SnapshotDiagnosticsView {
    return snapshotDiagnostics(this.host.db, this);
  }

  private notifyEvents(events: SimEvent[]): void {
    for (const listener of this.listeners) {
      try {
        listener(events);
      } catch {
        // A bad subscriber must not stop the world or other subscribers.
      }
    }
  }

  private notifySpeed(): void {
    for (const listener of this.speedListeners) {
      try {
        listener(this.speed, this.pausedBy);
      } catch {
        // Isolate subscribers.
      }
    }
  }

  private notifyEra(fraction: number, year: number): void {
    for (const listener of this.eraListeners) {
      try {
        listener(fraction, year);
      } catch {
        // Isolate subscribers.
      }
    }
  }

  setSpeed(speed: SpeedIndex): void {
    // A faulted world stays paused until an explicit recovery.
    if (this.fault && speed !== 0) return;
    // Snapshot when pausing (C-SIM autosave on pause), unless the world is faulted.
    if (speed === 0 && this.speed !== 0 && !this.fault) {
      try {
        this.snapshot('pause');
      } catch (err) {
        this.noteError(err, 'snapshot_error');
        return;
      }
    }
    const changed = speed !== this.speed;
    this.speed = speed;
    if (speed !== 0) this.pausedBy = null;
    this.lastPumpMs = this.host.now();
    this.tickAcc = 0;
    if (changed) this.notifySpeed();
  }

  /** C-WS: every change of speed, whoever made it, with the reason when the world paused itself. */
  onSpeed(cb: (speed: SpeedIndex, pausedBy: PauseNews | null) => void): () => void {
    this.speedListeners.push(cb);
    return () => {
      this.speedListeners = this.speedListeners.filter((l) => l !== cb);
    };
  }

  /** C-AUTOPAUSE: stop the running world when something the player chose to be told about has happened. */
  private pauseForNews(events: readonly SimEvent[]): void {
    if (this.speed === 0 || this.eraRunning || !this.host.settings) return;
    const news = pauseFor(this.sim.state, events, this.host.settings().ui.autoPause);
    if (!news) return;
    this.pausedBy = { ...news, resumeSpeed: this.speed };
    this.setSpeed(0);
  }

  onEvents(cb: (events: SimEvent[]) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  /** Era progress: fraction 0..1 and the era year reached. */
  onEra(cb: (fraction: number, year: number) => void): () => void {
    this.eraListeners.push(cb);
    return () => {
      this.eraListeners = this.eraListeners.filter((l) => l !== cb);
    };
  }

  /**
   * P7.2 / C-ERA: run an era of `years` (1..1000) off the request path, via
   * setImmediate, with progress on the era listeners. The world is paused for
   * the duration and resumes paused (S12).
   */
  async runEra(years: number): Promise<WorldSummary> {
    if (this.fault) throw new Error('world_faulted');
    if (this.eraRunning) throw new Error('era_running');
    if (!Number.isInteger(years) || years < 1 || years > 1000) throw new Error('invalid_input');
    this.setSpeed(0);
    this.eraRunning = true;
    const fromYear = calendarAt(this.sim.tick).year;
    try {
      await new Promise<void>((resolve, reject) => {
        setImmediate(() => {
          try {
            const res = this.sim.runEra(years, (fraction) => {
              const year = fromYear + Math.max(0, Math.min(years - 1, Math.round(fraction * years) - 1));
              this.notifyEra(fraction, year);
            });
            this.persistEvents(res.events);
            this.notifyEvents(res.events);
            if (res.mindRequests.length > 0) this.host.mind?.submit(this.id, res.mindRequests);
            // Eco (and any already-resolved) era chronicle/biography results apply
            // right away so the chronicle has entries when the world pauses.
            if (this.host.mind) this.applyMinds();
            this.snapshot('era');
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
    } catch (err) {
      this.noteError(err, 'era_error');
      throw err;
    } finally {
      this.eraRunning = false;
    }
    return this.summary();
  }

  /**
   * The pacing core. `nowMs` is injectable so tests can stall the clock. `turnMs` is the real time this call
   * may spend; it always does at least one game hour, and what it didn't get to waits for the next turn.
   */
  pump(nowMs: number = this.host.now(), turnMs = Infinity): number {
    if (this.fault || this.dispatching || this.eraRunning) return 0;
    this.dispatching = true;
    try {
      const perSecond = SPEED_TICKS_PER_SECOND[this.speed];
      if (perSecond === 0) {
        this.lastPumpMs = nowMs;
        this.tickAcc = 0;
        this.answerWhilePaused(nowMs);
        return 0;
      }
      const elapsedS = Math.max(0, (nowMs - this.lastPumpMs) / 1000);
      this.lastPumpMs = nowMs;
      // Keep the fractional remainder: 1x is 2.4 ticks/s and the timer fires
      // every 100 ms, so dropping the fraction would mean never advancing.
      // Catch-up is capped at one second's worth of ticks, so a long stall
      // never spirals.
      this.tickAcc += elapsedS * perSecond;
      let due = Math.floor(this.tickAcc);
      this.tickAcc -= due;
      if (due > perSecond) {
        due = Math.floor(perSecond);
        this.tickAcc = 0;
      }
      let remaining = due;
      let total = 0;
      const turnStart = performance.now();
      this.feedPacing(nowMs);
      // C-SPEED: everything one pump writes is one commit, not one per thought, reply and event.
      this.host.db.tx(() => {
        while (remaining > 0) {
          // Mind results only land on game-hour boundaries (C-SIM).
          if (this.speed !== 0 && this.sim.tick % 6 === 0) this.applyMinds();
          // Pause or a speed change must land promptly, not after the whole
          // catch-up chunk: the chunk can be a second of max-speed ticks.
          if (this.speed === 0) break;
          const chunk = Math.min(remaining, 6 - (this.sim.tick % 6));
          const events = this.sim.step(chunk);
          this.persistEvents(events);
          this.notifyEvents(events);
          this.submitMinds(nowMs);
          this.feedPacing(nowMs);
          remaining -= chunk;
          total += chunk;
          if (performance.now() - turnStart >= turnMs) {
            // The one-second cap above keeps this from piling up.
            this.tickAcc += remaining;
            break;
          }
        }
      });
      this.ticksThisSecond += total;
      if (nowMs - this.secondMark >= 1000) {
        this.ticksThisSecond = total;
        this.secondMark = nowMs;
      }
      if (total > 0) this.maybeSnapshot();
      return total;
    } catch (err) {
      // ext: r5 C-RELIABILITY — one bad world pauses with diagnostics; the server and other worlds continue.
      this.noteError(err, 'pump_error');
      return 0;
    } finally {
      this.dispatching = false;
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      try {
        this.pump(this.host.now(), TURN_MS);
      } catch (err) {
        this.noteError(err, 'timer_error');
      }
    }, 100);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.fault) return; // never overwrite the last good snapshot with a faulted state
    try {
      this.snapshot('shutdown');
    } catch (err) {
      this.noteError(err, 'shutdown_error');
    }
  }

  /** Expire and apply mind results at a game-hour boundary. */
  private applyMinds(): void {
    const mind = this.host.mind;
    const expired = this.sim.expireMindRequests();
    for (const req of expired) {
      this.host.db
        .prepare(
          `INSERT OR REPLACE INTO mind_log (world_id, request_id, kind, output_json, source, created_tick, applied_tick)
           VALUES (?, ?, ?, 'null', 'expired', ?, NULL)`,
        )
        .run(this.id, req.id, req.kind, req.createdTick);
      this.createdTickById.delete(req.id);
    }
    if (!mind) return;
    const inHand = [...mind.drainResults(this.id), ...this.deferredResults];
    this.deferredResults = [];
    const ready: MindResult[] = [];
    for (const result of inHand) {
      const created = this.createdTickById.get(result.requestId) ?? -1;
      // A request created during hour H applies at the start of hour H+1 (C-SIM).
      if (created >= this.sim.tick && created >= 0) this.deferredResults.push(result);
      else ready.push(result);
    }
    for (const result of ready) this.applyMind(result);
  }

  private applyMind(result: MindResult): void {
    // Late results for requests that already expired are ignored.
    if (!this.sim.state.mindRequests.some((r) => r.id === result.requestId)) return;
    const events = this.sim.applyMindResult(result);
    this.host.db
      .prepare('UPDATE mind_log SET applied_tick = ? WHERE world_id = ? AND request_id = ?')
      .run(this.sim.tick, this.id, result.requestId);
    this.createdTickById.delete(result.requestId);
    if (events.length > 0) {
      this.persistEvents(events);
      this.notifyEvents(events);
    }
  }

  /**
   * C-TALK: time stands still, but people and the Murmur still answer the Creator. Every other result waits for the
   * next game hour. The snapshot is replaced in the same commit, so a restart keeps what was said and never repeats it.
   */
  private answerWhilePaused(nowMs: number): void {
    const mind = this.host.mind;
    if (!mind || !this.sim.state.mindRequests.some((r) => CONVERSATION.has(r.kind))) return;
    this.feedPacing(nowMs);
    this.host.db.tx(() => {
      this.submitMinds(nowMs);
      const inHand = [...mind.drainResults(this.id), ...this.deferredResults];
      this.deferredResults = inHand.filter((r) => !CONVERSATION.has(r.kind));
      const answers = inHand.filter((r) => CONVERSATION.has(r.kind));
      if (answers.length === 0) return;
      for (const answer of answers) this.applyMind(answer);
      this.snapshot('talk');
    });
  }

  private submitMinds(nowMs: number): void {
    const created = this.sim.drainMindRequests();
    if (created.length === 0) return;
    for (const req of created) {
      this.createdTimes.push(nowMs);
      this.createdTickById.set(req.id, req.createdTick);
    }
    this.host.mind?.submit(this.id, created);
  }

  /** C-LOD inputs: FOCAL caps, request rate and projected spend. */
  private pacingAt = 0;
  private pacingVals = {
    maxFocal: 0,
    maxActive: 0,
    maxRequestsPerMinute: 0,
    projectedUsdPerHour: 0,
    pacingUsdPerHour: 0,
    ecoMode: false,
  };

  /**
   * The spend figures cost a table scan each. The pump calls this every chunk
   * (dozens of times a second at speed 5), so refresh them four times a second.
   */
  private feedPacing(nowMs: number): void {
    const mind = this.host.mind;
    if (!mind) return;
    this.createdTimes = this.createdTimes.filter((t) => nowMs - t <= 5 * 60_000);
    mind.setWorldSeed(this.id, this.sim.state.worldSeed);
    if (nowMs - this.pacingAt >= 250) {
      this.pacingAt = nowMs;
      this.pacingVals = {
        ...mind.budgetCaps(),
        projectedUsdPerHour: mind.projectedUsdPerHour(),
        pacingUsdPerHour: mind.pacingUsdPerHour(),
        ecoMode: mind.ecoMode(),
      };
    }
    this.sim.setMindRuntime({
      ...this.pacingVals,
      createdPerMin: this.createdTimes.length / 5,
      speedIndex: this.speed,
    });
  }

  private maybeSnapshot(): void {
    const day = calendarAt(this.sim.tick).dayIndex;
    const every = this.speed <= 3 ? 1 : 10;
    if (day - this.lastSnapshotDay >= every) this.snapshot('auto');
  }

  snapshot(reason: string): void {
    // Never replace the last good snapshot with a faulted world's state.
    if (this.fault) return;
    const tick = this.sim.tick;
    const bytes = this.sim.snapshot();
    const db = this.host.db;
    db.prepare('INSERT OR REPLACE INTO snapshots (world_id, tick, schema, data, created_at) VALUES (?, ?, ?, ?, ?)').run(
      this.id,
      tick,
      1,
      bytes,
      new Date().toISOString(),
    );
    db.prepare('DELETE FROM snapshots WHERE world_id = ? AND tick NOT IN (SELECT tick FROM snapshots WHERE world_id = ? ORDER BY tick DESC LIMIT 3)').run(
      this.id,
      this.id,
    );
    db.prepare('UPDATE worlds SET tick = ?, speed = ?, snapshot_tick = ? WHERE id = ?').run(tick, this.speed, tick, this.id);
    // Remember which game day this snapshot covers so the auto cadence (one per
    // day at 1x-20x, one per 10 days at Max) does not fire on every pump tick.
    this.lastSnapshotDay = calendarAt(tick).dayIndex;
    void reason;
  }

  /**
   * For what the Creator does outside the pump: a new person, a miracle, a vow. C-RESTART §3: it is saved at once, so a
   * crash never takes it back.
   */
  recordEvents(events: SimEvent[]): void {
    if (this.fault) throw new Error('world_faulted');
    try {
      this.host.db.tx(() => {
        this.persistEvents(events);
        if (!this.eraRunning) this.snapshot('act');
      });
    } catch (err) {
      this.noteError(err, 'record_error');
      throw err;
    }
    // Tell the WebSocket hub too, so paused worlds still update (for example
    // the P12.1 Interventions counter after a miracle).
    if (events.length > 0) this.notifyEvents(events);
  }

  /** P7.6: track a replayed MindRequest so its result applies at the next hour boundary. */
  trackRecoveredRequest(req: MindRequest): void {
    this.createdTickById.set(req.id, req.createdTick);
  }

  /** P7.6: queue a MindResult reused from mind_log (no provider call). */
  recoverMindResult(result: MindResult): void {
    this.deferredResults.push(result);
  }

  private persistEvents(events: SimEvent[]): void {
    if (events.length === 0) return;
    const db = this.host.db;
    const memories = this.host.mind?.store(this.id) ?? null;
    if (memories) {
      // One transaction per batch: an era rematerializes hundreds of people
      // (108 memory.write events), and one WAL commit per memory is slow on
      // slower disks.
      db.tx(() => {
        for (const ev of events) {
          if (ev.type === 'memory.write') {
            memories.add({
              humanId: ev.humanId,
              tick: ev.tick,
              kind: ev.kind,
              text: ev.text,
              importance: ev.importance,
              people: ev.people,
              tags: ev.tags,
              core: ev.core,
            });
          }
        }
      });
    }
    db.tx(() => {
      const st = db.prepare(
        'INSERT OR REPLACE INTO events (world_id, seq, tick, type, payload_json) VALUES (?, ?, ?, ?, ?)',
      );
      for (const ev of events) {
        const { seq, tick, type, ...payload } = ev as SimEvent & { seq: number; tick: number; type: string };
        // Memory text and prayers already live in their own tables; persisting
        // the memory.write / prayer events too would double the archive.
        if (type !== 'memory.write' && type !== 'prayer') {
          st.run(this.id, seq, tick, type, JSON.stringify(payload));
        }
        // C-FAITH: midnight wrote rows; the stats table keeps them traceable.
        if (type === 'day.started') {
          this.persistStats(dayIndexFromPayload(payload));
          pruneRetention(db, this.id, tick);
        }
        // C-EVENTS: the Creator's acts are the Ledger.
        const recanted =
          type === 'follower.changed' && (payload as { status?: string }).status === 'recanted';
        if (
          type === 'miracle' ||
          type === 'flood.over' ||
          type === 'vow.changed' ||
          type === 'messenger.chosen' ||
          type === 'covenant.compiled' ||
          type === 'era.started' ||
          type === 'era.finished' ||
          recanted ||
          type === 'persecution.list' ||
          type === 'persecution.marked' ||
          type === 'persecution.burned' ||
          type === 'persecution.ended' ||
          type === 'exodus.departed' ||
          type === 'exodus.arrived' ||
          // ext: r3 C-INTERVENTIONS / C-SIGNS / C-HERALD
          type === 'intervention.counted' ||
          type === 'sign.moved' ||
          type === 'herald.created' ||
          type === 'herald.delivered' ||
          type === 'herald.dissolved' ||
          // ext: r3 C-CANON / C-KINGDOM / C-STRUCTURES — every round-3 event is a Ledger entry
          type === 'recitation' ||
          type === 'copy_error_found' ||
          type === 'messenger_denounced' ||
          type === 'rescued' ||
          type === 'kingdom.founded' ||
          type === 'made_servants' ||
          type === 'taken_to_serve' ||
          type === 'missionary_preached' ||
          type === 'hunt.started' ||
          type === 'household_punished' ||
          type === 'hunt.ended' ||
          (type === 'structure.built' && (payload as { kind?: string }).kind === 'ship')
        ) {
          const p = payload as Record<string, unknown>;
          const who = (id: unknown) =>
            this.sim.state.humans.find((h) => h.id === id)?.name ?? 'someone';
          const summary =
            type === 'flood.over'
              ? Number(p.days) === 0
                ? 'The great water was called off.'
                : (newsText(
                    { seq: 0, tick, type: 'flood.over', ...p } as SimEvent,
                    (id) => this.sim.state.humans.find((h) => h.id === id)?.name ?? 'Someone',
                  ) ?? 'The great water has gone.')
              : type === 'miracle'
              ? this.sim.views.actSummary({ act: p.kind as InterventionAct, targetId: (p.targetId as number | null) ?? null, x: (p.x as number | undefined) ?? null, y: (p.y as number | undefined) ?? null })
              : type === 'vow.changed'
                ? `vow ${String(p.vow)}: ${String(p.from)} → ${String(p.to)}${
                    p.vow === 'noWonders' && p.from === 'true' && p.to === 'false'
                      ? ' (broken vow)'
                      : ''
                  }`
                : type === 'messenger.chosen'
                  ? 'a messenger was chosen'
                  : type === 'era.started'
                    ? `Era: Year ${String(p.fromYear)}–${String(p.toYear)}`
                    : type === 'era.finished'
                      ? `Era ended: ${String(p.population)} people`
                      : recanted
                        ? `${who(p.humanId)} recanted`
                        : type === 'persecution.list'
                          ? `${who(p.persecutorId)} began a tally`
                          : type === 'persecution.marked'
                            ? `a door was marked: ${who(p.targetId)}`
                            : type === 'persecution.burned'
                              ? `a dwelling burned: ${who(p.targetId)}`
                              : type === 'persecution.ended'
                                ? `the tally ended (${String(p.reason)})`
                                : type === 'exodus.departed'
                                  ? `${who(p.leaderId)} led the faithful out`
                                  : type === 'exodus.arrived'
                                    ? `the exodus arrived (${Array.isArray(p.memberIds) ? p.memberIds.length : 0} people)`
                                    : type === 'intervention.counted'
                                      ? `intervention ${this.sim.state.interventions}: ${ACT_LABELS[(p.act ?? p.kind) as InterventionAct] ?? String(p.kind)}`
                                      : type === 'sign.moved'
                                        ? signMoveSummary(p)
                                        : type === 'herald.created'
                                          ? 'the Herald was made'
                                          : type === 'herald.delivered'
                                            ? p.perceived
                                              ? `the Herald gave ${who(p.targetId)} an idea`
                                              : `the Herald's idea did not reach ${who(p.targetId)}`
                                            : type === 'herald.dissolved'
                                              ? `an idea dissolved for ${who(p.targetId)}`
                                              : type === 'recitation'
                                                ? 'the old words were read aloud at dawn'
                                                : type === 'copy_error_found'
                                                  ? `${who(p.checkerId)} found the copy was wrong`
                                                  : type === 'messenger_denounced'
                                                    ? `${who(p.elderId)} denounced ${who(p.messengerId)}`
                                                    : type === 'rescued'
                                                      ? `${who(p.targetId)} was pulled out of the mob`
                                                      : type === 'kingdom.founded'
                                                        ? `a kingdom was founded under ${who(p.kingId)}`
                                                        : type === 'made_servants'
                                                          ? 'a neighbouring people were made servants'
                                                          : type === 'taken_to_serve'
                                                            ? `${who(p.personId)} was taken to serve the temple`
                                                            : type === 'missionary_preached'
                                                              ? `${who(p.missionaryId)} preached as a missionary`
                                                              : type === 'hunt.started'
                                                                ? `a hunt began for ${who(p.targetId)}`
                                                                : type === 'household_punished'
                                                                  ? 'households were punished for hiding the hunted messenger'
                                                                  : type === 'hunt.ended'
                                                                    ? `the hunt ended (${String(p.reason)})`
                                                                    : type === 'structure.built'
                                                                      ? 'a great ship was finished on dry land'
                                                                      : 'a commandment was compiled';
          const ledgerKind = recanted ? 'persecution.recanted' : type;
          const seq = (
            db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?').get(
              this.id,
            ) as { seq: number }
          ).seq;
          db.prepare(
            'INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(this.id, seq, tick, ledgerKind, summary, JSON.stringify(p));
        }
        // C-DB: a prayer said to the Creator becomes an inbox row.
        if (type === 'prayer') {
          const p = payload as { prayerId: number | null; humanId: number; text: string; to: string | number };
          if (p.to === 'creator' && typeof p.prayerId === 'number') {
            const h = this.sim.state.humans.find((x) => x.id === p.humanId);
            db.prepare(
              'INSERT OR REPLACE INTO prayers (world_id, id, human_id, tick, text, status, context_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
            ).run(
              this.id,
              p.prayerId,
              p.humanId,
              tick,
              clipText(p.text, 400),
              'open',
              JSON.stringify(this.contextFor(h)),
            );
          }
        }
        // A reply is a message row plus its Ledger entry, in the same write.
        if (type === 'creator.reply') {
          const p = payload as { threadId: number; messageId: number; humanId: number; text: string; native: string };
          const id = (
            db
              .prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM messages WHERE world_id = ?')
              .get(this.id) as { id: number }
          ).id;
          db.prepare(
            'INSERT INTO messages (world_id, id, thread_id, tick, author, kind, text, native, fact_id, status, delivered_tick) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)',
          ).run(this.id, id, p.threadId, tick, `human:${p.humanId}`, 'reply', p.text, p.native, 'delivered', tick);
          this.replyIds.set(ev, id);
          db.prepare('UPDATE messages SET status = ?, delivered_tick = ? WHERE world_id = ? AND id = ?').run(
            'delivered',
            tick,
            this.id,
            p.messageId,
          );
          const seq = (
            db
              .prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?')
              .get(this.id) as { seq: number }
          ).seq;
          db.prepare(
            'INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(
            this.id,
            seq,
            tick,
            'creator.reply',
            clipText(p.text, 120),
            JSON.stringify({ threadId: p.threadId, messageId: id, humanId: p.humanId }),
          );
        }
        // P7.3: every CHRONICLE result becomes a chronicle row (title on the first line).
        if (type === 'chronicle.written') {
          const p = payload as {
            id: number;
            tickFrom: number;
            tickTo: number;
            scope: string;
            peopleId: number | null;
            title: string;
            text: string;
            source: string;
          };
          db.prepare(
            'INSERT OR REPLACE INTO chronicle (world_id, id, tick_from, tick_to, scope, people_id, text, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          ).run(this.id, p.id, p.tickFrom, p.tickTo, p.scope, p.peopleId, `${p.title}\n${p.text}`, p.source);
        }
        // P6.4: the Murmur's reply is a message row (author 'murmur') plus a Ledger entry.
        if (type === 'murmur.reply') {
          const p = payload as { threadId: number; messageId: number; text: string; mood: string };
          const id = (
            db
              .prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM messages WHERE world_id = ?')
              .get(this.id) as { id: number }
          ).id;
          db.prepare(
            'INSERT INTO messages (world_id, id, thread_id, tick, author, kind, text, native, fact_id, status, delivered_tick) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)',
          ).run(this.id, id, p.threadId, tick, 'murmur', 'reply', p.text, 'delivered', tick);
          this.replyIds.set(ev, id);
          db.prepare('UPDATE messages SET status = ?, delivered_tick = ? WHERE world_id = ? AND id = ?').run(
            'delivered',
            tick,
            this.id,
            p.messageId,
          );
          const seq = (
            db
              .prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?')
              .get(this.id) as { seq: number }
          ).seq;
          db.prepare(
            'INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(
            this.id,
            seq,
            tick,
            'murmur.reply',
            clipText(p.text, 120),
            JSON.stringify({ threadId: p.threadId, messageId: id, mood: p.mood }),
          );
        }
      }
    });
    this.pauseForNews(events);
  }

  /** The midnight faith rows for the day that just ended (C-FAITH). */
  private persistStats(dayIndex: number): void {
    const day = dayIndex - 1;
    const state = this.sim.state;
    const rows = state.faithLedger.filter((r) => r.day === day);
    if (rows.length === 0) return;
    const st = this.host.db.prepare(
      'INSERT OR REPLACE INTO stats (world_id, day_index, scope, faith, awareness, population, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const alive = state.humans.filter((h) => h.alive).length;
    st.run(
      this.id,
      day,
      'world',
      state.faithDailyWorld[day] ?? 0,
      worldAwareness(state),
      alive,
      JSON.stringify({ source: 'faith' }),
    );
    const people = new Set(state.humans.filter((h) => h.alive).map((h) => h.peopleId));
    for (const peopleId of people) {
      st.run(
        this.id,
        day,
        `people:${peopleId}`,
        peopleFaith(state, peopleId),
        worldAwareness(state),
        state.humans.filter((h) => h.alive && h.peopleId === peopleId).length,
        JSON.stringify({ peopleId }),
      );
    }
    for (const row of rows) {
      st.run(
        this.id,
        day,
        `human:${row.humanId}`,
        row.faith,
        state.humans.find((h) => h.id === row.humanId)?.belief.awareness ?? 0,
        1,
        JSON.stringify({
          talk: row.talk,
          attention: row.attention,
          action: row.action,
          T: row.T,
          A: row.A,
          X: row.X,
          n: row.n,
        }),
      );
    }
  }

  /** A Creator message delivered now: persisted, ledgered and broadcast. */
  deliverCreatorMessage(m: CreatorMessageInput): void {
    if (this.fault) throw new Error('world_faulted');
    try {
      const events = this.sim.deliverCreatorMessage(m);
      this.persistEvents(events);
      this.notifyEvents(events);
    } catch (err) {
      this.noteError(err, 'delivery_error');
      throw err;
    }
  }

  /** What the inbox shows beside the words (C-API PrayerView.context). */
  private contextFor(h: Human | undefined): {
    needsText: string;
    placeText: string;
    eventText: string | null;
  } {
    if (!h) return { needsText: '', placeText: '', eventText: null };
    const cal = calendarAt(this.sim.tick);
    const map = this.sim.state.map;
    const biome = biomeName(map ? (map.biome[h.y * map.size + h.x] ?? 0) : 0);
    return {
      needsText: needsText(h.needs),
      placeText: `${biome}, ${cal.season} day ${cal.dayOfSeason}`,
      eventText: h.recentMoments.at(-1) ?? null,
    };
  }

  summary(): WorldSummary {
    try {
      const cal = calendarAt(this.sim.tick);
      const stats = this.sim.views.stats();
      return {
        id: this.id,
        name: this.config.name,
        seed: this.config.seed,
        size: this.config.size,
        createdAt: this.createdAt,
        tick: this.sim.tick,
        year: cal.year,
        season: cal.season,
        dayOfSeason: cal.dayOfSeason,
        speed: this.speed,
        running: this.speed > 0,
        // ext: r4 C-AUTOPAUSE
        pausedBy: this.pausedBy,
        // ext: r5 C-RELIABILITY
        fault: this.fault ? { ...this.fault } : null,
        population: stats.population,
        eraRunning: this.eraRunning,
        murmurAwake: this.sim.views.murmur().awake,
        // ext: r2 C-HAVEN
        kind: this.sim.state.config.kind ?? 'world',
        ...(this.sim.state.config.parentWorldId !== undefined
          ? { parentWorldId: this.sim.state.config.parentWorldId }
          : {}),
        // ext: r3 C-INTERVENTIONS
        interventions: this.sim.state.interventions ?? 0,
        vows: {
          noWonders: this.sim.state.config.vows.noWonders,
          addressMode: this.sim.state.config.vows.addressMode,
          worldNotPeople: this.sim.state.config.vows.worldNotPeople ?? false,
        },
      };
    } catch {
      // A broken simulation state must not take down the world list.
      const tick = this.safeTick();
      const cal = calendarAt(tick);
      return {
        id: this.id,
        name: this.config?.name ?? 'world',
        seed: this.config?.seed ?? 0,
        size: this.config?.size ?? 'S',
        createdAt: this.createdAt,
        tick,
        year: cal.year,
        season: cal.season,
        dayOfSeason: cal.dayOfSeason,
        speed: this.speed,
        running: this.speed > 0,
        pausedBy: this.pausedBy,
        fault: this.fault ? { ...this.fault } : null,
        population: 0,
        eraRunning: this.eraRunning,
        murmurAwake: false,
        kind: this.config?.kind ?? 'world',
        interventions: 0,
        vows: {
          noWonders: this.config?.vows?.noWonders ?? true,
          addressMode: this.config?.vows?.addressMode ?? 'anyone',
          worldNotPeople: this.config?.vows?.worldNotPeople ?? false,
        },
      };
    }
  }
}

/** Loads, creates and deletes worlds; one runner per world. */
export class WorldRegistry {
  private runners = new Map<string, WorldRunner>();

  constructor(private host: RunnerHost) {}

  /** Test/service wiring: attach the AI mind service to every runner. */
  setMind(mind: MindService): void {
    this.host.mind = mind;
  }

  loadAll(): void {
    const rows = this.host.db
      .prepare('SELECT id, name, config_json, created_at FROM worlds WHERE deleted = 0 ORDER BY created_at')
      .all() as Array<{ id: string; name: string; config_json: string; created_at: string }>;
    for (const row of rows) {
      if (this.runners.has(row.id)) continue;
      try {
        let config: WorldConfig;
        let configIssue: string | null = null;
        try {
          const raw = JSON.parse(row.config_json) as Partial<WorldConfig> | null;
          if (!raw || typeof raw !== 'object') throw new Error('config is not an object');
          config = normalizeLoadedConfig(raw, row.name);
        } catch (err) {
          configIssue = `world config could not be loaded: ${err instanceof Error ? err.message : String(err)}`;
          config = normalizeLoadedConfig({}, row.name);
        }
        const found = latestValidSnapshot(this.host.db, row.id, 20);
        let sim: Sim;
        let restoredTick = -1;
        let fault: WorldFaultView | null = null;
        if (found.valid) {
          sim = found.valid.sim;
          restoredTick = found.valid.row.tick;
          if (found.issues.length > 0) {
            fault = {
              code: 'snapshot_fallback',
              message: `Latest snapshot was unusable; restored tick ${restoredTick}. ${found.issues[0]}`,
              tick: restoredTick,
              at: new Date(this.host.now()).toISOString(),
              count: 1,
              stack: found.issues.join('\n').slice(0, 2000),
            };
          }
        } else if (found.rows === 0) {
          // Legacy/manual world rows without a snapshot keep the old fresh-start behaviour.
          sim = Sim.create({ worldId: row.id, config });
        } else {
          sim = Sim.create({ worldId: row.id, config });
          fault = {
            code: 'snapshot_invalid',
            message: found.issues[0] ?? 'No valid snapshot could be restored.',
            tick: 0,
            at: new Date(this.host.now()).toISOString(),
            count: 1,
            stack: found.issues.join('\n').slice(0, 2000),
          };
        }
        if (configIssue) {
          fault = {
            code: 'config_invalid',
            message: configIssue,
            tick: sim.state.tick,
            at: new Date(this.host.now()).toISOString(),
            count: 1,
          };
        }
        const runner = new WorldRunner(this.host, row.id, row.created_at, sim, config);
        runner.speed = 0; // after a restart worlds resume paused
        runner.fault = fault;
        // S16: replay Creator messages whose reply had not landed by the snapshot.
        // A faulted world defers replay until explicit recovery so it is never done twice.
        if (!runner.fault) {
          try {
            replayUndeliveredCreatorMessages(this.host.db, runner, restoredTick);
          } catch (err) {
            runner.fault = {
              code: 'replay_error',
              message: err instanceof Error ? err.message : String(err),
              tick: restoredTick,
              at: new Date(this.host.now()).toISOString(),
              count: 1,
              ...(err instanceof Error && err.stack ? { stack: err.stack.slice(0, 2000) } : {}),
            };
          }
        }
        this.runners.set(row.id, runner);
      } catch (err) {
        // A single bad world must never stop the other worlds or server boot.
        try {
          const config = normalizeLoadedConfig({}, row.name);
          const sim = Sim.create({ worldId: row.id, config });
          const runner = new WorldRunner(this.host, row.id, row.created_at, sim, config);
          runner.speed = 0;
          runner.fault = {
            code: 'load_error',
            message: err instanceof Error ? err.message : String(err),
            tick: 0,
            at: new Date(this.host.now()).toISOString(),
            count: 1,
            ...(err instanceof Error && err.stack ? { stack: err.stack.slice(0, 2000) } : {}),
          };
          this.runners.set(row.id, runner);
        } catch {
          // Skip an unrecoverable row rather than aborting startup.
        }
      }
    }
  }

  create(input: Partial<WorldConfig>): WorldRunner {
    const config: WorldConfig = {
      ...DEFAULT_WORLD_CONFIG,
      ...input,
      seed: (input.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0,
      vows: { ...DEFAULT_WORLD_CONFIG.vows, ...(input.vows ?? {}) },
      murmur: { ...DEFAULT_WORLD_CONFIG.murmur, ...(input.murmur ?? {}) },
      sigil: input.sigil ?? DEFAULT_WORLD_CONFIG.sigil,
    };
    const id = newWorldId();
    const createdAt = new Date().toISOString();
    const sim = Sim.create({ worldId: id, config });
    this.host.db
      .prepare('INSERT INTO worlds (id, name, seed, config_json, created_at, tick, speed, snapshot_tick, deleted) VALUES (?, ?, ?, ?, ?, 0, 0, NULL, 0)')
      .run(id, config.name, config.seed, JSON.stringify(config), createdAt);
    const runner = new WorldRunner(this.host, id, createdAt, sim, config);
    runner.snapshot('created');
    this.runners.set(id, runner);
    return runner;
  }

  /**
   * ext: r2 C-HAVEN: persist a world already built by the sim (a haven) as a
   * brand-new paused world.
   */
  adopt(id: string, config: WorldConfig, sim: Sim): WorldRunner {
    const createdAt = new Date(this.host.now()).toISOString();
    this.host.db
      .prepare('INSERT INTO worlds (id, name, seed, config_json, created_at, tick, speed, snapshot_tick, deleted) VALUES (?, ?, ?, ?, ?, 0, 0, NULL, 0)')
      .run(id, config.name, config.seed, JSON.stringify(config), createdAt);
    const runner = new WorldRunner(this.host, id, createdAt, sim, config);
    runner.snapshot('created');
    this.runners.set(id, runner);
    return runner;
  }

  /** P7.5: adopt a `.qhworld.json.gz` world file as a brand-new world. */
  importWorld(bytes: Uint8Array): WorldRunner {
    const imported = insertWorldFile(this.host.db, bytes, new Date(this.host.now()).toISOString());
    const runner = new WorldRunner(this.host, imported.id, imported.createdAt, imported.sim, imported.config);
    runner.speed = 0;
    this.runners.set(imported.id, runner);
    return runner;
  }

  get(id: string): WorldRunner | null {
    return this.runners.get(id) ?? null;
  }

  list(): WorldRunner[] {
    return [...this.runners.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1));
  }

  delete(id: string): boolean {
    const runner = this.runners.get(id);
    if (!runner) return false;
    runner.stop();
    this.runners.delete(id);
    this.host.db.tx(() => {
      this.host.db.prepare('DELETE FROM snapshots WHERE world_id = ?').run(id);
      this.host.db.prepare('DELETE FROM events WHERE world_id = ?').run(id);
      this.host.db.prepare('DELETE FROM worlds WHERE id = ?').run(id);
    });
    return true;
  }

  closeAll(): void {
    for (const r of this.runners.values()) {
      try {
        r.stop();
      } catch {
        // One world's shutdown failure must not prevent the others from closing.
      }
    }
  }
}
