import { BIOMES, DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import type { WorldState } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

type Artifact = WorldState['artifacts'][number];
type Story = WorldState['stories'][number];
type Fact = WorldState['facts'][number];
type Human = WorldState['humans'][number];

const LAND = [
  'beach',
  'grass',
  'forest',
  'dense_forest',
  'scrub',
  'desert',
  'hills',
  'mountain',
  'peak',
  'ford',
  'marsh',
] as const;

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
}

async function boot(t: TestApp, opts: { noWonders?: boolean } = {}): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: {
      config: {
        ...DEFAULT_WORLD_CONFIG,
        seed: 22,
        size: 'S',
        name: 'Signs isle',
        vows: {
          noWonders: opts.noWonders ?? false,
          addressMode: 'anyone',
          worldNotPeople: false,
        },
      },
    },
  });
  expect(res.statusCode).toBe(201);
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  return { id, cookie, runner };
}

function biomeName(state: WorldState, x: number, y: number): string {
  const map = state.map!;
  return BIOMES[map.biome[y * map.size + x]!] ?? '';
}

function tilesOf(state: WorldState, names: readonly string[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const map = state.map!;
  for (let y = 0; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      if (names.includes(biomeName(state, x, y))) out.push([x, y]);
    }
  }
  return out;
}

function firstTile(state: WorldState, names: readonly string[]): [number, number] {
  const tiles = tilesOf(state, names);
  if (tiles.length === 0) throw new Error(`no ${names.join('/')} tile`);
  return tiles[0]!;
}

function farTile(state: WorldState, from: [number, number], minDist = 12): [number, number] {
  const tiles = tilesOf(state, LAND);
  const found = tiles.find(
    ([x, y]) => Math.max(Math.abs(x - from[0]), Math.abs(y - from[1])) >= minDist,
  );
  if (!found) throw new Error('no far tile');
  return found;
}

function addHuman(world: World, name: string, sex: 'F' | 'M', x: number, y: number): Human {
  const sim = world.runner.sim;
  const humanId = sim.createHuman({ name, sex, x, y, surprise: true }).humanId;
  return sim.state.humans.find((h) => h.id === humanId)!;
}

function addArtifact(
  world: World,
  kind: Artifact['kind'],
  x: number,
  y: number,
  extra: Partial<Artifact> = {},
): Artifact {
  const sim = world.runner.sim;
  const artifact: Artifact = {
    id: ++sim.state.counters.artifact!,
    kind,
    makerId: 1,
    x,
    y,
    createdTick: sim.tick,
    deityId: null,
    ...extra,
  };
  sim.state.artifacts.push(artifact);
  return artifact;
}

function addStory(
  world: World,
  originKind: Story['originKind'],
  text: string,
  holderIds: number[],
): Story {
  const sim = world.runner.sim;
  const story: Story = {
    id: ++sim.state.counters.story!,
    originKind,
    originalText: text,
    originTick: sim.tick,
    importance: originKind === 'creator_message' || originKind === 'commandment' ? 10 : 6,
    versions: holderIds.map((holderId) => ({
      holderId,
      text,
      fidelity: 1,
      generation: sim.state.humans.find((h) => h.id === holderId)?.generation ?? 0,
      learnedTick: sim.tick,
      fromId: null,
      written: false,
    })),
  };
  sim.state.stories.push(story);
  return story;
}

function addFact(
  world: World,
  object: Fact['object'],
  text = 'a crack runs from its heart',
): Fact {
  const sim = world.runner.sim;
  const fact: Fact = {
    id: ++sim.state.counters.fact!,
    object,
    kind: 'flaw',
    text,
    revealBy: 'BREAK',
    revealed: false,
    revealedTick: null,
  };
  sim.state.facts.push(fact);
  return fact;
}

function addNode(world: World, x: number, y: number, withFact = true): { id: number } {
  const sim = world.runner.sim;
  const id = Math.max(0, ...sim.state.nodes.map((n) => n.id)) + 1;
  sim.state.nodes.push({ id, kind: 'stone', x, y, qty: 1e9, max: 1e9 });
  if (withFact) addFact(world, { kind: 'node', id }, 'the stone is hollow where the rain got in');
  return { id };
}

async function moveReq(
  t: TestApp,
  world: World,
  objectId: number,
  x: number,
  y: number,
  kind?: 'artifact' | 'node' | 'relic' | 'human',
) {
  return t.app.inject({
    method: 'POST',
    url: `/api/worlds/${world.id}/signs`,
    headers: { cookie: world.cookie, origin: TEST_ORIGIN },
    payload: { objectId, x, y, ...(kind ? { kind } : {}) },
  });
}

