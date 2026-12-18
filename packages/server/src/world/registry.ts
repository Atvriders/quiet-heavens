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
import { Sim, biomeName, needsText, peopleFaith, worldAwareness } from '@qh/sim';
import type { CreatorMessageInput, Human } from '@qh/sim';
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
  /** the live settings, for auto-pause; absent means "never auto-pause" */
  settings?: () => { ui: { autoPause: Record<string, boolean> } };
}

/**
 * Paces one world: convert elapsed real time into ticks, step in chunks, persist snapshots and events,
 * and hand events to subscribers. Never waits for anything.
 */
/** The day.started payload carries the day that begins now. */
function dayIndexFromPayload(payload: Record<string, unknown>): number {
  return typeof payload.dayIndex === 'number' ? payload.dayIndex : 0;
}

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
  private pausedByPrayer = false;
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
        // C-FAITH: midnight wrote rows; the stats table keeps them traceable.
        if (type === 'day.started') {
          this.persistStats(dayIndexFromPayload(payload));
        }
        // C-EVENTS: the Creator's acts are the Ledger.
        if (
          type === 'miracle' ||
          type === 'vow.changed' ||
          type === 'messenger.chosen' ||
          type === 'covenant.compiled'
        ) {
          const p = payload as Record<string, unknown>;
          const summary =
            type === 'miracle'
              ? `miracle: ${String(p.kind)}`
              : type === 'vow.changed'
                ? `vow ${String(p.vow)}: ${String(p.from)} → ${String(p.to)}`
                : type === 'messenger.chosen'
                  ? 'a messenger was chosen'
                  : 'a commandment was compiled';
          const seq = (
            db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?').get(
              this.id,
            ) as { seq: number }
          ).seq;
          db.prepare(
            'INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(this.id, seq, tick, type, summary, JSON.stringify(p));
        }
        // C-PRAYER: a prayer said to the Creator becomes an inbox row.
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
              p.text.slice(0, 400),
              'open',
              JSON.stringify(this.contextFor(h)),
            );
            this.pausedByPrayer = true;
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
            p.text.slice(0, 120),
            JSON.stringify({ threadId: p.threadId, messageId: id, humanId: p.humanId }),
          );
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
            p.text.slice(0, 120),
            JSON.stringify({ threadId: p.threadId, messageId: id, mood: p.mood }),
          );
        }
      }
    });
    if (this.pausedByPrayer) {
      this.pausedByPrayer = false;
      if (this.host.settings?.().ui.autoPause.prayer) this.setSpeed(0);
    }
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
    const events = this.sim.deliverCreatorMessage(m);
    this.persistEvents(events);
    for (const l of this.listeners) l(events);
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
      vows: {
        noWonders: this.sim.state.config.vows.noWonders,
        addressMode: this.sim.state.config.vows.addressMode,
      },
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
