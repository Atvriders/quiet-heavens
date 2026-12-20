import { BIOMES, DEFAULT_WORLD_CONFIG, type ActionKind } from '@qh/contracts';
import { deliverCreatorMessage, startAction, type WorldState } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

type Artifact = WorldState['artifacts'][number];
type Story = WorldState['stories'][number];

const MESSAGE = 'Remember me and do not eat from the violet tree beside the river.';

/** S24 Dawn reading (round 3). */
describe('S24 Dawn reading', () => {
  it('recites the dead messenger\'s stele at dawn, corrects a drifted copy, and holds fidelity 1.0 across three generations (era)', async () => {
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
            seed: 24,
            size: 'S',
            name: 'S24 isle',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
          },
        },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const map = sim.state.map!;
      const [mx, my] = map.meadow;
      const land: Array<[number, number]> = [];
      for (let r = 0; r <= 4 && land.length < 8; r++) {
        for (let dy = -r; dy <= r && land.length < 8; dy++) {
          for (let dx = -r; dx <= r && land.length < 8; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = mx + dx;
            const y = my + dy;
            if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
            const b = BIOMES[map.biome[y * map.size + x]!] ?? '';
            if (['ocean', 'shallows', 'lake', 'river'].includes(b)) continue;
            land.push([x, y]);
          }
        }
      }
      expect(land.length).toBeGreaterThanOrEqual(5);
      const spawn = (name: string, i: number) => {
        const [x, y] = land[i]!;
        const hid = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
        const h = sim.state.humans.find((p) => p.id === hid)!;
        h.birthTick = sim.state.tick - 30 * 17_280;
        return h;
      };
      const messenger = spawn('Messenger', 0);
      const ash = spawn('Ash', 1);
      const cedar = spawn('Cedar', 2);
      const scribe = spawn('Scribe', 3);
      const checker = spawn('Checker', 4);

      deliverCreatorMessage(sim.state, {
        threadId: 1,
        messageId: 1,
        toIds: [messenger.id],
        text: MESSAGE,
        kind: 'speech',
        factId: null,
      });
      const story = sim.state.stories[0]!;
      sim.state.messengerId = messenger.id;
      messenger.alive = false;
      messenger.deathTick = sim.state.tick;
      messenger.deathCause = 'old_age';
      sim.drainMindRequests();

      sim.state.settlements.push({
        id: (sim.state.counters.settlement ?? 0) + 1,
        peopleId: 1,
        name: 'the First People',
        x: mx,
        y: my,
        foundedTick: sim.state.tick,
        lastDwellingTick: sim.state.tick,
      });
      sim.state.counters.settlement = sim.state.settlements[0]!.id;
      const stele: Artifact = {
        id: ++sim.state.counters.artifact!,
        kind: 'stele',
        makerId: messenger.id,
        x: mx,
        y: my,
        createdTick: sim.state.tick,
        deityId: null,
        text: story.originalText,
        storyId: story.id,
      };
      sim.state.artifacts.push(stele);
      for (const h of [ash, cedar, scribe, checker]) {
        story.versions.push({
          holderId: h.id,
          text: 'Remember me and do not eat',
          fidelity: 0.4,
          generation: 0,
          learnedTick: 1,
          fromId: null,
          written: false,
        });
      }

      // Dawn recitation restores fidelity 1.0 for everyone who gathers.
      sim.step(143);
      sim.state.rng.utility = [0, 0, 0, 0];
      const dawnEvents = sim.step(1);
      runner.recordEvents(dawnEvents);
      const rec = dawnEvents.find((e) => e.type === 'recitation');
      expect(rec).toMatchObject({ settlementId: sim.state.settlements[0]!.id, storyId: story.id });
      for (const h of [ash, cedar, scribe, checker]) {
        const v = story.versions.find((x) => x.holderId === h.id)!;
        expect(v.fidelity).toBe(1);
        expect(v.text).toBe(MESSAGE);
      }
      const recRows = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'recitation'")
        .get(id) as { n: number };
      expect(recRows.n).toBe(1);

      // A scribe's tablet copy drifts; CHECK_COPY finds and corrects the error.
      scribe.knowledge.push('WRITING');
      checker.knowledge.push('WRITING');
      scribe.inventory.push({ item: 'clay', qty: 2, acquiredTick: sim.state.tick });
      scribe.action = null;
      scribe.path = null;
      scribe.pathIndex = 0;
      expect(startAction(sim.state, scribe, 'COPY' as ActionKind, null)).toBe(true);
      const copyEvents = sim.step(6);
      runner.recordEvents(copyEvents);
      const tablet = sim.state.artifacts.find((a) => a.kind === 'tablet')!;
      expect(tablet).toBeDefined();
      expect(tablet.text).not.toBe(stele.text);
      expect((tablet as Artifact & { copyOfArtifactId?: number }).copyOfArtifactId).toBe(stele.id);
      expect((tablet as Artifact & { fidelity?: number }).fidelity).toBeLessThan(1);

      checker.x = tablet.x;
      checker.y = tablet.y;
      checker.action = null;
      checker.path = null;
      checker.pathIndex = 0;
      expect(startAction(sim.state, checker, 'CHECK_COPY' as ActionKind, null)).toBe(true);
      const checkEvents = sim.step(6);
      runner.recordEvents(checkEvents);
      expect(checkEvents.find((e) => e.type === 'copy_error_found')).toMatchObject({
        checkerId: checker.id,
        tabletId: tablet.id,
      });
      expect(tablet.text).toBe(stele.text);
      expect((tablet as Artifact & { fidelity?: number }).fidelity).toBe(1);
      const errRows = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'copy_error_found'")
        .get(id) as { n: number };
      expect(errRows.n).toBe(1);

      // The era part: three generations (3 x 20 years) keep the stele and the
      // story at fidelity 1.0.
      for (let era = 0; era < 3; era++) {
        await runner.runEra(20);
        const state = runner.sim.state;
        const kept = state.artifacts.find(
          (a) => a.kind === 'stele' && a.storyId !== undefined && a.text === MESSAGE,
        );
        expect(kept, `stele kept after era ${era + 1}`).toBeDefined();
        const keptStory: Story | undefined = state.stories.find((s) => s.id === kept!.storyId);
        expect(keptStory, `story kept after era ${era + 1}`).toBeDefined();
        const people = state.humans.filter((h) => h.alive && h.peopleId === (kept as Artifact & { peopleId?: number }).peopleId);
        expect(people.length, `people alive after era ${era + 1}`).toBeGreaterThan(0);
        for (const h of people) {
          const v = keptStory!.versions.find((x) => x.holderId === h.id);
          expect(v, `${h.name} holds the story after era ${era + 1}`).toBeDefined();
          expect(v!.fidelity, `${h.name} fidelity after era ${era + 1}`).toBe(1);
          expect(v!.text).toBe(MESSAGE);
        }
        expect(state.eraModel?.aggregates.some((a) => a.hasInscription)).toBe(true);
      }

      // Dawn recitation still runs after the era and fidelity stays 1.0.
      const afterEraEvents = runner.sim.step(144);
      runner.recordEvents(afterEraEvents);
      expect(afterEraEvents.some((e) => e.type === 'recitation')).toBe(true);
      for (const h of runner.sim.state.humans.filter((x) => x.alive)) {
        const storyNow = runner.sim.state.stories.find((s) => s.originalText === MESSAGE)!;
        const v = storyNow.versions.find((x) => x.holderId === h.id);
        if (v) expect(v.fidelity).toBe(1);
      }
    } finally {
      await t.close();
    }
  }, 120_000);
});
