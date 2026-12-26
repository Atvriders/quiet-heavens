// Round 5: how the Eco engine picks and joins the hand-written lines.
import { readFileSync, readdirSync } from 'node:fs';
import type { Discovery, MindKind, MindRequest, PersonContext, Role, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EcoEngine, PROFILES, extractFeatures, loadCorpus } from '../index.js';
import { corpusDir } from '../eco/corpus.js';
import { readEvent } from '../eco/features.js';
import { canSpeakOf, needsOf } from '../eco/known.js';
import { RecentUse } from '../eco/recent.js';
import { matches } from '../eco/select.js';
import type { EcoFragment, EcoPart, EcoWorldView } from '../eco/types.js';

const corpus = loadCorpus();
const engine = new EcoEngine(corpus);
const byId = new Map(corpus.fragments.map((f) => [f.id, f]));
const ASH: PersonContext = {
  id: 7, name: 'Ash', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk', traitsText: 'very curious',
  needsText: 'nothing urgent', mood: 10, knowledge: [], roles: [], inventoryText: 'berries (3)', planText: null,
  creatorText: 'You have heard the voice.', deitiesText: 'none', relationshipsText: 'Cedar (partner, trusts deeply); Fern (child, loves)',
  sharedWords: [], lifeSummary: 'Born by the river.', peopleKnowledge: [],
};
const CEDAR: PersonContext = { ...ASH, id: 8, name: 'Cedar', sex: 'M', relationshipsText: 'Ash (partner, trusts deeply)' };
const SITUATION: Situation = {
  tick: 400, calendarText: 'Year 1, spring, day 3, morning', weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford', nearbyText: 'Cedar (partner), 2 steps away', recentEventsText: [],
};

interface Line { speaker: string; text: string; parts: Array<{ fragmentId: string }> }
interface Scene { lines: Line[]; outcomes: Array<{ name: string; memory: Omit<Line, 'speaker'> }> }
interface Asked { persons?: PersonContext[]; payload?: Record<string, unknown>; over?: Partial<EcoWorldView>; tick?: number; by?: EcoEngine }
const request = (kind: MindKind, id: string, persons: PersonContext[], payload: Record<string, unknown>, tick: number): MindRequest => ({
  id, worldId: 'w_lines', kind, tier: 'fast', priority: 2, createdTick: tick, expiresTick: tick + 100, subjects: persons.map((p) => p.id),
  persons, situation: { ...SITUATION, tick }, payload, memoryQuery: 'river',
});
function ask<T>(kind: MindKind, id: string, { persons = [ASH], payload = {}, over = {}, tick = 400, by = engine }: Asked = {}): T {
  const req = request(kind, id, persons, payload, tick);
  return by.complete(req, [], { ...extractFeatures(req, [], 42), ...over }) as T;
}
const talk = (id: string, asked: Asked = {}): Scene => ask<Scene>('CONVERSE_SCENE', id, { persons: [ASH, CEDAR], ...asked });
const partOf = (line: { parts: Array<{ fragmentId: string }> }): EcoFragment | undefined => byId.get(line.parts[0]?.fragmentId ?? '');
const times = <T,>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

/** A corpus of a few lines, to see one rule at a time. */
let count = 0;
const line = (part: EcoPart, text: string, when: EcoFragment['when'] = {}, kind: EcoFragment['kind'] = 'CONVERSE_SCENE'): EcoFragment =>
  ({ id: `t.${++count}`, kind, part, when, text, tags: { mentionsCreator: false, thinksOfCreator: false, emotions: [] }, joins: [], weight: 1, added: 'r5' }) as EcoFragment;
const small = (...fragments: EcoFragment[]): EcoEngine => new EcoEngine({ ...corpus, fragments });

