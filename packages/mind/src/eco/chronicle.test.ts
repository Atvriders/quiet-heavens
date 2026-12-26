import { Rng, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import { CHRONICLE_QUIET, type ChronicleEventInput, type ChronicleTemplatePayload } from '../templates/chronicle.js';
import type { BiographyTemplatePayload } from '../templates/biography.js';
import { TOTAL_FRAGMENTS_MIN, loadCorpus } from './corpus.js';
import { CHRONICLE_WHATS, ecoBiography, ecoChronicle, readHappening } from './chronicle.js';
import { EcoEngine } from './engine.js';
import { capitalizeSentences, fillSlots } from './grammar.js';
import { validateCorpus } from './validateCorpus.js';

const corpus = loadCorpus();
const byId = new Map(corpus.fragments.map((f) => [f.id, f]));

const AGE: ChronicleEventInput[] = [
  { type: 'drought', year: 3, text: 'a drought held the land for 9 days' },
  { type: 'idol', year: 4, text: 'the First People carved its first idol' },
  { type: 'split', year: 7, text: 'Rofolk parted from the First People and 12 people went with it' },
  { type: 'technology', year: 8, text: 'Rofolk learned farming' },
  { type: 'technology', year: 8, text: 'Rofolk learned huts' },
  { type: 'epidemic', year: 9, text: 'a sickness passed through Rofolk' },
  { type: 'messenger_death', year: 10, text: 'Ash, the messenger, died' },
];
/** What the simulation writes down in a season; the ones with an eventId come from the history. */
const SEASON: ChronicleEventInput[] = [
  { type: 'event', year: 2, tick: 20_000, text: 'Fern learned the spear' },
  { type: 'event', year: 2, tick: 20_010, eventId: 1, kind: 'discovery.first', text: 'Fern was the first of their people to learn the spear.' },
  { type: 'event', year: 2, tick: 20_020, eventId: 2, kind: 'birth', text: 'Moss was born to Wren.' },
  { type: 'event', year: 2, tick: 20_020, text: 'Wren had a child' },
  { type: 'event', year: 2, tick: 20_300, eventId: 3, kind: 'death', text: 'Old Pine died of old age.' },
  { type: 'event', year: 2, tick: 20_400, text: 'A fire pit was built' },
  { type: 'event', year: 2, tick: 20_410, text: 'A hut was built' },
  { type: 'event', year: 2, tick: 20_420, text: 'A hut was built' },
  { type: 'event', year: 2, tick: 20_430, text: 'A grave was built' },
];
const season = (events: ChronicleEventInput[]): ChronicleTemplatePayload => ({ fromYear: 2, toYear: 2, tickFrom: 17_280, tickTo: 17_280 + 4_319, events });
const age = (events: ChronicleEventInput[]): ChronicleTemplatePayload => ({ fromYear: 3, toYear: 10, events });
const tell = (payload: ChronicleTemplatePayload, seed = 1) => ecoChronicle(payload, Rng.fromSeed(seed, 'chron'), corpus.fragments);

describe('r5 Eco chronicle: whole written sentences about what happened', () => {
  it('says each thing in one written line, and every word in a {slot} comes from the events', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const payload of [age(AGE), season(SEASON)]) {
        const out = tell(payload, seed);
        expect(SCHEMAS.CHRONICLE.safeParse(out).success).toBe(true);
        expect(out.textParts.map((part) => part.text).join(' ')).toBe(out.text);
        expect(new Set(out.textParts.map((part) => part.fragmentId)).size).toBe(out.textParts.length);
        const words = payload.events!.map((ev) => ev.text).join(' ');
        for (const part of out.textParts) {
          const line = byId.get(part.fragmentId)!;
          expect(line.kind).toBe('CHRONICLE');
          expect(capitalizeSentences(fillSlots(line.text, part.slots)!)).toBe(part.text);
          for (const slot of ['name', 'other', 'year'] as const) {
            const value = part.slots[slot];
            if (value) expect(`${words} ${payload.events!.map((ev) => ev.year).join(' ')}`, `${slot} of ${line.id}`).toContain(value.replace(/^the (?=Rofolk)/, ''));
          }
        }
        expect(out.text).not.toMatch(/\{|undefined|\s\s/);
      }
    }
    expect(tell(age(AGE), 7)).toEqual(tell(age(AGE), 7));
  });

  it('calls a people "the Rofolk", and tells what it learned in one year in one sentence', () => {
    const { text } = tell(age(AGE));
    expect(text.toLowerCase()).toContain('the rofolk');
    expect(text.toLowerCase()).toContain('sow and harvest and build huts');
    expect(text).not.toMatch(/(?<!the )Rofolk/i);
  });

  it('does not tell a thing twice when the public log and the history both have it', () => {
    const { text, textParts } = tell(season(SEASON));
    expect(text.match(/Moss/g)).toHaveLength(1);
    expect(Object.values(textParts.at(-1)!.slots).join(' ')).not.toContain('grave');
    expect(textParts.map((part) => byId.get(part.fragmentId)!.when.event)).toEqual(['first', 'birth', 'death', 'built']);
    expect(text.toLowerCase()).toContain('a fire pit and two huts');
  });

  it('tells things of one kind together: births of a season, droughts of an age', () => {
    const births = ['Moss', 'Lark', 'Bay', 'Ivy', 'Heron'].map((name, i) => ({ type: 'event', year: 2, tick: 18_000 + i, eventId: i, kind: 'birth', text: `${name} was born to Wren.` }));
    const born = tell(season(births)).textParts;
    expect(born).toHaveLength(1);
    expect(byId.get(born[0]!.fragmentId)!.when.many).toBe('yes');
    // A line may leave some of the words out, but the ones it uses are these.
    const five = { count: 'five', names: 'Moss, Lark, Bay and two others' };
    expect({ ...five, ...born[0]!.slots }).toEqual(five);
    const dry = [3, 5, 8, 9].map((year) => ({ type: 'drought', year, text: 'a drought held the land for 9 days' }));
    const told = tell(age(dry)).textParts;
    expect(told).toHaveLength(1);
    const four = { count: 'four', from: '3', to: '9' };
    expect({ ...four, ...told[0]!.slots }).toEqual(four);
    // Three things in one and the same year are not "between Year 5 and Year 5".
    const sameYear = tell(age([1, 2, 3].map(() => ({ type: 'cult', year: 5, text: 'a new cult arose among the First People' })))).textParts;
    for (const part of sameYear) expect(Object.keys(part.slots)).not.toEqual(expect.arrayContaining(['from']));
  });

  it('keeps what mattered most when a season was full, in the order in which it happened', () => {
    const crowd = Array.from({ length: 60 }, (_, i) => ({ type: 'event', year: 2, tick: 18_000 + i, text: i % 2 ? `Fern and Moss fought` : `Ash and Ivy became partners` }));
    const out = tell(season([...crowd, { type: 'event', year: 2, tick: 21_000, text: 'A kingdom was founded under Robin' }, { type: 'event', year: 2, tick: 17_900, text: 'Two commandments contradicted each other' }]));
    expect(out.textParts.map((part) => byId.get(part.fragmentId)!.when.event)).toEqual(['conflict', 'bond', 'fight', 'kingdom']);
    expect(out.text.length).toBeLessThanOrEqual(1200);
  });

  it('is called after its season or its years, and says so when nothing happened', () => {
    expect(tell(season(SEASON)).title).toBe('Spring of Year 2');
    expect(tell(age(AGE)).title).toBe('Years 3–10');
    expect(tell({ fromYear: 4, toYear: 4, events: [] }).title).toBe('Year 4');
    const quiet = tell(season([]));
    expect(byId.get(quiet.textParts[0]!.fragmentId)!.when.event).toBe('quiet');
    expect(ecoChronicle(season([]), Rng.fromSeed(1, 'chron'), []).text).toBe(CHRONICLE_QUIET);
  });

  it('has written lines for everything it can tell, and reads the words of the simulation', () => {
    for (const what of CHRONICLE_WHATS) expect(corpus.fragments.filter((f) => f.kind === 'CHRONICLE' && f.when.event === what).length, what).toBeGreaterThanOrEqual(2);
    const read = (text: string, type = 'event') => readHappening({ type, year: 1, text })?.what ?? null;
    expect(read('Rowan led 14 people away to found a new people.')).toBe('founded');
    expect(read('Fern learned the spear')).toBeNull();
    expect(read('the First People learned the raft', 'technology')).toBe('technology');
    expect(readHappening({ type: 'event', kind: 'promise.kept', year: 1, text: 'Ash heard a promise: "Rain will come"' })).toMatchObject({ what: 'promise_kept', words: { words: 'Rain will come' } });
  });
});

