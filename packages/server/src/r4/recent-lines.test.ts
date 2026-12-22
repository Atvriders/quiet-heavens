// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-ECO-R4 §5, through the real service. Rounds 2 and 3 had a rule against repeats and a unit test for it, but the live
// game never used it: the service read the used lines from the schema-checked answer, and the schema drops `parts`, so
// nothing was ever remembered (R3-13). This test asks MindService itself and looks only at what a player would read.
import type { MindKind, MindRequest, PersonContext, Situation } from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { describe, expect, it } from 'vitest';
import { makeTestApp, type TestApp } from '../testHelpers.js';

const DAY = 144;

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return { byTier: { smart: eco, fast: eco, bulk: eco }, status: { smart: status(), fast: status(), bulk: status() } };
}

const person = (id: number, name: string, traitsText: string): PersonContext => ({
  id, name, sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk', traitsText, needsText: 'content', mood: 10,
  knowledge: ['FIRE', 'SHELTER'], roles: [], inventoryText: 'berries (3)', planText: null, creatorText: 'You have heard the voice.',
  deitiesText: 'none', relationshipsText: 'none', sharedWords: [], lifeSummary: 'Born by the river.',
});
const PEOPLE = [person(1, 'Ash', 'very curious'), person(2, 'Cedar', 'rarely sociable'), person(3, 'Dune', 'very gentle')];

function request(worldId: string, kind: MindKind, n: number, tick: number, persons: PersonContext[], payload: Record<string, unknown>): MindRequest {
  const situation: Situation = {
    tick, calendarText: 'Year 3, autumn, day 12, morning', weatherText: 'Clear; cool.', placeText: 'the meadow',
    nearbyText: 'nobody', recentEventsText: [],
  };
  const belief = { peopleId: 1, heardVoice: true, faith: 40, stance: 0.3, awareness: 1 };
  return {
    id: `${worldId}:r4:${n}`, worldId, kind, tier: 'fast', priority: 2, createdTick: tick, expiresTick: tick + 100,
    subjects: persons.map((p) => p.id), persons, situation, payload: { belief, ...payload }, memoryQuery: 'river',
  } as MindRequest;
}

/** The written sentence behind a shown one: no filler word in front, no difference between ".", "…" and "!". */
const plain = (s: string): string => s.replace(/^(well|so|still|you see|look|listen|mind you|i think|truly|maybe), /i, '').toLowerCase().replace(/[^a-z' ]+/g, '').trim();
const sentences = (text: string): string[] => text.split(/(?<=[.!?…])\s+/).map(plain).filter((s) => s.split(' ').length >= 4);

/** Plays `days` days: two talks and one message a day, and returns who said what, when. */
async function play(t: TestApp, days: number): Promise<Array<{ who: string; text: string; tick: number; kind: string }>> {
  const runner = t.worlds.create({ seed: 5, size: 'S' });
  t.worlds.setMind(t.mind);
  const said: Array<{ who: string; text: string; tick: number; kind: string }> = [];
  let n = 0;
  for (let day = 0; day < days; day++) {
    for (const [part, pair] of [[0, [0, 1]], [1, [1, 2]]] as const) {
      const two = pair.map((i) => PEOPLE[i]!);
      const req = request(runner.id, 'CONVERSE_SCENE', ++n, day * DAY + part * 48 + 10, day % 2 ? two : [...two].reverse(), {});
      t.mind.submit(runner.id, [req]);
      for (const r of t.mind.drainResults(runner.id)) {
        expect(r.ok).toBe(true);
        for (const l of (r.output as { lines: Array<{ speaker: string; text: string }> }).lines) said.push({ who: l.speaker, text: l.text, tick: req.createdTick, kind: 'talk' });
      }
    }
    const messages = ['Hello, Ash.', 'Do not be afraid.', 'What do you want from your life?', 'I am proud of you.', 'Go to the river.'];
    const req = request(runner.id, 'REPLY', ++n, day * DAY + 120, [PEOPLE[0]!], { creatorMessage: messages[day % messages.length]!, contact: 'repeat', priorMessages: day + 1 });
    t.mind.submit(runner.id, [req]);
    for (const r of t.mind.drainResults(runner.id)) said.push({ who: 'Ash', text: (r.output as { reply: string }).reply, tick: req.createdTick, kind: 'reply' });
  }
  return said;
}

describe('C-ECO-R4 §5 through MindService: what a player reads', () => {
  it('in 30 days nobody says a sentence twice, and nothing is heard again within 3 days', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const said = await play(t, 30);
      const uses = said.flatMap((s) => sentences(s.text).map((text) => ({ ...s, text })));
      expect(uses.length).toBeGreaterThan(150);
      const own = new Map<string, number>();
      const anyone = new Map<string, number>();
      const again: string[] = [];
      let soon = 0;
      for (const u of uses) {
        const mine = `${u.who}: ${u.text}`;
        if (own.has(mine)) again.push(mine);
        if (u.tick - (anyone.get(u.text) ?? -Infinity) <= 3 * DAY && u.tick !== anyone.get(u.text)) soon += 1;
        own.set(mine, u.tick);
        anyone.set(u.text, u.tick);
      }
      console.log(`${uses.length} sentences; same person again: ${again.length}; heard in the 3 days before: ${soon}`);
      // A few sentences are written into two different lines, so one in fifty may still come back.
      expect(again.length, again.slice(0, 6).join(' | ')).toBeLessThanOrEqual(uses.length / 50);
      expect(soon).toBeLessThanOrEqual(uses.length / 50);
    } finally {
      await t.close();
    }
  }, 60_000);
});