interface LedgerRow {
  kind: string;
  summary: string;
  details: Record<string, unknown>;
}

async function ledger(t: TestApp, world: World): Promise<LedgerRow[]> {
  const res = await t.app.inject({
    method: 'GET',
    url: `/api/worlds/${world.id}/ledger`,
    headers: { cookie: world.cookie },
  });
  expect(res.statusCode).toBe(200);
  return res.json() as LedgerRow[];
}

describe('P12.2 C-SIGNS: signs', () => {
  it('only objects with a history can move; carried items, living things and wonders-off are refused', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      const [landX, landY] = firstTile(sim.state, LAND);
      const ash = addHuman(world, 'Ash', 'F', landX, landY);

      const figure = addArtifact(world, 'figure', landX, landY);
      const noHistory = await moveReq(t, world, figure.id, landX, landY);
      expect(noHistory.statusCode).toBe(409);
      expect(noHistory.json()).toMatchObject({ error: 'sign_no_history' });

      const plain = addNode(world, landX, landY, false);
      const plainNode = await moveReq(t, world, plain.id, landX, landY);
      expect(plainNode.statusCode).toBe(409);
      expect(plainNode.json()).toMatchObject({ error: 'sign_no_history' });

      const living = await moveReq(t, world, ash.id, landX, landY, 'human');
      expect(living.statusCode).toBe(409);
      expect(living.json()).toMatchObject({ error: 'sign_living' });

      const relicId = 77001;
      ash.inventory.push({
        item: 'stone',
        qty: 1,
        acquiredTick: 0,
        id: relicId,
        relic: {
          kind: 'stone',
          label: 'a chip of the stele',
          storyId: null,
          giverId: null,
          holders: [ash.id],
        },
      });
      const carried = await moveReq(t, world, relicId, landX, landY, 'relic');
      expect(carried.statusCode).toBe(409);
      expect(carried.json()).toMatchObject({ error: 'sign_carried' });

      const stele = addArtifact(world, 'stele', landX, landY, {
        text: 'The old stone remembers the voice.',
      });
      const [oceanX, oceanY] = firstTile(sim.state, ['ocean']);
      const bad = await moveReq(t, world, stele.id, oceanX, oceanY);
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toMatchObject({ error: 'sign_bad_destination' });

      const out = await moveReq(t, world, stele.id, -1, -1);
      expect(out.statusCode).toBe(400);
      expect(out.json()).toMatchObject({ error: 'sign_bad_destination' });

      const vow = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/vows`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { vow: 'noWonders', value: true },
      });
      expect(vow.statusCode).toBe(200);
      const refused = await moveReq(t, world, stele.id, landX, landY);
      expect(refused.statusCode).toBe(403);
      expect(refused.json()).toMatchObject({ error: 'vow_no_wonders' });

      expect(sim.state.interventions).toBe(0);
      expect((await ledger(t, world)).filter((e) => e.kind === 'sign.moved')).toHaveLength(0);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('the object keeps its facts and stories', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      const [oldX, oldY] = firstTile(sim.state, LAND);
      const [newX, newY] = farTile(sim.state, [oldX, oldY], 4);
      const ash = addHuman(world, 'Ash', 'F', oldX, oldY);
      const story = addStory(world, 'event', 'The old stone remembers the voice.', [ash.id]);
      const stele = addArtifact(world, 'stele', oldX, oldY, {
        text: 'The old stone remembers the voice.',
        storyId: story.id,
      });
      const fact = addFact(world, { kind: 'artifact', id: stele.id }, 'a vein of white quartz runs through its foot');

      const res = await moveReq(t, world, stele.id, newX, newY);
      expect(res.statusCode).toBe(201);
      const moved = sim.state.artifacts.find((a) => a.id === stele.id)!;
      expect(moved.x).toBe(newX);
      expect(moved.y).toBe(newY);
      expect(moved.text).toBe('The old stone remembers the voice.');
      expect(moved.storyId).toBe(story.id);
      expect(sim.state.stories.find((s) => s.id === story.id)!.originalText).toBe(
        'The old stone remembers the voice.',
      );
      expect(sim.state.facts.find((f) => f.id === fact.id)).toMatchObject({
        object: { kind: 'artifact', id: stele.id },
        text: 'a vein of white quartz runs through its foot',
      });

      const factsRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/objects/artifact/${stele.id}/facts`,
        headers: { cookie: world.cookie },
      });
      expect(factsRes.statusCode).toBe(200);
      expect(factsRes.json()).toMatchObject([{ id: fact.id }]);

      // A stone node that holds a hidden fact may move too and keeps its fact.
      const [nodeOldX, nodeOldY] = firstTile(sim.state, LAND);
      const node = addNode(world, nodeOldX, nodeOldY, true);
      const nodeFact = sim.state.facts.find(
        (f) => f.object.kind === 'node' && f.object.id === node.id,
      )!;
      const nodeRes = await moveReq(t, world, node.id, newX, newY, 'node');
      expect(nodeRes.statusCode).toBe(201);
      const nodeState = sim.state.nodes.find((n) => n.id === node.id)!;
      expect(nodeState.x).toBe(newX);
      expect(nodeState.y).toBe(newY);
      expect(sim.state.facts.find((f) => f.id === nodeFact.id)!.object).toMatchObject({
        kind: 'node',
        id: node.id,
      });

      const rows = await ledger(t, world);
      const movedRow = rows.find((e) => e.kind === 'sign.moved')!;
      expect(movedRow.details).toMatchObject({
        objectId: node.id,
        fromX: nodeOldX,
        fromY: nodeOldY,
        toX: newX,
        toY: newY,
      });
      expect(movedRow.summary).toMatch(/^a sign moved (?:near|[a-z]+ of) its old place$/);
      const stored = t.db.prepare("SELECT summary FROM ledger WHERE world_id = ? AND kind = 'sign.moved' ORDER BY seq DESC LIMIT 1");
      expect(stored.get(world.id)).toMatchObject({ summary: movedRow.summary });

      // A saved Ledger from before 2.0 still has the tile coordinates in its summary.
      const oldSummary = 'a sign moved: (12, 30) → (13, 31)';
      t.db.prepare("UPDATE ledger SET summary = ? WHERE world_id = ? AND kind = 'sign.moved'").run(oldSummary, world.id);
      const reopened = (await ledger(t, world)).find((e) => e.kind === 'sign.moved');
      expect(reopened).toMatchObject({ summary: movedRow.summary, details: movedRow.details });
      expect(stored.get(world.id)).toMatchObject({ summary: oldSummary });
      const counted = rows.filter((e) => e.kind === 'intervention.counted');
      expect(counted).toHaveLength(2);
      expect(counted.map((r) => r.details)).toEqual(
        expect.arrayContaining([expect.objectContaining({ kind: 'sign', refId: stele.id })]),
      );
      expect(sim.state.interventions).toBe(2);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('people within 3 who know it recognise it; a prayer for a sign or a held story gives trust +0.3 and faith +10; awareness +1 at level >= 1', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      const [destX, destY] = firstTile(sim.state, LAND);
      const [oldX, oldY] = farTile(sim.state, [destX, destY], 12);

      const praying = addHuman(world, 'Praying', 'F', destX, destY);
      const storyHolder = addHuman(world, 'Story', 'M', destX, destY);
      const objectOnly = addHuman(world, 'Object', 'F', destX, destY);
      const unknowing = addHuman(world, 'Stranger', 'M', destX, destY);
      const far = addHuman(world, 'Far', 'F', oldX, oldY);

      const objectStory = addStory(world, 'event', 'A stone was raised by the river.', [
        objectOnly.id,
        far.id,
      ]);
      addStory(world, 'creator_message', 'The voice said: remember the stone.', [
        storyHolder.id,
      ]);
      const stele = addArtifact(world, 'stele', oldX, oldY, {
        text: 'A stone was raised by the river.',
        storyId: objectStory.id,
      });
      const fact = addFact(world, { kind: 'artifact', id: stele.id });
      praying.belief.knownFactIds = [fact.id];
      storyHolder.belief.knownFactIds = [fact.id];

      // Praying knew the object through its flaw, prayed for a sign and had
      // sighted the signature (awareness 1).
      sim.state.prayers.push({
        id: sim.state.nextPrayerId++,
        humanId: praying.id,
        tick: sim.tick - 144,
        text: 'Show me a sign.',
        status: 'open',
        chargedThroughDay: -1,
      });
      praying.belief.awareness = 1;
      praying.belief.sightings.sky = sim.tick;
      for (const h of [praying, storyHolder, objectOnly, unknowing, far]) {
        h.belief.trustInVoice = 0.2;
        h.belief.faith = 30;
      }

      const res = await moveReq(t, world, stele.id, destX, destY);
      expect(res.statusCode).toBe(201);

      const reacts = sim.state.newMindRequests.filter((r) => r.kind === 'REACT');
      const reactFor = (id: number) => reacts.find((r) => r.subjects.includes(id));

      for (const knower of [praying, storyHolder, objectOnly]) {
        const req = reactFor(knower.id);
        expect(req, knower.name).toBeDefined();
        expect(req!.payload).toMatchObject({ salience: 9 });
        expect(String(req!.payload.eventText)).toMatch(/moved in the night/i);
      }
      expect(reactFor(far.id)).toBeUndefined();

      expect(praying.belief.trustInVoice).toBeCloseTo(0.5, 5);
      expect(praying.belief.faith).toBeCloseTo(40, 5);
      expect(praying.belief.awareness).toBe(2);
      expect(storyHolder.belief.trustInVoice).toBeCloseTo(0.5, 5);
      expect(storyHolder.belief.faith).toBeCloseTo(40, 5);
      expect(storyHolder.belief.awareness).toBe(0);
      expect(objectOnly.belief.trustInVoice).toBeCloseTo(0.2, 5);
      expect(objectOnly.belief.faith).toBeCloseTo(30, 5);
      expect(objectOnly.belief.awareness).toBe(0);

      const strangerReq = reactFor(unknowing.id);
      expect(strangerReq).toBeDefined();
      expect(strangerReq!.payload).toMatchObject({
        salience: 3,
        eventText: 'A stone where none was.',
      });
      expect(unknowing.belief.trustInVoice).toBeCloseTo(0.2, 5);
      expect(unknowing.belief.faith).toBeCloseTo(30, 5);

      const mem = (id: number) =>
        t.db
          .prepare('SELECT importance, kind FROM memories WHERE world_id = ? AND human_id = ?')
          .all(world.id, id) as unknown as Array<{ importance: number; kind: string }>;
      for (const knower of [praying, storyHolder, objectOnly]) {
        expect(mem(knower.id).some((m) => m.importance === 9)).toBe(true);
      }
      expect(mem(unknowing.id).some((m) => m.importance === 9)).toBe(false);

      const seen = (sim.state as unknown as { signSeenLog?: Array<{ humanId: number }> }).signSeenLog ?? [];
      expect(seen.map((s) => s.humanId)).toEqual(
        expect.arrayContaining([praying.id, storyHolder.id, objectOnly.id]),
      );
      expect(seen.map((s) => s.humanId)).not.toContain(unknowing.id);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('someone who doesn\'t know it sees only a stone', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      const [destX, destY] = firstTile(sim.state, LAND);
      const [oldX, oldY] = farTile(sim.state, [destX, destY], 12);
      const stranger = addHuman(world, 'Stranger', 'M', destX, destY);
      const knower = addHuman(world, 'Far', 'F', oldX, oldY);
      const story = addStory(world, 'event', 'An old stone was set here.', [knower.id]);
      const stele = addArtifact(world, 'stele', oldX, oldY, {
        text: 'An old stone was set here.',
        storyId: story.id,
      });
      stranger.belief.trustInVoice = 0.1;
      stranger.belief.faith = 20;

      const res = await moveReq(t, world, stele.id, destX, destY);
      expect(res.statusCode).toBe(201);
      const reacts = sim.state.newMindRequests.filter(
        (r) => r.kind === 'REACT' && r.subjects.includes(stranger.id),
      );
      expect(reacts).toHaveLength(1);
      expect(reacts[0]!.payload).toMatchObject({
        salience: 3,
        eventText: 'A stone where none was.',
      });
      expect(
        sim.state.newMindRequests.filter((r) => r.kind === 'REACT' && r.subjects.includes(knower.id)),
      ).toHaveLength(0);
      expect(stranger.belief.trustInVoice).toBeCloseTo(0.1, 5);
      expect(stranger.belief.faith).toBeCloseTo(20, 5);
      const rows = t.db
        .prepare('SELECT importance FROM memories WHERE world_id = ? AND human_id = ?')
        .all(world.id, stranger.id) as unknown as Array<{ importance: number }>;
      expect(rows.some((r) => r.importance === 9)).toBe(false);
    } finally {
      await t.close();
    }
  }, 20_000);
});
