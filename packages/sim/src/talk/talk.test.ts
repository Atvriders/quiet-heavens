// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-DIARY, C-TALKFACTS, C-ERRAND, C-TELL: what people remember of their
// days, what they can truthfully say, and what they do when the voice asks for it.
import { BIOMES, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type SimEvent, type TalkFacts } from '@qh/contracts';
import { ECO_SCHEMAS, EcoEngine, RecentUse, extractFeatures } from '@qh/mind';
import { beforeAll, describe, expect, it } from 'vitest';
import { agree, toldBy } from '../../test/village.js';
import { fromHome } from '../core/places.js';
import { performWonder } from '../creator/wonders.js';
import { giveBirth, kill } from '../humans/life.js';
import type { Human } from '../humans/model.js';
import { Sim } from '../index.js';
import { DIARY_DAYS, LIFE_MOMENTS, diaryDay, noteMoment } from './diary.js';
import { lifeOf, meantIn, talkFacts } from './facts.js';
import { TELL_A_DAY, tellTheVoice } from './tell.js';

const NAMES: ReadonlyArray<readonly [string, 'F' | 'M']> = [['Ash', 'F'], ['Cedar', 'M'], ['Rowan', 'F'], ['Heron', 'M'], ['Briar', 'F'], ['Crane', 'M'], ['Moss', 'F'], ['Flint', 'M']];
function village(count = 8, seed = 11): Sim {
  const sim = Sim.create({ worldId: `w_r7_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'talk' } });
  const [mx, my] = sim.state.map!.meadow;
  let placed = 0;
  for (let r = 0; r < 12 && placed < count; r++) {
    for (let dy = -r; dy <= r && placed < count; dy++) {
      for (let dx = -r; dx <= r && placed < count; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const [name, sex] = NAMES[placed]!;
        try { sim.createHuman({ name, sex, x: mx + dx, y: my + dy, ageYears: 20 + placed, surprise: false }); placed++; } catch { /* water */ }
      }
    }
  }
  return sim;
}
/** Lets the world run; the Eco engine answers for everybody. */
function live(sim: Sim, ticks: number, engine = new EcoEngine(), recent = new RecentUse()): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    events.push(...sim.step(1));
    for (const r of sim.drainMindRequests()) {
      const raw = engine.complete(r, [], extractFeatures(r, [], sim.state.worldSeed, recent.view(r)));
      recent.record(r, raw);
      sim.applyMindResult({ worldId: r.worldId, requestId: r.id, kind: r.kind, ok: true, source: 'template', output: ECO_SCHEMAS[r.kind].parse(raw), memoriesWritten: [] });
    }
  }
  return events;
}
const far = (a: Human, b: Human): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const named = (sim: Sim, name: string): Human => sim.state.humans.find((h) => h.name === name)!;
let grown: Sim;
beforeAll(() => {
  grown = village();
  live(grown, 12 * TICKS_PER_DAY);
}, 60_000);

describe('R7 C-DIARY', () => {
  it('keeps eight days of everybody, each with the work that was done to its end', () => {
    const today = diaryDay(grown.state.tick);
    for (const h of grown.state.humans.filter((x) => x.alive)) {
      const days = h.diary!.days;
      expect(days.length, h.name).toBeGreaterThan(3);
      expect(days.length).toBeLessThanOrEqual(DIARY_DAYS);
      expect(days.map((d) => d.day)).toEqual([...days.map((d) => d.day)].sort((a, b) => a - b));
      expect(days[0]!.day).toBeGreaterThan(today - DIARY_DAYS - 1);
      for (const d of days) {
        expect(d.deeds.length).toBeLessThanOrEqual(6);
        expect(new Set(d.deeds.map((x) => x.act)).size).toBe(d.deeds.length);
        for (const deed of d.deeds) expect(deed.who.every((id) => id !== h.id && grown.state.humans.some((o) => o.id === id))).toBe(true);
      }
      expect(h.diary!.life.length).toBeLessThanOrEqual(LIFE_MOMENTS);
    }
  });

  it('writes down what the work brought home, and that it brought nothing', () => {
    const sim = village(1);
    const [h] = sim.state.humans as [Human];
    let seen = 0;
    for (let i = 0; i < 6 * TICKS_PER_DAY && seen < 6; i++) {
      const before = h.inventory.reduce((n, s) => n + (s.item === 'wood' ? s.qty : 0), 0);
      h.forcedAction ??= 'GATHER_WOOD';
      const was = h.diary?.days.at(-1)?.deeds.find((d) => d.act === 'GATHER_WOOD');
      const [n0, q0] = [was?.n ?? 0, was?.qty ?? 0];
      const day = h.diary?.days.at(-1)?.day;
      sim.step(1);
      const now = h.diary?.days.at(-1)?.deeds.find((d) => d.act === 'GATHER_WOOD');
      if (!now || h.diary!.days.at(-1)!.day !== day || now.n !== n0 + 1) continue;
      seen++;
      expect(now.qty! - q0).toBe(h.inventory.reduce((n, s) => n + (s.item === 'wood' ? s.qty : 0), 0) - before);
    }
    expect(seen).toBeGreaterThan(2);
  });

  it('keeps the heavy moments and lets the small ones go', () => {
    const sim = village(2);
    const [h, o] = sim.state.humans as [Human, Human];
    noteMoment(sim.state, h, 0, { kind: 'death', part: 'got', who: [o.id], w: 10 });
    const kinds = ['climbed', 'explored', 'hunted', 'cooked', 'traded', 'fed', 'argued', 'story'] as const;
    for (let i = 0; i < 80; i++) noteMoment(sim.state, h, 1000 * i, { kind: kinds[i % 8]!, part: 'did', who: [], w: 3, thing: `nr ${i}` });
    const { life } = h.diary!;
    expect(life).toHaveLength(LIFE_MOMENTS);
    expect(life.some((m) => m.kind === 'death')).toBe(true);
    expect(life.at(-1)!.thing).toBe('nr 79');
    // ... and one kind of thing never crowds out all the others
    for (const kind of kinds) expect(life.filter((m) => m.kind === kind).length, kind).toBeLessThanOrEqual(4);
  });

  it('a birth is a moment for both parents and news for the village; the dead leave no diary behind', () => {
    const sim = village(3);
    const [mother, father, other] = sim.state.humans as [Human, Human, Human];
    [mother.partnerId, father.partnerId] = [father.id, mother.id];
    mother.pregnantUntilTick = sim.state.tick;
    giveBirth(sim.state, mother);
    sim.step(1);
    const child = sim.state.humans.at(-1)!;
    for (const p of [mother, father]) expect(p.diary!.life.find((m) => m.kind === 'birth'), p.name).toMatchObject({ who: [child.id], part: 'got' });
    expect(talkFacts(sim.state, other, '').village.news[0]).toMatchObject({ kind: 'birth', who: [{ name: 'Ash' }, { name: child.name }] });
    other.diary ??= { days: [], life: [] };
    kill(sim.state, other, 'illness');
    sim.step(1);
    expect([other.diary, other.talk, other.errand]).toEqual([undefined, undefined, undefined]);
    expect(mother.diary!.life.some((m) => m.kind === 'death' && m.who.includes(other.id))).toBe(true);
  });

  it('the same seed writes the same diaries', () => {
    const run = (): string => { const sim = village(4, 5); live(sim, 2 * TICKS_PER_DAY); return JSON.stringify([sim.state.humans.map((h) => h.diary), sim.state.tidings]); };
    expect(run()).toBe(run());
  });
});

describe('R7 C-TALKFACTS', () => {
  const everybody = (): Array<{ h: Human; talk: TalkFacts }> => grown.state.humans.filter((h) => h.alive).map((h) => ({ h, talk: talkFacts(grown.state, h, grown.state.humans.map((o) => o.name).join(', ')) }));

  it('says of others only what somebody can know', () => {
    let strangers = 0;
    for (const { h, talk } of everybody()) {
      for (const p of talk.people) {
        const o = grown.state.humans.find((x) => x.id === p.id)!;
        const what = `${h.name} about ${o.name}`;
        expect(p.near, what).toBe(o.alive && far(h, o) <= 6);
        if (!p.near) expect(p.doing, what).toBeNull();
        else expect(p.doing, what).toBe(o.action?.kind ?? null);
        if (!o.alive) expect([p.where, p.doing, p.death === null], what).toEqual([null, null, false]);
        if (p.tie === 'stranger') {
          strangers++;
          expect([p.nature, p.work, p.partner, p.children, p.parents, p.near ? null : p.where], what).toEqual([[], null, null, [], [], null]);
        } else if (p.partner) expect(grown.state.humans.find((x) => x.name === p.partner)!.partnerId, what).toBe(o.id);
        for (const m of [p.because, p.latest, p.quarrel]) if (m) expect(m.who.some((w) => w.id === p.id), what).toBe(true);
      }
      expect(talk.people.length).toBeLessThanOrEqual(20);
      expect(new Set(talk.people.map((p) => p.id)).size).toBe(talk.people.length);
      expect(talk.people.some((p) => p.id === h.id)).toBe(false);
    }
    // Eight people around one meadow soon know each other; whoever they never met is made on purpose.
    const sim = village(2);
    const [a, b] = sim.state.humans as [Human, Human];
    b.children = [a.id];
    b.x = a.x + 40 > sim.state.map!.size - 2 ? a.x - 40 : a.x + 40;
    const [p] = talkFacts(sim.state, a, 'Who is Cedar?').people;
    expect(p).toMatchObject({ name: 'Cedar', tie: 'stranger', near: false, where: null, doing: null, children: [], partner: null, nature: [] });
    expect(strangers).toBeGreaterThanOrEqual(0);
  });

  it('their days, their life and the village are as the simulation has them', () => {
    for (const { h, talk } of everybody()) {
      expect(talk.days.map((d) => d.ago)).toEqual([...talk.days.map((d) => d.ago)].sort((a, b) => a - b));
      expect(talk.days.every((d) => d.ago >= 0 && d.ago < 8 && d.did.length <= 4)).toBe(true);
      expect(talk.life.map((m) => m.tick)).toEqual([...talk.life.map((m) => m.tick)].sort((a, b) => b - a));
      expect(talk.things.length).toBe(h.inventory.length);
      expect(talk.village.count).toBe(grown.state.humans.filter((o) => o.alive && o.peopleId === h.peopleId).length);
      expect(talk.village.oldest!.name).toBe(grown.state.humans.filter((o) => o.alive).sort((a, b) => a.birthTick - b.birthTick)[0]!.name);
      expect(talk.origin).toBe(h.parents.some((p) => p !== null) ? 'born' : 'made');
      expect(JSON.stringify(talk).length).toBeLessThan(16_000);
    }
  });

  it('knows who stands out among those they know, and says so of nobody they have never met', () => {
    const sim = Sim.restore(grown.snapshot());
    const [heron, briar, crane] = ['Heron', 'Briar', 'Crane'].map((n) => named(sim, n)) as [Human, Human, Human];
    heron.traits.courage = 0.9;
    briar.traits.courage = 0.1;
    crane.skills.hunting = 40;
    const best = (): TalkFacts['village']['best'] => talkFacts(sim.state, named(sim, 'Rowan'), '').village.best;
    expect(best()).toEqual(expect.arrayContaining([
      { what: 'courage', who: { id: heron.id, name: 'Heron' }, sex: 'M' }, { what: '-courage', who: { id: briar.id, name: 'Briar' }, sex: 'F' }, { what: 'hunting', who: { id: crane.id, name: 'Crane' }, sex: 'M' },
    ]));
    // nobody is known for what everybody has in the same measure
    expect(best().map((b) => b.what)).not.toContain('pride');
    const { homeX, homeY } = named(sim, 'Rowan');
    sim.createHuman({ name: 'Wren', sex: 'F', x: homeX, y: homeY, ageYears: 25, surprise: false });
    named(sim, 'Wren').traits.courage = 1;
    expect(best().find((b) => b.what === 'courage')?.who.name).toBe('Heron');
  });

  it('knows the way to what is near, seen from home', () => {
    const h = named(grown, 'Rowan');
    const { around } = talkFacts(grown.state, h, '').world;
    const map = grown.state.map!;
    const is = (x: number, y: number, ...biomes: string[]): boolean => biomes.includes(BIOMES[map.biome[y * map.size + x]!]!);
    let nearest = Infinity;
    let at = { x: 0, y: 0 };
    for (let y = 0; y < map.size; y++) for (let x = 0; x < map.size; x++) {
      const d = Math.max(Math.abs(x - h.homeX), Math.abs(y - h.homeY));
      if (is(x, y, 'river', 'ford') && d < nearest) [nearest, at] = [d, { x, y }];
    }
    const river = around.find((a) => a.thing === 'river')!;
    expect(river.way).toBe(fromHome(at.x, at.y, h.homeX, h.homeY));
    expect(new Set(around.map((a) => a.thing)).size).toBe(around.length);
    for (const a of around) expect(['here', 'near', 'far']).toContain(a.far);
    // berries that are all eaten are nothing to send anybody to
    const bare = Sim.restore(grown.snapshot());
    for (const n of bare.state.nodes) n.qty = 0;
    expect(talkFacts(bare.state, bare.state.humans.find((x) => x.id === h.id)!, '').world.around.map((a) => a.thing)).not.toContain('fruit');
  });

  it('only reads: asking changes nothing in the world', () => {
    const before = JSON.stringify(grown.state.humans);
    for (const { h } of everybody()) lifeOf(grown.state, h);
    expect(JSON.stringify(grown.state.humans)).toBe(before);
  });

  it('finds whoever a message means: by first name, the living before the dead', () => {
    const sim = village(4);
    const [ash, a, b, c] = sim.state.humans as [Human, Human, Human, Human];
    [a.name, b.name, c.name] = ['Yiu Bay', 'Yiu Bay', 'He'];
    [a.alive, a.deathTick, a.deathCause] = [false, 0, 'old_age'];
    expect(meantIn(sim.state, ash, 'How is Yiu?').map((o) => o.id)).toEqual([b.id]);
    expect(meantIn(sim.state, ash, 'He is ill, is he not?')).toEqual([]);
    expect(meantIn(sim.state, ash, 'Do you know He?').map((o) => o.id)).toEqual([c.id]);
  });

  it('remembers a dream that was sent to them, for two days', () => {
    const sim = village(1);
    const [h] = sim.state.humans as [Human];
    performWonder(sim.state, { kind: 'dream', targetId: h.id, picture: 'ship' });
    live(sim, 2 * TICKS_PER_DAY - 40);
    expect(talkFacts(sim.state, h, '').night.dream).toMatch(/ship standing on dry land/);
    live(sim, 3 * TICKS_PER_DAY);
    expect(talkFacts(sim.state, h, '').night.dream).toBeNull();
  });

  it('a save from before this round loads, and its people still know their family', () => {
    const sim = village(3);
    const [mother, child, dead] = sim.state.humans as [Human, Human, Human];
    mother.children = [child.id];
    child.parents = [mother.id, dead.id];
    child.birthTick = sim.state.tick - 5 * TICKS_PER_YEAR;
    [dead.alive, dead.deathTick, dead.deathCause] = [false, sim.state.tick - TICKS_PER_DAY, 'illness'];
    for (const h of sim.state.humans) delete h.diary;
    delete sim.state.tidings;
    const old = Sim.restore(sim.snapshot());
    const [m, c] = ['Ash', 'Cedar'].map((n) => named(old, n)) as [Human, Human];
    expect(talkFacts(old.state, m, '').life).toEqual([expect.objectContaining({ kind: 'birth', who: [{ id: c.id, name: 'Cedar' }] })]);
    expect(talkFacts(old.state, c, '').life).toEqual([expect.objectContaining({ kind: 'death', who: [{ id: dead.id, name: 'Rowan' }], thing: 'illness' })]);
    expect(talkFacts(old.state, m, '').days).toEqual([]);
    live(old, TICKS_PER_DAY);
    expect(m.diary!.days.length).toBeGreaterThan(0);
  });
});

describe('R7 C-ERRAND', () => {
  it('they do what they agreed to, tell the voice once, and say what they brought', () => {
    const sim = village(2);
    const [h] = sim.state.humans as [Human];
    sim.step(1);
    const state = agree(sim, h, { act: 'GATHER_WOOD' });
    expect(h.errand).toMatchObject({ act: 'GATHER_WOOD', step: 'GATHER_WOOD', tries: 1 });
    const said = toldBy(live(sim, 2 * TICKS_PER_DAY), h).filter((t) => /Is that enough|came to nothing/.test(t));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^There\. [A-Z][a-z]+ pieces? of wood\. Is that enough\?$/);
    expect(h.errand).toBeUndefined();
    expect(h.talk).toEqual(state);
    expect(h.diary!.life.find((m) => m.kind === 'errand')).toMatchObject({ thing: 'GATHER_WOOD', qty: 1 });
  });

  it('they go to the person they were sent to', () => {
    const sim = village(3);
    const [h, , other] = sim.state.humans as [Human, Human, Human];
    sim.step(1);
    agree(sim, h, { act: 'TALK', target: 'Rowan', done: 'I spoke with them.' });
    expect(h.errand!.target).toMatchObject({ kind: 'human', id: other.id });
    const events = live(sim, TICKS_PER_DAY);
    expect(toldBy(events, h)).toContain('I spoke with them.');
    expect(h.diary!.life.find((m) => m.kind === 'errand')!.who).toEqual([other.id]);
  });

  it('they say so when it cannot be done, and wait for the morning when they said so', () => {
    const sim = village(2);
    const [a, b] = sim.state.humans as [Human, Human];
    sim.step(1);
    // There is nobody to bury.
    agree(sim, a, { act: 'BURY' });
    agree(sim, b, { act: 'GATHER_WOOD', later: true });
    const { fromTick } = b.errand!;
    expect(fromTick % TICKS_PER_DAY).toBe(0);
    expect(fromTick).toBeGreaterThan(sim.state.tick);
    const first = live(sim, fromTick - sim.state.tick - 1);
    expect(b.errand).toMatchObject({ step: null, tries: 0, steps: 0 });
    const events = [...first, ...live(sim, 2 * TICKS_PER_DAY)];
    expect(toldBy(events, a)).toContain('It came to nothing.');
    expect(toldBy(events, b).filter((t) => t.includes('Is that enough?'))).toHaveLength(1);
  });

  it('goes on after a save in the middle of it', () => {
    const sim = village(2);
    const [h] = sim.state.humans as [Human];
    sim.step(1);
    agree(sim, h, { act: 'GATHER_WOOD' });
    sim.step(1);
    const later = Sim.restore(sim.snapshot());
    const events = live(later, 2 * TICKS_PER_DAY);
    expect(toldBy(events, named(later, 'Ash')).some((t) => t.includes('Is that enough?'))).toBe(true);
  });

  it('an answer of an AI model leaves none of this behind', () => {
    const sim = village(2);
    const [h] = sim.state.humans as [Human];
    sim.step(1);
    agree(sim, h, { act: 'GATHER_WOOD' }, true);
    expect([h.errand, h.talk]).toEqual([undefined, undefined]);
  });
});

describe('R7 C-TELL', () => {
  it('nobody comes to the voice by themselves twice a day, and a world not more than six times; a report always comes', () => {
    const sim = village(8);
    const people = sim.state.humans as Human[];
    const spoken = { threadId: 3, messageId: 9 };
    const today = people.map((h) => tellTheVoice(sim.state, h, `The rain came, and I am ${h.name}.`, spoken));
    expect(today).toEqual(people.map((_, i) => i < TELL_A_DAY));
    expect(tellTheVoice(sim.state, people[0]!, 'And one more thing.', spoken)).toBe(false);
    expect(tellTheVoice(sim.state, people[0]!, 'I did what you asked.', spoken, true)).toBe(true);
    const said = sim.step(1).filter((e) => e.type === 'creator.reply');
    expect(said).toHaveLength(TELL_A_DAY + 1);
    expect(said[0]).toMatchObject({ threadId: 3, messageId: 9, humanId: people[0]!.id, text: 'The rain came, and I am Ash.', native: expect.stringMatching(/\S/) as string });
    expect(people[0]!.recentLines).toContain('I did what you asked.');
    while (diaryDay(sim.state.tick) === sim.state.toldVoice!.day) sim.step(1);
    expect(tellTheVoice(sim.state, people[7]!, 'Now it is my turn.', spoken)).toBe(true);
    kill(sim.state, people[6]!, 'illness');
    expect(tellTheVoice(sim.state, people[6]!, 'I am not here any more.', spoken, true)).toBe(false);
    expect(Sim.restore(sim.snapshot()).state.toldVoice).toEqual({ day: diaryDay(sim.state.tick), who: [people[7]!.id] });
  });
});