describe('P7.8 Eco biographies and the engine', () => {
  it('biographies mention role, lineage and the people’s current Creator story', () => {
    const payload: BiographyTemplatePayload = {
      peopleName: 'the River folk',
      peopleCreatorVersion: 'Keep the ford clean.',
      persons: [
        { key: '101', name: 'Ash', ageYears: 44, role: 'chief', lineage: 'Ash', faithBand: 'devout' },
        { key: '102', name: 'Wren', ageYears: 31, role: 'priest, carver', lineage: 'Cedar', faithBand: 'steadfast' },
        { key: '103', name: 'Tam', ageYears: 18, role: 'no office', lineage: 'no recorded line', faithBand: 'wavering' },
      ],
    };
    const out = ecoBiography(payload, Rng.fromSeed(7, 'bio'), corpus.fragments);
    expect(SCHEMAS.BIOGRAPHY.safeParse(out).success).toBe(true);
    expect(out.people.map((p) => p.key)).toEqual(['101', '102', '103']);
    const [ash, wren, tam] = out.people;
    expect(ash!.lifeSummary).toContain('Ash');
    expect(ash!.lifeSummary).toContain('the River folk');
    expect(ash!.lifeSummary).toContain('chief');
    expect(ash!.lifeSummary).toContain('line of Ash');
    expect(wren!.lifeSummary).toContain('priest, carver');
    expect(wren!.lifeSummary).toContain('line of Cedar');
    expect(tam!.lifeSummary).not.toContain('no office');
    expect(tam!.lifeSummary).not.toContain('no recorded line');
    for (const p of out.people) {
      expect(p.lifeSummary).toContain('Keep the ford clean.');
      expect(p.memories.some((m) => m.text.includes('Keep the ford clean.'))).toBe(true);
      expect(p.conception).toContain('Keep the ford clean.');
      expect(p.lifeSummary.length).toBeLessThanOrEqual(400);
      expect(p.memories.length).toBeLessThanOrEqual(3);
    }
    // No Maker story: no version anywhere, honest conception.
    const plain = ecoBiography(
      { peopleName: 'the Hill folk', persons: [{ key: '1', name: 'Oak', role: 'farmer', faithBand: 'unknowing' }] },
      Rng.fromSeed(2, 'bio'),
      corpus.fragments,
    );
    expect(plain.people[0]!.conception.length).toBeGreaterThan(0);
    expect(plain.people[0]!.conception).not.toContain('Keep the ford clean.');
    expect(plain.people[0]!.memories.some((m) => m.text.includes('Maker') && !m.text.includes('Keep the ford clean.'))).toBe(true);
    expect(plain.people[0]!.lifeSummary).not.toContain('Keep the ford clean.');
    // Cap at six people.
    const many = Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), name: `Person${i}`, role: 'elder' }));
    expect(ecoBiography({ peopleName: 'the Hill folk', persons: many }, Rng.fromSeed(3, 'bio'), corpus.fragments).people).toHaveLength(6);
  });

  it('meets the C-ECO corpus minimums (coverage validator, total)', () => {
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    expect(verdict.ok).toBe(true);
    expect(corpus.fragments.length).toBeGreaterThanOrEqual(TOTAL_FRAGMENTS_MIN);
    expect(ecoBiography({ peopleName: 'x', persons: [{ key: '1', name: 'A' }] }, Rng.fromSeed(1, 'x'), corpus.fragments).people).toHaveLength(1);
  });

  it('the Eco engine answers CHRONICLE and BIOGRAPHY through the corpus', () => {
    const engine = new EcoEngine(corpus);
    const req: MindRequest = {
      id: 'w_test:CHRONICLE:1',
      worldId: 'w_test',
      kind: 'CHRONICLE',
      tier: 'smart',
      priority: 5,
      createdTick: 100,
      expiresTick: null,
      subjects: [],
      persons: [],
      situation: null,
      payload: { fromYear: 3, toYear: 10, events: AGE },
      memoryQuery: '',
    };
    const out = engine.complete(req, [], {} as never) as ReturnType<typeof ecoChronicle>;
    expect(SCHEMAS.CHRONICLE.safeParse(out).success).toBe(true);
    expect(out.title).toBe('Years 3–10');
    for (const part of out.textParts) expect(byId.get(part.fragmentId)?.kind).toBe('CHRONICLE');

    const bioReq: MindRequest = {
      ...req,
      id: 'w_test:BIOGRAPHY:1',
      kind: 'BIOGRAPHY',
      tier: 'bulk',
      priority: 4,
      payload: {
        peopleName: 'the River folk',
        peopleCreatorVersion: 'Keep the ford clean.',
        persons: [{ key: '101', name: 'Ash', ageYears: 44, role: 'chief', lineage: 'Ash', faithBand: 'devout' }],
      },
    };
    const bio = engine.complete(bioReq, [], {} as never) as {
      people: Array<{ key: string; lifeSummary: string; memories: Array<{ text: string }>; conception: string }>;
    };
    expect(SCHEMAS.BIOGRAPHY.safeParse(bio).success).toBe(true);
    expect(bio.people[0]!.lifeSummary).toContain('chief');
    expect(bio.people[0]!.lifeSummary).toContain('line of Ash');
    expect(bio.people[0]!.memories.some((m) => m.text.includes('Keep the ford clean.'))).toBe(true);
  });
});