describe('R5 talk', () => {
  it('nobody answers themselves, and nobody hears the same line twice in one talk', () => {
    // Only what is theirs alone is brought up by the one who has just spoken: their need, their child, a word to the messenger.
    const theirs = ['shared_need', 'child', 'to_messenger', 'to_prophet'];
    for (const { lines, outcomes } of times(400, (i) => talk(`turns:${i}`))) {
      expect(lines.length).toBeGreaterThanOrEqual(2);
      expect(lines.length).toBeLessThanOrEqual(8);
      const goesOn = lines.filter((l, i) => l.speaker === lines[i - 1]?.speaker).map((l) => partOf(l));
      expect(goesOn.filter((f) => f?.part !== 'beat' || !theirs.includes(String(f.when.topic)))).toEqual([]);
      const ids = [...lines, ...outcomes.map((o) => o.memory)].flatMap((l) => l.parts.map((p) => p.fragmentId));
      expect(new Set(ids).size, ids.join()).toBe(ids.length);
    }
  });

  it('a line with answers of its own gets one that fits the other person, any other line one about its topic', () => {
    const own = line('beat', 'Did you hear the owl?', { topic: 'food' });
    const other = line('beat', 'The berries are small.', { topic: 'food' });
    const warm = line('response', 'I did, twice.', { to: own.id, stanceBand: 'warm' });
    const cold = line('response', 'I sleep at night.', { to: own.id, stanceBand: 'cold' });
    const any = line('response', 'So they are.', { topic: 'food' });
    const by = small(own, other, warm, cold, any);
    const answersTo = (stance: number): Map<string, Set<string>> => {
      const heard = new Map<string, Set<string>>();
      for (const { lines } of times(60, (i) => talk(`own:${stance}:${i}`, { by, over: { stance } }))) {
        const ids = lines.map((l) => l.parts[0]!.fragmentId);
        ids.forEach((id, i) => i % 2 && heard.set(ids[i - 1]!, (heard.get(ids[i - 1]!) ?? new Set()).add(id)));
      }
      return heard;
    };
    expect(answersTo(0.8)).toEqual(new Map([[own.id, new Set([warm.id])], [other.id, new Set([any.id])]]));
    expect(answersTo(-0.8).get(own.id)).toEqual(new Set([cold.id]));
    // Nothing was written for somebody in between, so they say something about the topic.
    expect(answersTo(0).get(own.id)).toEqual(new Set([any.id]));
  });

  it('what stays of a talk is what the other one said', () => {
    const by = small(line('beat', 'The berries are small this year.', { topic: 'food' }), line('response', 'Are they?', { topic: 'food' }));
    const { lines, outcomes } = talk('stays', { by });
    for (const { name, memory } of outcomes) {
      const [heard] = lines.filter((l) => l.speaker !== name).sort((a, b) => b.text.length - a.text.length);
      expect(memory.text).toBe(`${heard!.speaker} ${heard!.text.endsWith('?') ? 'asked me' : 'said'}: "${heard!.text}"`);
    }
    // And with the whole corpus nobody ever remembers a talk with themselves.
    const said = times(200, (i) => talk(`self:${i}`)).flatMap((s) => s.outcomes);
    expect(said.filter((o) => new RegExp(`\\b${o.name}\\b`).test(o.memory.text) && !o.memory.text.includes(': "'))).toEqual([]);
  });

  it('people speak to the messenger, not about them', () => {
    const heard = (roles: Role[]): Set<string> => new Set(times(150, (i) =>
      talk(`role:${roles.join()}:${i}`, { persons: [ASH, { ...CEDAR, roles }], payload: { hotTopics: ['messenger'] } }).lines).flat()
      .filter((l) => partOf(l)?.part === 'beat').map((l) => `${l.speaker}: ${String(partOf(l)!.when.topic)}`));
    const withThem = heard(['messenger']);
    expect(withThem).toContain('Ash: to_messenger');
    for (const wrong of ['Cedar: to_messenger', 'Ash: messenger', 'Cedar: messenger']) expect(withThem).not.toContain(wrong);
    expect(heard([])).toContain('Ash: messenger');
    expect(heard([])).not.toContain('Ash: to_messenger');
  });

  it('greets a neighbour as a neighbour, and one\'s own child as one\'s child', () => {
    const greeted = (tie: string | undefined, peopleName = ASH.peopleName): Set<string> => new Set(times(80, (i) =>
      talk(`greet:${tie}:${peopleName}:${i}`, { persons: [ASH, { ...CEDAR, peopleName }], payload: tie ? { tie } : {} }).lines[0]!)
      .map(partOf).filter((f) => f?.part === 'opener' && f.when.relationship).map((f) => String(f!.when.relationship)));
    expect(greeted('known')).toEqual(new Set(['neighbour']));
    expect(greeted('stranger')).toEqual(new Set(['stranger']));
    expect(greeted('known', 'the Hill folk')).toEqual(new Set(['other_people']));
    for (const tie of ['child', 'parent', 'sibling', 'partner', 'friend', 'rival']) expect(greeted(tie)).toEqual(new Set([tie]));
    // A request from before round 5 has only the text about their closest people.
    expect(greeted(undefined)).toEqual(new Set(['partner']));
  });

  it('a topic that has lines only for whole talks does not make somebody speak of what nobody knows yet', () => {
    const owls = ['warm', 'neutral', 'cold'].map((stanceBand) => line('beat', `Did you hear the owl? It was ${stanceBand}.`, { topic: 'animals', stanceBand }));
    const by = new EcoEngine({ ...corpus, fragments: [...corpus.fragments.filter((f) => f.when.topic !== 'animals'), ...owls] });
    const said = times(300, (i) => ask<{ says: string }>('CONVERSE_TURN', `one:${i}`, { persons: [ASH, CEDAR], by }).says);
    expect(said.filter((t) => t.includes('owl')).length).toBeGreaterThan(5);
    expect(said.filter((t) => !canSpeakOf(needsOf(t), new Set()))).toEqual([]);
  });

  it('only somebody in need speaks of that need, and only a parent of a small child of that child', () => {
    const cold = { ...ASH, needsText: 'very cold' };
    const beats = (persons: PersonContext[], payload = {}): Array<{ who: string; when: EcoFragment['when']; text: string }> =>
      times(300, (i) => talk(`need:${persons[0]!.needsText}:${i}`, { persons, payload }).lines).flat()
        .filter((l) => partOf(l)?.part === 'beat').map((l) => ({ who: l.speaker, when: partOf(l)!.when, text: l.text }));
    const needs = beats([cold, CEDAR]).filter((b) => b.when.topic === 'shared_need');
    expect(needs.length).toBeGreaterThan(10);
    expect(needs.filter((b) => b.who !== 'Ash' || (b.when.need ?? 'cold') !== 'cold')).toEqual([]);
    const about = (littleOnes: Array<string | null>): string[] => beats([ASH, CEDAR], { littleOnes }).filter((b) => b.when.topic === 'child').map((b) => b.text);
    expect(about(['Tamsin', null]).filter((t) => t.includes('Fern'))).toEqual([]);
    expect(about(['Tamsin', null]).some((t) => t.includes('Tamsin'))).toBe(true);
    expect(about([null, null])).toEqual([]);
  });
});

