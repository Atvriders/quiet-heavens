// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). C-ECO-R6: the right line at the right moment, tried with a small corpus of its own.
import { WATER_HISTORY, WATER_MOMENTS, WONDERS, WONDER_IDS, type MindRequest, type PersonContext, type WaterTime } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { ecoChronicle, readHappening } from './chronicle.js';
import { NEW_REACT_MOMENTS, REACT_MOMENTS, loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures, readEvent } from './features.js';
import { buildWhisperPart } from './murmur.js';
import type { EcoFragment } from './types.js';
import { validateCorpus } from './validateCorpus.js';

let n = 0;
const line = (kind: EcoFragment['kind'], part: EcoFragment['part'], when: EcoFragment['when'], text: string): EcoFragment => ({ id: `t${++n}`, kind, part, when, text, tags: {}, joins: [], weight: 1 });
const person = (id: number, water?: WaterTime): PersonContext => ({
  id, name: id === 1 ? 'Ash' : 'Birch', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the First People', traitsText: 'kind', needsText: '', mood: 0, knowledge: [], roles: [], inventoryText: '',
  planText: null, creatorText: '', deitiesText: 'none', relationshipsText: '', sharedWords: [], lifeSummary: '', ...(water && { water }),
});
const request = (kind: MindRequest['kind'], payload: Record<string, unknown>, water?: WaterTime, id = 'r1'): MindRequest => ({
  id, worldId: 'w', kind, tier: 'fast', priority: 1, createdTick: 0, expiresTick: null, subjects: [1], persons: kind === 'CONVERSE_SCENE' ? [person(1, water), person(2, water)] : [person(1, water)],
  situation: { tick: 0, calendarText: 'Year 1, spring, day 1, morning', weatherText: 'clear; mild.', placeText: 'the meadow', nearbyText: '', recentEventsText: [] }, payload, memoryQuery: '',
});
/** the corpus without the lines of this round, so that the test stays the same while they are being written */
const real = (() => { const c = loadCorpus(); return { ...c, fragments: c.fragments.filter((f) => f.added !== 'r6') }; })();
const withLines = (...more: EcoFragment[]): EcoEngine => new EcoEngine({ grammar: real.grammar, fragments: [...real.fragments, ...more] });
const ask = (engine: EcoEngine, req: MindRequest): Record<string, unknown> => engine.complete(req, [], extractFeatures(req, [], 7)) as Record<string, unknown>;
const many = <T>(count: number, make: (id: string) => T): T[] => Array.from({ length: count }, (_, i) => make(`r${i}`));

