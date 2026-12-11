import { randomBytes } from 'node:crypto';
import {
  DEFAULT_WORLD_CONFIG,
  SPEED_TICKS_PER_SECOND,
  calendarAt,
  type MindResult,
  type SimEvent,
  type SpeedIndex,
  type WorldConfig,
  type WorldSummary,
} from '@qh/contracts';
import { Sim } from '@qh/sim';
import type { Db } from '../db/db.js';
import type { MindService } from '../ai/mindService.js';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

export function newWorldId(): string {
  const bytes = randomBytes(12);
  let id = 'w_';
  for (let i = 0; i < 12; i++) id += ID_ALPHABET[bytes[i]! % 32];
  return id;
}

export interface RunnerHost {
  db: Db;
  now: () => number;
  /** the AI mind service; absent in sim-only tests */
  mind?: MindService;
}

/**
 * Paces one world: convert elapsed real time into ticks, step in chunks, persist snapshots and events,
 * and hand events to subscribers. Never waits for anything.
 */
export class WorldRunner {
  sim: Sim;
  speed: SpeedIndex = 0;
  private lastPumpMs: number;
  private listeners: Array<(events: SimEvent[]) => void> = [];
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
  }

  get mind(): MindService | undefined {
    return this.host.mind;
  }

  setSpeed(speed: SpeedIndex): void {
    // Snapshot when pausing (C-SIM autosave on pause).
    if (speed === 0 && this.speed !== 0) this.snapshot('pause');
    this.speed = speed;
    this.lastPumpMs = this.host.now();
  }

  onEvents(cb: (events: SimEvent[]) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  /** The pacing core. `nowMs` is injectable so tests can stall the clock. */
  pump(nowMs: number = this.host.now()): number {
    if (this.dispatching) return 0;
    this.dispatching = true;
    try {
      const perSecond = SPEED_TICKS_PER_SECOND[this.speed];
      if (perSecond === 0) {
        this.lastPumpMs = nowMs;
        return 0;
      }
      const elapsedS = Math.max(0, (nowMs - this.lastPumpMs) / 1000);
      this.lastPumpMs = nowMs;
      // Catch-up is capped at one second's worth of ticks, so a long stall never spirals.
      const due = Math.min(Math.floor(elapsedS * perSecond), perSecond);
      let remaining = due;
      let total = 0;
      this.feedPacing(nowMs);
      while (remaining > 0) {
        // Pause or a speed change must land promptly, not after the whole
        // catch-up chunk: the chunk can be a second of max-speed ticks.
        if (this.speed === 0) break;
        // Mind results only land on game-hour boundaries (C-SIM).
        if (this.sim.tick % 6 === 0) this.applyMinds();
        const chunk = Math.min(remaining, 6 - (this.sim.tick % 6));
        const events = this.sim.step(chunk);
        this.persistEvents(events);
        for (const l of this.listeners) l(events);
        this.submitMinds(nowMs);
        this.feedPacing(nowMs);
        remaining -= chunk;
        total += chunk;
      }
      this.ticksThisSecond += total;
      if (nowMs - this.secondMark >= 1000) {
        this.ticksThisSecond = total;
        this.secondMark = nowMs;
      }
      this.maybeSnapshot();
      return total;
    } finally {
      this.dispatching = false;
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.pump(), 100);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.snapshot('shutdown');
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
    for (const result of ready) {
      // Late results for requests that already expired are ignored.
      if (!this.sim.state.mindRequests.some((r) => r.id === result.requestId)) continue;
      const events = this.sim.applyMindResult(result);
      this.host.db
        .prepare('UPDATE mind_log SET applied_tick = ? WHERE world_id = ? AND request_id = ?')
        .run(this.sim.tick, this.id, result.requestId);
      this.createdTickById.delete(result.requestId);
      if (events.length > 0) {
        this.persistEvents(events);
        for (const l of this.listeners) l(events);
      }
    }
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
    void reason;
  }

  /** Public wrapper for events produced outside the pump (e.g. a new human). */
  recordEvents(events: SimEvent[]): void {
    this.persistEvents(events);
  }

  private persistEvents(events: SimEvent[]): void {
    if (events.length === 0) return;
    const db = this.host.db;
    const memories = this.host.mind?.store(this.id) ?? null;
    if (memories) {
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
    }
    db.tx(() => {
      const st = db.prepare(
        'INSERT OR REPLACE INTO events (world_id, seq, tick, type, payload_json) VALUES (?, ?, ?, ?, ?)',
      );
      for (const ev of events) {
        const { seq, tick, type, ...payload } = ev as SimEvent & { seq: number; tick: number; type: string };
        st.run(this.id, seq, tick, type, JSON.stringify(payload));
      }
    });
  }

  summary(): WorldSummary {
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
      population: stats.population,
      eraRunning: false,
      murmurAwake: this.sim.views.murmur().awake,
    };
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
      .prepare('SELECT id, config_json, created_at FROM worlds WHERE deleted = 0 ORDER BY created_at')
      .all() as Array<{ id: string; config_json: string; created_at: string }>;
    for (const row of rows) {
      if (this.runners.has(row.id)) continue;
      const config = JSON.parse(row.config_json) as WorldConfig;
      const snap = this.host.db
        .prepare('SELECT data FROM snapshots WHERE world_id = ? ORDER BY tick DESC LIMIT 1')
        .get(row.id) as { data: Uint8Array } | undefined;
      const sim = snap ? Sim.restore(new Uint8Array(snap.data)) : Sim.create({ worldId: row.id, config });
      const runner = new WorldRunner(this.host, row.id, row.created_at, sim, config);
      runner.speed = 0; // after a restart worlds resume paused
      this.runners.set(row.id, runner);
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
    for (const r of this.runners.values()) r.stop();
  }
}