describe('R5 inner life', () => {
  it('somebody who lacks nothing thinks of an ordinary day, not of hunger', () => {
    const thoughts = PROFILES.flatMap((profile) => times(20, (i) => ask<{ thoughtParts: Line['parts'] }>('PLAN', `calm:${profile}:${i}`, { over: { profile, need: 'content' } })))
      .map((out) => partOf({ parts: out.thoughtParts }));
    expect(thoughts.filter((f) => (f?.when.need ?? 'content') !== 'content')).toEqual([]);
  });

  it('a belief stays the same as long as the faith does, and differs from person to person', () => {
    const belief = (id: number, day: number, faithBand = 'mid'): string =>
      ask<{ conception: string }>('REFLECT', `belief:${id}:${day}`, { persons: [{ ...ASH, id }], over: { personId: id, faithBand }, tick: day * 144 }).conception;
    const people = times(40, (id) => belief(id, 1));
    expect(times(40, (id) => belief(id, 9))).toEqual(people);
    expect(new Set(people).size).toBeGreaterThan(3);
    expect(people).not.toEqual(times(40, (id) => belief(id, 9, 'unknowing')));
  });

  it('knows from the simulation\'s own sentences what happened, and to whom', () => {
    const cases: Array<[text: string, cls: string, side?: string, slots?: Record<string, string>]> = [
      ['Cedar is gone.', 'death', '', { other: 'Cedar' }], ['A child, Fern, was born to us.', 'birth', '', { other: 'Fern' }],
      ['You learned fishing.', 'discovery', '', { discovery: 'fishing' }], ['You bonded with Cedar.', 'bond', '', { other: 'Cedar' }],
      ['A thought came: the ill wind will last', 'whisper'], ['The sky answered.', 'miracle'], ['Cedar was made well.', 'healing', '', { other: 'Cedar' }],
      ['What the voice said was true.', 'voice_true'], ['You saw a strange shape in the sky.', 'sighting'], ['A prophecy came to its end.', 'prophecy_end'],
      ['They are coming for you.', 'mob', 'to_me'], ['You spoke against Cedar.', 'mob', 'by_me', { other: 'Cedar' }],
      ['You pulled Cedar out of the mob.', 'rescued', 'by_me', { other: 'Cedar' }], ['Cedar denounced you before the people.', 'messenger_denounced', 'to_me', { other: 'Cedar' }],
      ['Reed denounced Cedar before the people.', 'messenger_denounced', '', { other: 'Cedar' }], ['Your people were made servants of another people.', 'made_servants', 'to_me'],
      ['It is late, and the day will be still.', 'ordinary'],
    ];
    for (const [text, cls, side = '', slots = {}] of cases) expect(readEvent(text), text).toEqual({ cls, side, slots });
  });

  it('those it happened to do not remember it like an onlooker', () => {
    const sides = (eventText: string): Set<unknown> => new Set(times(60, (i) => ask<{ memory: Line }>('REACT', `side:${eventText}:${i}`, { payload: { eventText } }))
      .map((out) => partOf(out.memory)?.when.side));
    expect(sides('They are coming for you.')).toEqual(new Set(['to_me']));
    expect(sides('You pulled Cedar out of the mob.')).toEqual(new Set(['by_me']));
    expect(sides('Cedar was pulled out of the mob.')).toEqual(new Set([undefined]));
  });
});