describe('C-ECO-R6', () => {
  it('knows every wonder and every moment of the water by its sentence', () => {
    const moments = new Set<string>([...REACT_MOMENTS, ...NEW_REACT_MOMENTS]);
    for (const id of WONDER_IDS) {
      const { event, moment, seen } = WONDERS[id];
      const read = readEvent(event.replace('{name}', 'Birch'));
      expect([id, read.cls, read.side]).toEqual([id, moment, seen === 'one' ? 'to_me' : '']);
      expect(moments.has(seen === 'one' ? `${moment} to_me` : moment), moment).toBe(true);
    }
    for (const { event, moment, side } of Object.values(WATER_MOMENTS)) {
      const read = readEvent(event.replace('{name}', 'Birch'));
      expect([event, read.cls, read.side]).toEqual([event, moment, side ?? '']);
      if (event.includes('{name}')) expect(read.slots.other).toBe('Birch');
      expect(moments.has(side ? `${moment} ${side}` : moment), moment).toBe(true);
    }
  });

  it('chooses as often as the simulation says, and gives the reason for that choice', () => {
    const engine = withLines(line('DECIDE', 'reason', { decision: 'great_water', choice: 'stay' }, 'I have heard such talk before.'), line('DECIDE', 'reason', { decision: 'great_water', choice: 'build_ship' }, 'Wood floats, and I can carry wood.'));
    const options = ['build_ship', 'stay'].map((id) => ({ id, label: id }));
    const out = many(400, (id) => ask(engine, request('DECIDE', { decision: 'great_water', options, chances: { build_ship: 0.8, stay: 0.2 } }, 'before', id)));
    const ships = out.filter((o) => o.choice === 'build_ship');
    expect(ships.length / out.length).toBeGreaterThan(0.72);
    expect(ships.length / out.length).toBeLessThan(0.88);
    expect(new Set(ships.map((o) => o.reason))).toEqual(new Set(['Wood floats, and I can carry wood.']));
    expect(new Set(out.filter((o) => o.choice === 'stay').map((o) => o.reason))).toEqual(new Set(['I have heard such talk before.']));
  });

  it('thinks and talks of the water while there is one, and not without', () => {
    const lines = (['before', 'during', 'after'] as const).flatMap((water) => [
      ...many(12, (i) => line('PLAN', 'thought', { water }, `The water ${water} ${i}.`)),
      ...(['warm', 'neutral', 'cold'] as const).flatMap((stanceBand) => many(8, (i) => line('CONVERSE_SCENE', 'beat', { topic: 'great_water', water, stanceBand }, `Talk of the water ${water} ${stanceBand} ${i}.`))),
    ]);
    const engine = withLines(...lines);
    for (const water of ['before', 'during', 'after', undefined] as const) {
      const thoughts = many(200, (id) => String(ask(engine, request('PLAN', {}, water, id)).thought)).filter((t) => t.startsWith('The water '));
      const talks = many(60, (id) => JSON.stringify(ask(engine, request('CONVERSE_SCENE', {}, water, id)).lines ?? '')).filter((t) => t.includes('Talk of the water'));
      if (!water) {
        expect([thoughts.length, talks.length]).toEqual([0, 0]);
        continue;
      }
      expect(thoughts.length).toBeGreaterThan(60);
      expect(thoughts.length).toBeLessThan(140);
      expect(thoughts.every((t) => t.startsWith(`The water ${water} `))).toBe(true);
      expect(talks.length).toBeGreaterThan(20);
      expect(talks.every((t) => t.includes(`Talk of the water ${water}`))).toBe(true);
    }
  });

  it('answers a warning, a promise and "open the door" with a line about it', () => {
    const engine = withLines(line('REPLY', 'core', { about: 'great_water' }, 'Then I must tell the others.'), line('REPLY', 'core', { about: 'no_flood' }, 'I will hold you to that.'), line('REPLY', 'core', { about: 'open_door' }, 'You did not carry the wood.'));
    const says = (creatorMessage: string): string => String(ask(engine, request('REPLY', { creatorMessage, contact: 'repeat' })).reply);
    expect(says('A great water is coming.')).toContain('Then I must tell the others.');
    expect(says('There will never be another flood.')).toContain('I will hold you to that.');
    expect(says('Let them in, there is room on your ship.')).toContain('You did not carry the wood.');
    expect(says('The river is cold today.')).not.toMatch(/tell the others\.|hold you to that|carry the wood/);
  });

  it('the Murmur speaks of the water only to those who know of it', () => {
    const fragments = [line('MURMUR_PLAN', 'whisper', { tactic: 'fear', water: 'before' }, '{name}, a ship on dry land.'), line('MURMUR_PLAN', 'whisper', { tactic: 'fear', situation: 'calm' }, '{name}, it is dark out there.')];
    const whisper = (water?: string) => buildWhisperPart(fragments, 'fear', { name: 'Ash', faith: 10, knowsCreator: true, situation: 'calm', ...(water && { water }) }, { pick: <T>(l: readonly T[]) => l[0]! } as never)?.text;
    expect(whisper('before')).toBe('Ash, a ship on dry land.');
    expect(whisper()).toBe('Ash, it is dark out there.');
  });

  it('the chronicle tells of every wonder, and of the water', () => {
    const event = (text: string) => ({ type: 'x', text, year: 3, tick: 40_000, eventId: 1 });
    for (const id of WONDER_IDS) expect(readHappening(event(`A wonder of ${WONDERS[id].noun} was seen.`))?.exact.wonder, id).toBe(id);
    expect(readHappening(event('A wonder of bless_harvest was seen.'))?.exact.wonder).toBe('bless_harvest');
    expect(readHappening(event('Ash was given a shield.'))).toMatchObject({ what: 'given', words: { name: 'Ash' }, exact: { wonder: 'shield' } });
    const what = (text: string) => { const m = readHappening(event(text)); return [m?.what, m?.words.name, m?.words.count]; };
    expect(what(WATER_HISTORY.came)).toEqual(['flood', undefined, undefined]);
    expect(what(WATER_HISTORY.gone.replace('{count}', '12'))).toEqual(['flood_over', undefined, 'twelve']);
    expect(what(WATER_HISTORY.spared)).toEqual(['flood_spared', undefined, undefined]);
    expect(what(WATER_HISTORY.house)).toEqual(['house_built', undefined, undefined]);
    expect(what(WATER_HISTORY.landed)).toEqual(['ship_landed', undefined, undefined]);
    expect(what(WATER_HISTORY.door.replace('{name}', 'Ash').replace('{count}', '3'))).toEqual(['door_shut', 'Ash', 'three']);
    const told = ecoChronicle({ fromYear: 3, toYear: 3, events: [event(WATER_HISTORY.gone.replace('{count}', '12'))] } as never, { next: () => 0, pick: <T>(l: readonly T[]) => l[0]! } as never,
      [line('CHRONICLE', 'sentence', { event: 'flood_over' }, 'The water went back and kept {count} of them.')]);
    expect(told.text).toBe('The water went back and kept twelve of them.');
  });

  it('a part without any line is open, a part with too few is a fault', () => {
    // Removing the entire round would put the fixture below the 17,000-line floor.
    // Leave only this decision open so the full validator can check both boundaries.
    const corpus = loadCorpus();
    const rest = corpus.fragments.filter((f) =>
      !(f.kind === 'DECIDE' && f.part === 'reason' && f.when.decision === 'door_rule' && f.when.choice === 'everyone'),
    );
    const check = (...more: EcoFragment[]) => validateCorpus([...rest, ...more], corpus.grammar, { phase: 'full' });
    const open = check();
    expect(open.problems).toEqual([]);
    expect(open.counts.pending).toBe(1);
    const some = check(line('DECIDE', 'reason', { decision: 'door_rule', choice: 'everyone' }, 'Nobody should stand out there.'));
    expect(some.problems).toEqual(['coverage r6 reason door_rule everyone: 1 < 4']);
  });
});
