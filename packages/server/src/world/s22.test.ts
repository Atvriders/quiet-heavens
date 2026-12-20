import { BIOMES, DEFAULT_WORLD_CONFIG, type WorldSummary } from '@qh/contracts';
import type { WorldState } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

type Artifact = WorldState['artifacts'][number];
type Story = WorldState['stories'][number];

/** S22 The moved stone (round 3). */
describe('S22 The moved stone', () => {
  it('moves an old inscribed stone to the shore near a praying person who knows it', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: {
          config: {
            ...DEFAULT_WORLD_CONFIG,
            seed: 22,
            size: 'S',
            name: 'S22 isle',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
          },
        },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const map = sim.state.map!;
      const nameAt = (x: number, y: number) => BIOMES[map.biome[y * map.size + x]!] ?? '';
      let shore: [number, number] | null = null;
      let shoreDest: [number, number] | null = null;
      let far: [number, number] | null = null;
      for (let y = 0; y < map.size && !shore; y++) {
        for (let x = 0; x < map.size && !shore; x++) {
          if (nameAt(x, y) !== 'beach') continue;
          // Destination within 3 tiles: a beach or shallows tile beside them.
          for (let dy = -2; dy <= 2 && !shoreDest; dy++) {
            for (let dx = -2; dx <= 2 && !shoreDest; dx++) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= map.size || ny >= map.size) continue;
              const n = nameAt(nx, ny);
              if (n === 'beach' || n === 'shallows') shoreDest = [nx, ny];
            }
          }
          if (shoreDest) shore = [x, y];
        }
      }
      expect(shore).not.toBeNull();
      expect(shoreDest).not.toBeNull();
      for (let y = map.size - 1; y >= 0 && !far; y--) {
        for (let x = map.size - 1; x >= 0 && !far; x--) {
          if (Math.max(Math.abs(x - shore![0]), Math.abs(y - shore![1])) < 12) continue;
          const n = nameAt(x, y);
          if (n === 'grass' || n === 'beach' || n === 'forest') far = [x, y];
        }
      }
      expect(far).not.toBeNull();

      const ashId = sim.createHuman({
        name: 'Ash',
        sex: 'F',
        x: shore![0],
        y: shore![1],
        surprise: true,
      }).humanId;
      const ash = sim.state.humans.find((h) => h.id === ashId)!;

      const story: Story = {
        id: ++sim.state.counters.story!,
        originKind: 'event',
        originalText: 'An old stone was raised by the river.',
        originTick: sim.tick,
        importance: 6,
        versions: [
          {
            holderId: ash.id,
            text: 'An old stone was raised by the river.',
            fidelity: 1,
            generation: ash.generation,
            learnedTick: sim.tick,
            fromId: null,
            written: false,
          },
        ],
      };
      sim.state.stories.push(story);
      const stele: Artifact = {
        id: ++sim.state.counters.artifact!,
        kind: 'stele',
        makerId: ash.id,
        x: far![0],
        y: far![1],
        createdTick: sim.tick,
        deityId: null,
        text: 'An old stone was raised by the river.',
        storyId: story.id,
      };
      sim.state.artifacts.push(stele);

      // The person prayed for a sign, knows the stone, and had sighted the
      // signature (awareness 1).
      sim.state.prayers.push({
        id: sim.state.nextPrayerId++,
        humanId: ash.id,
        tick: sim.tick - 144,
        text: 'Show me a sign.',
        status: 'open',
        chargedThroughDay: -1,
      });
      ash.belief.awareness = 1;
      ash.belief.sightings.sky = sim.tick;
      ash.belief.trustInVoice = 0.2;
      ash.belief.faith = 30;

      const res = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/signs`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { objectId: stele.id, x: shoreDest![0], y: shoreDest![1] },
      });
      expect(res.statusCode).toBe(201);

      const moved = sim.state.artifacts.find((a) => a.id === stele.id)!;
      expect(moved.x).toBe(shoreDest![0]);
      expect(moved.y).toBe(shoreDest![1]);
      expect(moved.text).toBe('An old stone was raised by the river.');

      // sign.moved event persisted.
      const events = t.db
        .prepare("SELECT payload_json FROM events WHERE world_id = ? AND type = 'sign.moved'")
        .all(id) as unknown as Array<{ payload_json: string }>;
      expect(events).toHaveLength(1);
      expect(JSON.parse(events[0]!.payload_json)).toMatchObject({
        objectId: stele.id,
        fromX: far![0],
        fromY: far![1],
        toX: shoreDest![0],
        toY: shoreDest![1],
      });

      // Recognition: REACT sign_seen at salience 9, memory importance 9.
      const reacts = sim.state.newMindRequests.filter(
        (r) => r.kind === 'REACT' && r.subjects.includes(ash.id),
      );
      expect(reacts).toHaveLength(1);
      expect(reacts[0]!.payload).toMatchObject({ salience: 9 });
      expect(String(reacts[0]!.payload.eventText)).toMatch(/moved in the night/i);
      const mem = t.db
        .prepare(
          'SELECT importance, kind, text FROM memories WHERE world_id = ? AND human_id = ? ORDER BY id DESC LIMIT 5',
        )
        .all(id, ash.id) as unknown as Array<{ importance: number; kind: string; text: string }>;
      expect(mem.some((m) => m.importance === 9)).toBe(true);

      // Trust +0.3, faith +10, awareness +1.
      expect(ash.belief.trustInVoice).toBeCloseTo(0.5, 5);
      expect(ash.belief.faith).toBeCloseTo(40, 5);
      expect(ash.belief.awareness).toBe(2);
      const seen = (sim.state as unknown as { signSeenLog?: Array<{ humanId: number }> }).signSeenLog ?? [];
      expect(seen.some((s) => s.humanId === ash.id)).toBe(true);

      // Interventions shows 1; one Ledger entry for the move and one counter.
      const summaryRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${id}`,
        headers: { cookie },
      });
      expect(summaryRes.statusCode).toBe(200);
      const summary = summaryRes.json() as WorldSummary;
      expect(summary.interventions).toBe(1);
      expect(sim.views.stats().interventions).toBe(1);

      const ledgerRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${id}/ledger`,
        headers: { cookie },
      });
      expect(ledgerRes.statusCode).toBe(200);
      const rows = ledgerRes.json() as Array<{ kind: string; details: Record<string, unknown> }>;
      expect(rows.some((r) => r.kind === 'sign.moved')).toBe(true);
      const counted = rows.filter((r) => r.kind === 'intervention.counted');
      expect(counted).toHaveLength(1);
      expect(counted[0]!.details).toMatchObject({ kind: 'sign', refId: stele.id });
    } finally {
      await t.close();
    }
  }, 20_000);
});