describe('R5 the store of lines', () => {
  it('nobody repeats a line of a talk within 30 days while there are others', () => {
    const use = new RecentUse();
    const said = new Map<string, number>();
    const again: string[] = [];
    for (let day = 0; day < 25; day++) {
      const req = request('CONVERSE_SCENE', `month:${day}`, [ASH, CEDAR], {}, day * 144);
      const out = engine.complete(req, [], { ...extractFeatures(req, [], 42), recent: use.view(req) }) as Scene;
      use.record(req, out);
      for (const l of [...out.lines, ...out.outcomes.map((o) => ({ ...o.memory, speaker: o.name }))]) for (const p of l.parts) {
        const key = `${l.speaker} ${p.fragmentId}`;
        if (said.has(key)) again.push(key);
        said.set(key, day);
      }
    }
    expect(again).toEqual([]);
  });

  it('remembers which lines fit a moment, and never a different set than the plain search', () => {
    const inside = new EcoEngine(corpus) as unknown as { linesFor(key: string, feat: Record<string, string>): readonly EcoFragment[] };
    const feats = times(300, (i) => ({
      profile: PROFILES[i % PROFILES.length]!, profileGroup: ['warm', 'proud', 'anxious', 'steady'][i % 4]!, need: ['content', 'hungry', 'cold'][i % 3]!,
      mood: ['happy', 'steady', 'low'][(i >> 2) % 3]!, season: ['spring', 'winter'][i % 2]!, weather: ['clear', 'rain'][(i >> 1) % 2]!, stage: i % 7 ? 'adult' : 'elder',
      era: i % 5 ? 'foraging' : 'writing', stanceBand: ['warm', 'neutral', 'cold'][(i >> 3) % 3]!, topic: ['food', 'weather', 'voice'][i % 3]!, faithBand: 'mid',
    }));
    for (const key of ['PLAN/thought', 'REFLECT/insight', 'CONVERSE_SCENE/beat', 'CONVERSE_SCENE/response']) for (const feat of [...feats, ...feats]) {
      const [kind, part] = key.split('/');
      const plain = corpus.fragments.filter((f) => f.kind === kind && f.part === part && !(part === 'response' && f.when.to !== undefined) && matches(f.when, feat));
      expect(inside.linesFor(key, feat).map((f) => f.id)).toEqual(plain.map((f) => f.id));
    }
  });

  it('reads the files line by line exactly as YAML does', () => {
    const loaded = new Map(corpus.fragments.map((f) => [f.id, f]));
    for (const file of readdirSync(corpusDir()).filter((name) => name.startsWith('r5-'))) {
      const wanted = parse(readFileSync(`${corpusDir()}/${file}`, 'utf8')) as EcoFragment[];
      expect(wanted.map((f) => loaded.get(f.id)), file).toEqual(wanted);
    }
  });
});

