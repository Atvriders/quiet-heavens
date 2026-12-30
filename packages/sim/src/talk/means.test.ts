// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-ERRAND §5: what has to come first, and what there is no help for.
import { LACKS, TICKS_PER_DAY, type ActionKind, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { agree, clock, play, reopened, say, toldBy, until, village } from '../../test/village.js';
import { createStructure, siteMissing } from '../build/basic.js';
import { activeSiteFor } from '../build/sites.js';
import { nodesGrew } from '../core/nodesIndex.js';
import { canReachTarget } from '../humans/actions.js';
import { addItem, countItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';
import type { Sim } from '../index.js';
import { summitOf } from '../metrics/summit.js';
import { stateHash } from '../testing.js';
import { talkFacts } from './facts.js';
import { lacksOf, nextStep, type Step } from './means.js';

const first = (sim: Sim): Human => sim.state.humans[0]!;
const fed = (h: Human): void => void Object.assign(h.needs, { satiety: 90, hydration: 90, energy: 90, warmth: 90 });
/** Plays until the errand is over, and writes down one step after the other. */
function through(sim: Sim, h: Human, days: number): { steps: ActionKind[]; told: string[]; events: SimEvent[] } {
  const steps: ActionKind[] = [];
  const events: SimEvent[] = [];
  for (let i = 0; i < days * TICKS_PER_DAY && h.errand; i++) {
    if (h.errand.step && steps.at(-1) !== h.errand.step) steps.push(h.errand.step);
    events.push(...play(sim, 1).events);
  }
  return { steps, told: toldBy(events, h).filter((t) => /Is that enough|came to nothing|could not do it/.test(t)), events };
}
const step = (sim: Sim, h: Human, act: ActionKind): Step | string => nextStep(sim.state, h, act, null);
const herdAt = (sim: Sim, x: number, y: number): void => { for (const herd of sim.state.herds) Object.assign(herd, { x, y, size: herd.kind === 'deer' ? 8 : herd.size }); };

describe('C-ERRAND §5: what has to come first', () => {
  it('a fire needs wood: they fetch it, light it and say so once', () => {
    const sim = village({ adults: 2 });
    const h = first(sim);
    fed(h);
    h.inventory = [];
    agree(sim, h, { act: 'MAKE_FIRE', done: 'It burns.' });
    expect(h.errand).toMatchObject({ act: 'MAKE_FIRE', step: 'GATHER_WOOD' });
    expect(talkFacts(sim.state, h, '').errand).toMatchObject({ act: 'MAKE_FIRE', step: 'GATHER_WOOD' });
    const steps: Array<ActionKind | null> = [];
    const { events } = play(sim, TICKS_PER_DAY, () => { if (h.errand && steps.at(-1) !== h.errand.step) steps.push(h.errand.step); });
    expect(steps).toEqual(['GATHER_WOOD', 'MAKE_FIRE']);
    expect(toldBy(events, h).filter((t) => t === 'It burns.')).toHaveLength(1);
    expect(h.errand).toBeUndefined();
  });

  it('whoever hunts walks to the herd, and where there is none they say it', () => {
    const sim = village({ adults: 2 });
    const h = first(sim);
    herdAt(sim, h.x + 3, h.y);
    expect(step(sim, h, 'HUNT')).toEqual({ act: 'HUNT', target: null });
    // the same herd, a good walk away
    const map = sim.state.map!;
    const there = [...Array(map.size * map.size).keys()].map((i) => ({ x: i % map.size, y: Math.floor(i / map.size) })).filter((p) => Math.max(Math.abs(p.x - h.x), Math.abs(p.y - h.y)) === 14)
      .map((p) => { herdAt(sim, p.x, p.y); return { p, s: step(sim, h, 'HUNT') }; }).find((r) => typeof r.s !== 'string')!;
    const { act, target } = there.s as Step;
    expect([act, target?.kind]).toEqual(['MOVE', 'tile']);
    if (target?.kind === 'tile') expect(Math.max(Math.abs(target.x - there.p.x), Math.abs(target.y - there.p.y))).toBeLessThanOrEqual(2);
    sim.state.herds = [];
    expect(step(sim, h, 'HUNT')).toBe('game');
    h.knowledge = h.knowledge.filter((d) => d !== 'STONE_TOOLS');
    h.inventory = [];
    expect(step(sim, h, 'HUNT')).toBe('tool');
  });

  it('what is cooked was caught before, and needs a fire', () => {
    const sim = village({ adults: 2, knows: ['FISHING'] });
    const h = first(sim);
    h.inventory = [];
    sim.state.herds = [];
    const way = step(sim, h, 'COOK');
    expect(typeof way === 'string' ? way : way.act).toBe('FISH');
    addItem(sim.state, h, 'fish', 1);
    expect(step(sim, h, 'COOK')).toMatchObject({ act: 'GATHER_WOOD' });
    addItem(sim.state, h, 'wood', 1);
    expect(step(sim, h, 'COOK')).toMatchObject({ act: 'MAKE_FIRE' });
    const fire = createStructure(sim.state, 'fire_pit', h.x, h.y, h.id);
    Object.assign(fire, { builtTick: 0, progress: 100, litUntilTick: 40 });
    expect(step(sim, h, 'COOK')).toEqual({ act: 'COOK', target: { kind: 'structure', id: fire.id } });
  });

  it('a building is brought to its end: what is missing is carried there until it stands', () => {
    const sim = village({ adults: 8, knows: ['HUT', 'RAFT', 'CARVING'] });
    const h = first(sim);
    fed(h);
    agree(sim, h, { act: 'BUILD', done: 'It stands.' });
    const site = activeSiteFor(sim.state, h)!;
    const missing = siteMissing(site);
    expect(missing.length).toBeGreaterThan(0);
    const { steps, events } = through(sim, h, 6);
    expect(toldBy(events, h).filter((t) => t === 'It stands.')).toHaveLength(1);
    expect(steps.filter((s) => s !== 'BUILD').length).toBeGreaterThan(0);
    expect(steps.at(-1)).toBe('BUILD');
    expect(site.builtTick).not.toBeNull();
    expect(h.diary!.life.find((m) => m.kind === 'errand')).toMatchObject({ thing: 'BUILD', qty: 1 });
  });

  it('knows what cannot be done, and only looks', () => {
    const sim = village({ adults: 4 });
    const h = first(sim);
    h.inventory = [];
    const before = JSON.stringify(sim.state);
    const lacks = lacksOf(sim.state, h);
    expect(JSON.stringify(sim.state)).toBe(before);
    const of = (act: ActionKind): string | undefined => lacks.find((l) => l.act === act)?.lack;
    expect([of('FISH'), of('WRITE'), of('READ'), of('CARVE'), of('PLANT')]).toEqual(['how', 'how', 'how', 'how', 'how']);
    expect([of('HARVEST'), of('HERD'), of('REPAIR'), of('WORSHIP'), of('OFFER')]).toEqual(['sown', 'pen', 'whole', 'holy', 'holy']);
    expect([of('FORAGE'), of('GATHER_WOOD'), of('MAKE_FIRE'), of('CRAFT'), of('EAT')]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    for (const { lack } of lacks) expect(LACKS[lack]).toMatch(/^(?:[a-z]|I )[^.?!]*$/);
    expect(talkFacts(sim.state, h, '').lacks).toEqual(lacks);
    // and what they learn, they can do
    h.knowledge.push('CARVING');
    expect(lacksOf(sim.state, h).some((l) => l.act === 'CARVE')).toBe(false);
  });

  it('tells the voice what was missing, in their own words', () => {
    const sim = village({ adults: 2 });
    const h = first(sim);
    fed(h);
    agree(sim, h, { act: 'HARVEST' });
    const { told } = through(sim, h, 2);
    expect(told).toEqual(['I could not do it. Nothing has been sown here.']);
    expect(h.diary!.life.find((m) => m.kind === 'errand')).toMatchObject({ thing: 'HARVEST', qty: 0 });
  });

  it('in the evening nobody sets out for what is far away: they go at first light', () => {
    const sim = village({ adults: 2 });
    const h = first(sim);
    until(sim, 16 * 60);
    fed(h);
    // Two hours are left of the day, and the way up the highest hill takes longer than that.
    const [x, y] = summitOf(sim.state);
    const map = sim.state.map!;
    const from = [...Array(map.size * map.size).keys()].map((i) => ({ x: i % map.size, y: Math.floor(i / map.size) })).find((p) => {
      if (Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) !== 15) return false;
      Object.assign(h, { x: p.x, y: p.y, homeX: p.x, homeY: p.y });
      return canReachTarget(sim.state, h, 'CLIMB', { kind: 'tile', x, y });
    });
    expect(from).toBeDefined();
    agree(sim, h, { act: 'CLIMB', done: 'I was up there.' });
    expect(h.errand).toMatchObject({ step: null, lack: 'late', tries: 0 });
    expect(h.errand!.fromTick % TICKS_PER_DAY).toBe(0);
    expect(h.errand!.fromTick - sim.tick).toBeLessThan(TICKS_PER_DAY);
    expect(clock(sim)).toBe(16 * 60);
    const { events } = play(sim, 2 * TICKS_PER_DAY);
    const back = events.find((e) => e.type === 'creator.reply' && e.humanId === h.id && e.text === 'I was up there.')!;
    // ... and it was day when they came to the top
    expect(((back.tick + 36) % TICKS_PER_DAY) / 6).toBeGreaterThan(6);
    expect(((back.tick + 36) % TICKS_PER_DAY) / 6).toBeLessThan(18);
  });

  it('whoever goes for grain comes home with grain, whatever else grows beside it', () => {
    const made = village({ adults: 2 });
    const grain = made.state.nodes.find((n) => n.kind === 'wild_grain')!;
    const bush = made.state.nodes.find((n) => n.kind === 'berry_bush')!;
    Object.assign(grain, { qty: 5 });
    Object.assign(bush, { x: grain.x, y: grain.y, qty: 5 });
    nodesGrew(made.state);
    const sim = reopened(made);
    const h = first(sim);
    fed(h);
    h.inventory = [];
    for (const target of [grain, bush]) {
      const item = target === grain ? 'grain' : 'berries';
      const had = countItem(h, item);
      Object.assign(h, { x: grain.x, y: grain.y, forcedAction: 'FORAGE', forcedTarget: { kind: 'node', id: target.id }, action: null, path: null });
      for (let i = 0; i < 12 && countItem(h, item) === had; i++) play(sim, 1);
      expect(countItem(h, item), item).toBeGreaterThan(had);
    }
  });

  it('a world that is saved in the middle of it runs on in the same way', () => {
    const sim = village({ adults: 6, knows: ['HUT', 'FISHING', 'WRITING'] });
    const [a, b, c] = sim.state.humans as [Human, Human, Human];
    for (const h of [a, b, c]) fed(h);
    agree(sim, a, { act: 'BUILD' });
    agree(sim, b, { act: 'COOK' });
    agree(sim, c, { act: 'WRITE' });
    play(sim, 9);
    expect(a.errand).toBeDefined();
    const again = reopened(sim);
    play(sim, 3 * TICKS_PER_DAY);
    play(again, 3 * TICKS_PER_DAY);
    expect(stateHash(again)).toBe(stateHash(sim));
  });

  it('in a conversation: "Go hunting." and "Make a fire."', () => {
    const sim = village({ adults: 2, trust: 0.9 });
    const h = first(sim);
    fed(h);
    sim.state.herds = [];
    const no = say(sim, h, 'Go hunting.');
    expect([no.left.errand, no.cells[0]]).toEqual([null, 'ask.hunt/what/game']);
    const why = say(sim, h, 'Why?');
    expect(why.cells[0]).toBe('ask.any/why/lack');
    expect(why.text.toLowerCase()).toContain(LACKS.game);
    const yes = say(sim, h, 'Make a fire, please.');
    expect(yes.left.errand).toMatchObject({ act: 'MAKE_FIRE' });
    expect(yes.left.errand!.lacking).toMatch(/\{why\}/);
  });
});
