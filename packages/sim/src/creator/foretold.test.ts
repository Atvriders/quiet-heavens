// P15.3 C-FORETOLD: what the voice announces, and the world proving it right or wrong.
import { TICKS_PER_DAY, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { giveBirth, conceive, kill } from '../humans/life.js';
import type { Human } from '../humans/model.js';
import type { Sim } from '../sim.js';
import { stateHash } from '../testing.js';
import { diaryDay } from '../talk/diary.js';
import { rewriteWeather } from '../weather/table.js';
import { play, reopened, say, village } from '../../test/village.js';
import { foretoldHourly } from './foretold.js';

const DAY = TICKS_PER_DAY;
const STORM_DOUBT = 'What the voice said did not come.';

/** Today and the next days, all clear except the given days and sky. */
function weather(sim: Sim, through: number, wet: ReadonlyArray<readonly [number, 'rain' | 'storm']>): void {
  const byDay = new Map(wet);
  rewriteWeather(sim.state, 0, through, (d) => {
    const sky = byDay.get(d.dayIndex);
    Object.assign(d, sky === undefined
      ? { sky: 'clear', precipMm: 0, windStrength: 0 }
      : { sky, precipMm: sky === 'storm' ? 30 : 15, windStrength: sky === 'storm' ? 3 : 1 });
  });
}

let messageId = 0;
/** A message from the voice, with no mind answer needed: the tests look at the world. */
function tell(sim: Sim, h: Human, text: string): void {
  sim.deliverCreatorMessage({ threadId: 5000 + h.id, messageId: ++messageId, toIds: [h.id], text, kind: 'speech', factId: null });
  sim.drainMindRequests();
  sim.state.mindRequests.splice(0);
  sim.state.eventBuffer.splice(0);
}

const resolved = (events: readonly SimEvent[], h: Human): SimEvent[] =>
  events.filter((e) => e.type === 'foretold.resolved' && e.humanId === h.id);

describe('R7 C-FORETOLD: what the voice announces', () => {
  it('rain is announced and comes: trust, a moment, and they come to say so', () => {
    const sim = village({ adults: 2, children: 0, food: 200, trust: 0.6, seed: 13 });
    const h = sim.state.humans[0]! as Human;
    weather(sim, 3, [[1, 'rain']]);
    const answer = say(sim, h, 'It will rain tomorrow.');
    expect(h.foretold).toHaveLength(1);
    expect(h.foretold![0]).toMatchObject({ what: 'rain', who: null, tick: 0, dueTick: (0 + 1 + 1) * DAY - 36, status: 'open' });
    expect(answer.left.foretold).not.toBeNull();
    expect(answer.left.foretold!.came).toMatch(/rained/i);
    expect(answer.left.foretold!.not).toMatch(/rain/i);
    expect(h.foretold![0]!.came).toBe(answer.left.foretold!.came);
    expect(h.foretold![0]!.not).toBe(answer.left.foretold!.not);
    const before = h.belief.trustInVoice;
    const events = sim.step(2 * DAY);
    expect(h.foretold![0]!.status).toBe('came');
    expect(resolved(events, h)).toMatchObject([{ what: 'rain', whoId: null, came: true }]);
    expect(h.diary?.life.some((m) => m.kind === 'came_true')).toBe(true);
    expect(h.belief.trustInVoice).toBeCloseTo(Math.min(1, before + 0.08), 5);
    expect(h.belief.doubts).not.toContain(STORM_DOUBT);
    const said = events.filter((e) => e.type === 'creator.reply' && e.humanId === h.id);
    expect(said.length).toBeGreaterThanOrEqual(1);
    expect((said[0] as { text: string }).text).toMatch(/rained/i);
  });

  it('a storm that does not come costs trust and one doubt', () => {
    const sim = village({ adults: 2, children: 0, food: 500, trust: 0.6, seed: 17 });
    const h = sim.state.humans[0]! as Human;
    weather(sim, 14, []);
    tell(sim, h, 'A storm is coming.');
    expect(h.foretold).toHaveLength(1);
    expect(h.foretold![0]).toMatchObject({ what: 'storm', status: 'open' });
    const before = h.belief.trustInVoice;
    const events = sim.step(11 * DAY);
    expect(h.foretold![0]!.status).toBe('not');
    expect(resolved(events, h)).toMatchObject([{ what: 'storm', came: false }]);
    expect(h.belief.trustInVoice).toBeCloseTo(Math.max(0, before - 0.06), 5);
    expect(h.belief.doubts.filter((d) => d === STORM_DOUBT)).toHaveLength(1);
  });

  it('what is there already when the voice speaks does not count, only when it comes anew', () => {
    const sim = village({ adults: 2, children: 0, food: 400, trust: 0.6, seed: 19 });
    const h = sim.state.humans[0]! as Human;
    // It rains today and in two days, not tomorrow. Rain today must not count for "in two days".
    weather(sim, 4, [[0, 'rain'], [2, 'rain']]);
    const day0 = diaryDay(sim.state.tick);
    const answer = say(sim, h, 'It will rain in two days.');
    expect(answer.left.foretold).not.toBeNull();
    expect(h.foretold![0]).toMatchObject({ what: 'rain', fromTick: (day0 + 1) * DAY - 36, status: 'open' });
    sim.state.eventBuffer.splice(0);
    const events = sim.step(1 * DAY);
    expect(resolved(events, h)).toHaveLength(0);
    expect(h.foretold![0]!.status).toBe('open');
    const later = sim.step(2 * DAY);
    expect(h.foretold![0]!.status).toBe('came');
    const hit = resolved(later, h)[0] as { tick: number };
    expect(hit.tick).toBeGreaterThanOrEqual((day0 + 1) * DAY - 36);

    // A rainbow standing already is not the one it announced.
    const sim2 = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 23 });
    const h2 = sim2.state.humans[0]! as Human;
    sim2.state.rainbowHours = { from: 0, until: 18 };
    tell(sim2, h2, 'A rainbow will come.');
    expect(h2.foretold![0]).toMatchObject({ what: 'rainbow', fromTick: 18 });
    sim2.step(1 * DAY);
    expect(h2.foretold![0]!.status).toBe('open');
    sim2.state.rainbowHours = { from: sim2.state.tick, until: sim2.state.tick + 18 };
    const ev2 = sim2.step(1 * DAY);
    expect(h2.foretold![0]!.status).toBe('came');
    expect(resolved(ev2, h2)).toHaveLength(1);

    // A pack already near home is not a pack that comes.
    const sim3 = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 29 });
    const h3 = sim3.state.humans[0]! as Human;
    for (const herd of sim3.state.herds) if (herd.kind === 'wolf') { herd.x = h3.homeX + 60; herd.y = h3.homeY + 60; }
    const wolfId = sim3.state.herds.length + 900;
    const pack = { id: wolfId, kind: 'wolf' as const, x: h3.homeX + 2, y: h3.homeY, size: 2, state: 'hunt' as const, lastKillTick: null, lastDrinkTick: null };
    sim3.state.herds.push(pack);
    tell(sim3, h3, 'The wolves will come tonight.');
    foretoldHourly(sim3.state);
    expect(h3.foretold![0]!.status).toBe('open');
    sim3.state.eventBuffer.splice(0);
    pack.x = h3.homeX + 60;
    pack.y = h3.homeY + 60;
    sim3.step(6);
    expect(h3.foretold![0]!.status).toBe('open');
    pack.x = h3.homeX + 2;
    pack.y = h3.homeY;
    const ev3 = sim3.step(6);
    expect(h3.foretold![0]!.status).toBe('came');
    expect(resolved(ev3, h3)).toHaveLength(1);
  });

  it('a child, a death, wolves and a herd are judged by what happens', () => {
    // A child of the one named.
    const sim = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 31 });
    const [a, b] = sim.state.humans as [Human, Human];
    tell(sim, a, `${a.name} will have a child.`);
    expect(a.foretold![0]).toMatchObject({ what: 'birth', who: a.id });
    sim.step(1);
    conceive(sim.state, a, b);
    giveBirth(sim.state, a);
    sim.step(6);
    expect(a.foretold![0]!.status).toBe('came');

    // Anybody's child in the people, when no one is named.
    const simB = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 32 });
    const [m, f] = simB.state.humans as [Human, Human];
    tell(simB, m, 'A baby will be born this week.');
    expect(m.foretold![0]).toMatchObject({ what: 'birth', who: null });
    simB.step(1);
    conceive(simB.state, m, f);
    giveBirth(simB.state, m);
    simB.step(6);
    expect(m.foretold![0]!.status).toBe('came');

    // A named death, and a dead person already ends a death announcement as come.
    const simC = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 33 });
    const [watcher, doomed] = simC.state.humans as [Human, Human];
    tell(simC, watcher, `${doomed.name} will die.`);
    simC.step(1);
    kill(simC.state, doomed, 'illness');
    simC.step(6);
    expect(watcher.foretold![0]!.status).toBe('came');

    const simD = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 34 });
    const [seer, gone] = simD.state.humans as [Human, Human];
    kill(simD.state, gone, 'illness');
    tell(simD, seer, `${gone.name} will die.`);
    simD.step(6);
    expect(seer.foretold![0]!.status).toBe('came');

    // A dead parent-to-be ends a birth announcement as not come.
    const simE = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 35 });
    const [parentToBe, other] = simE.state.humans as [Human, Human];
    tell(simE, other, `${parentToBe.name} will have a child.`);
    kill(simE.state, parentToBe, 'illness');
    simE.step(6);
    expect(other.foretold![0]!.status).toBe('not');

    // Wolves within 12 tiles of home, and deer within 8.
    const simF = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 36 });
    const home = simF.state.humans[0]! as Human;
    for (const herd of simF.state.herds) { herd.x = home.homeX + 60; herd.y = home.homeY + 60; }
    tell(simF, home, 'The wolves will come tonight.');
    simF.state.herds.push({ id: 901, kind: 'wolf', x: home.homeX + 12, y: home.homeY, size: 2, state: 'hunt', lastKillTick: null, lastDrinkTick: null });
    simF.step(6);
    expect(home.foretold![0]!.status).toBe('came');

    const simG = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 37 });
    const home2 = simG.state.humans[0]! as Human;
    for (const herd of simG.state.herds) { herd.x = home2.homeX + 60; herd.y = home2.homeY + 60; }
    tell(simG, home2, 'A herd of deer is coming.');
    simG.state.herds.push({ id: 902, kind: 'deer', x: home2.homeX + 8, y: home2.homeY, size: 4, state: 'graze', lastKillTick: null, lastDrinkTick: null });
    simG.step(6);
    expect(home2.foretold![0]!.status).toBe('came');
  });

  it('at most three are open, and the same thing announced twice counts once', () => {
    const sim = village({ adults: 2, children: 0, food: 100, trust: 0.6, seed: 41 });
    const h = sim.state.humans[0]! as Human;
    tell(sim, h, 'It will rain tomorrow.');
    tell(sim, h, 'It will rain tomorrow.');
    expect(h.foretold).toHaveLength(1);
    tell(sim, h, 'A storm is coming.');
    tell(sim, h, 'You will die.');
    tell(sim, h, 'The wolves will come tonight.');
    expect(h.foretold!.filter((f) => f.status === 'open')).toHaveLength(3);
    expect(h.foretold!.filter((f) => f.what === 'rain')).toHaveLength(1);
    expect(h.foretold!.map((f) => f.what)).toEqual(['rain', 'storm', 'death']);
    expect(h.foretold!.length).toBeLessThanOrEqual(6);
  });

  it('the same kind again within thirty days counts half', () => {
    const sim = village({ adults: 2, children: 0, food: 1000, trust: 0.4, seed: 43 });
    const h = sim.state.humans[0]! as Human;
    weather(sim, 5, [[1, 'rain'], [2, 'rain'], [3, 'rain']]);
    tell(sim, h, 'It will rain tomorrow.');
    const t0 = h.belief.trustInVoice;
    sim.step(1 * DAY + 6); // past the morning of the named day
    expect(h.foretold![0]!.status).toBe('came');
    const d1 = h.belief.trustInVoice - t0;
    expect(d1).toBeCloseTo(0.08, 5);
    tell(sim, h, 'It will rain tomorrow.');
    expect(h.foretold).toHaveLength(2);
    const t1 = h.belief.trustInVoice;
    sim.step(2 * DAY);
    expect(h.foretold![1]!.status).toBe('came');
    const d2 = h.belief.trustInVoice - t1;
    expect(d2).toBeCloseTo(0.04, 5);
  });

  it('a promise of rain that fails leaves one doubt and not two', () => {
    const sim = village({ adults: 2, children: 0, food: 1000, trust: 0.6, seed: 47 });
    const h = sim.state.humans[0]! as Human;
    weather(sim, 40, []);
    tell(sim, h, 'I promise that it will rain tomorrow.');
    sim.step(40 * DAY);
    expect(h.foretold![0]!.status).toBe('not');
    expect(sim.state.creatorPromises?.find((p) => p.humanId === h.id)?.status).toBe('broken');
    expect(h.belief.doubts.filter((d) => d === STORM_DOUBT)).toHaveLength(1);
    expect(h.belief.doubts.filter((d) => d === 'A promise was not kept.')).toHaveLength(0);
  });

  it('a world saved in between judges it on the same tick', () => {
    const sim = village({ adults: 2, children: 0, food: 200, trust: 0.6, seed: 53 });
    const h = sim.state.humans[0]! as Human;
    weather(sim, 3, [[1, 'rain']]);
    tell(sim, h, 'It will rain tomorrow.');
    sim.step(30);
    const again = reopened(sim);
    const a = play(sim, 2 * DAY);
    const b = play(again, 2 * DAY);
    const ha = sim.state.humans.find((x) => x.id === h.id)!;
    const hb = again.state.humans.find((x) => x.id === h.id)!;
    expect(ha.foretold![0]!.status).toBe('came');
    expect(hb.foretold![0]!.status).toBe('came');
    const ra = resolved(a.events, ha)[0] as { tick: number } | undefined;
    const rb = resolved(b.events, hb)[0] as { tick: number } | undefined;
    expect(ra).toBeDefined();
    expect(rb).toBeDefined();
    expect(ra!.tick).toBe(rb!.tick);
    expect(stateHash(again)).toBe(stateHash(sim));
  });

  // Found in the review of 2.2.0: people answer while the world stands still, so two announcements can have the same tick.
  it('keeps the right words for two things announced in the same moment, and for one announced again', () => {
    const sim = village({ adults: 2, children: 0, food: 200, trust: 0.6, seed: 13 });
    const h = sim.state.humans[0]! as Human;
    weather(sim, 12, [[1, 'rain']]);
    const at = sim.state.tick;
    const rain = say(sim, h, 'It will rain tomorrow.').left.foretold!;
    const storm = say(sim, h, 'A storm is coming.').left.foretold!;
    expect(sim.state.tick).toBe(at);
    const words = (what: string) => h.foretold!.filter((f) => f.what === what).map((f) => [f.came, f.not]);
    expect(words('rain')).toEqual([[rain.came, rain.not]]);
    expect(words('storm')).toEqual([[storm.came, storm.not]]);
    // The rain is announced again. That changes nothing, least of all what they will say about the storm.
    say(sim, h, 'It will rain tomorrow.');
    expect(h.foretold).toHaveLength(2);
    expect(words('storm')).toEqual([[storm.came, storm.not]]);
  });

  it('"It will not rain tomorrow", said in the rain, is judged by tomorrow; "today" is judged by today', () => {
    const start = (text: string, seed: number): Human => {
      const sim = village({ adults: 2, children: 0, food: 200, trust: 0.6, seed });
      weather(sim, 4, [[0, 'rain']]);
      const h = sim.state.humans[0]! as Human;
      tell(sim, h, text);
      expect(h.foretold).toMatchObject([{ what: 'dry', status: 'open' }]);
      sim.step(2 * DAY);
      return h;
    };
    expect(start('It will not rain tomorrow.', 13).foretold![0]!.status).toBe('came');
    expect(start('It will not rain today.', 17).foretold![0]!.status).toBe('not');
  });
});