describe('R5 words for skills', () => {
  it('nobody learned "hut" or "raft", and nothing is "our the spear"', () => {
    const learned = small(line('beat', 'Since we learned {discovery}, there is more to do.', { topic: 'work' }), line('beat', 'All this {discovery} business makes me tired.', { topic: 'work' }));
    const said = (skill: Discovery): string => times(8, (i) => talk(`skill:${skill}:${i}`, { by: learned, persons: [{ ...ASH, knowledge: [skill] }, { ...CEDAR, knowledge: [skill] }], payload: { hotTopics: ['work'] } }).lines.map((l) => l.text).join(' ')).join(' ');
    expect(said('HUT')).toContain('we learned huts,');
    expect(said('SPEAR')).toMatch(/we learned the spear,.*this spear business|this spear business.*we learned the spear,/s);
    expect(said('STONE_TOOLS')).toContain('we learned stone tools,');
  });
});

describe('R5 names', () => {
  interface Named { name: string; gloss: string }
  const named = (id: string, exampleWords: string[], payload: Record<string, unknown> = { peopleId: 2 }): Named => ask<Named>('NAME', id, { payload: { ...payload, exampleWords } });

  it('are made of the people\'s own words, and nobody is called The', () => {
    const names = times(300, (i) => named(`own:${i}`, ['thaiwa', 'gorem', 'usi'], [{ peopleId: 2 }, { settlementId: 3 }, { artifactId: 4 }, { childId: 5 }][i % 4]).name);
    for (const name of names) {
      expect(name).toMatch(/^[A-Z][a-z]{2,9}$/);
      expect(name.toLowerCase()).toMatch(/^(thai|wa|go|rem|u|si)+$/);
    }
    expect(new Set(names).size).toBeGreaterThan(15);
    expect(names.map((n) => n.toLowerCase()).filter((n) => ['the', 'she', 'you', 'was', 'her'].includes(n))).toEqual([]);
  });

  it('come out even without words to go by', () => {
    for (const words of [[], ['a'], ['o', 'zz']]) expect(named(`few:${words.length}`, words).name).toMatch(/^[A-Z][a-z]{2,9}$/);
  });
});
