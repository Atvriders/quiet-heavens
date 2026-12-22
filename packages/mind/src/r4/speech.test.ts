// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-ECO-R4: people say whole lines, lines that fit who they are, and do not repeat themselves. In v1.2.0 "terse" people
// stopped after their first clause ("Turn from the gods I can touch."), long lines were clipped with "…", and the same
// person could say one line several times in a day.
import { Rng, type MindKind, type MindRequest, type PersonContext, type Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { checkRecords, loadCorpus as loadCheckCorpus } from '../../../../scripts/eco/check-lines.mjs';
import { fileURLToPath } from 'node:url';
import { EcoEngine, PROFILES, RecentUse, applyVoice, extractFeatures, loadCorpus, stageLimit, voiceFor } from '../index.js';
import type { EcoFragment, EcoPartRecord, EcoWorldView } from '../eco/types.js';

const corpus = loadCorpus();
const checkCorpus = loadCheckCorpus(fileURLToPath(new URL('../../eco/corpus', import.meta.url)));
const engine = new EcoEngine(corpus);
const byId = new Map(corpus.fragments.map((f) => [f.id, f]));
const FAITH = ['unknowing', 'doubting', 'low', 'mid', 'high'];
/** Someone who gets a message has heard the voice, so replies never come from the "unknowing". */
const HEARD = ['doubting', 'low', 'mid', 'high'];
const CONTACTS = ['first', 'repeat', 'after_silence', 'after_unanswered'];
const INTENTS = [
  'apology', 'ask_prayer_or_tell_others', 'comfort', 'command', 'commandment', 'greeting', 'identity_claim', 'life_question',
  'origin_question', 'other_gods', 'praise_blessing', 'prophecy', 'rebuke_threat', 'revelation', 'small_talk', 'test_of_faith', 'unclear',
];
const DAY = 144;
const words = (text: string): number => text.trim().split(/\s+/).length;

const PERSON: PersonContext = {
  id: 7, name: 'Ash', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk', traitsText: 'very curious',
  needsText: 'a little thirsty', mood: 10, knowledge: ['FIRE', 'SHELTER'], roles: [], inventoryText: 'berries (3)',
  planText: null, creatorText: 'You have heard the voice.', deitiesText: 'none', relationshipsText: 'Cedar (partner, trusts deeply)',
  sharedWords: [], lifeSummary: 'Born by the river.',
};
const CEDAR: PersonContext = { ...PERSON, id: 8, name: 'Cedar', sex: 'M', relationshipsText: 'Ash (partner, trusts deeply)' };
const SITUATION: Situation = {
  tick: 400, calendarText: 'Year 3, autumn, day 12, morning', weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford', nearbyText: 'Cedar (partner), two steps away', recentEventsText: [],
};

interface Line { speaker: string; text: string; parts: EcoPartRecord[] }
interface Reply { reply: string; parts: EcoPartRecord[] }

function request(kind: MindKind, id: string, payload: Record<string, unknown> = {}, persons = [PERSON, CEDAR], tick = 400): MindRequest {
  return {
    id, worldId: 'w_r4', kind, tier: 'fast', priority: 2, createdTick: tick, expiresTick: tick + 100,
    subjects: persons.map((p) => p.id), persons, situation: { ...SITUATION, tick }, payload, memoryQuery: 'river',
  } as MindRequest;
}

/** One answer; `over` sets who the speaker is and what the message meant, as the server would have worked out. */
function answer<T>(req: MindRequest, over: Partial<EcoWorldView> = {}): T {
  return engine.complete(req, [], { ...extractFeatures(req, [], 42), ...over }) as T;
}
const partOf = (p: EcoPartRecord): string => byId.get(p.fragmentId)!.part;
const core = (r: Reply): EcoFragment => byId.get(r.parts.find((p) => partOf(p) === 'core')!.fragmentId)!;

describe('C-ECO-R4 §1: a line is said whole or not at all', () => {
  it('no voice shortens a line: every rendering keeps all of its words', () => {
    const plain = corpus.fragments.filter((f) => ['CONVERSE_SCENE', 'REPLY', 'PLAN'].includes(f.kind) && !/[{#]/.test(f.text));
    expect(plain.length).toBeGreaterThan(2500);
    for (const [i, f] of plain.entries()) {
      const voice = voiceFor(i, PROFILES[i % PROFILES.length]!, 'the Voice');
      const out = applyVoice(f.text, voice, Rng.fromSeed(i, 'whole'), { allowExclaim: true });
      const letters = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '');
      expect(letters(out).endsWith(letters(f.text)), `${f.text} -> ${out}`).toBe(true);
    }
  });

  it('every line the engine shows is a whole written line, for all profiles, faiths and ages', () => {
    const records: Array<{ kind: string; text: string; parts: EcoPartRecord[] }> = [];
    let n = 0;
    for (const profile of PROFILES) for (const faithBand of FAITH) for (const stage of ['adolescent', 'adult', 'elder'] as const) {
      n += 1;
      const over = { profile, faithBand, stage };
      const scene = answer<{ lines: Line[] }>(request('CONVERSE_SCENE', `whole:s:${n}`, {}, [{ ...PERSON, stage }, { ...CEDAR, stage }]), over);
      for (const l of scene.lines) records.push({ kind: 'CONVERSE_SCENE', text: l.text, parts: l.parts });
      for (const [i, intent] of INTENTS.entries()) {
        const r = answer<Reply>(request('REPLY', `whole:r:${n}:${i}`, {}, [{ ...PERSON, stage }]), { ...over, intent, contact: CONTACTS[(n + i) % 4]! });
        records.push({ kind: 'REPLY', text: r.reply, parts: r.parts });
      }
    }
    expect(records.length).toBeGreaterThan(3000);
    const { violations } = checkRecords(records, checkCorpus);
    expect(violations.slice(0, 5)).toEqual([]);
    expect(Math.max(...records.filter((r) => r.kind === 'CONVERSE_SCENE').map((r) => r.text.length))).toBeLessThanOrEqual(160);
    expect(Math.max(...records.filter((r) => r.kind === 'REPLY').map((r) => r.text.length))).toBeLessThanOrEqual(200);
  }, 60_000);
});

describe('C-ECO-R4 §2 and §3: lines are chosen to fit the speaker', () => {
  it('a baby babbles, a child answers in at most 7 words and an adolescent in at most 12, with a line written for their age', () => {
    expect(['infant', 'child', 'adolescent', 'adult', 'elder'].map(stageLimit)).toEqual([4, 7, 12, Infinity, Infinity]);
    for (const stage of ['infant', 'child', 'adolescent'] as const) {
      let own = 0;
      let all = 0;
      for (const [i, intent] of INTENTS.entries()) for (const contact of CONTACTS) for (const faithBand of HEARD) {
        const r = answer<Reply>(request('REPLY', `${stage}:${i}:${contact}:${faithBand}`, {}, [{ ...PERSON, stage }]), { stage, intent, contact, faithBand });
        expect(r.parts.map(partOf), r.reply).toEqual(['core']);
        expect(words(r.reply), `${stage}: ${r.reply}`).toBeLessThanOrEqual(stageLimit(stage));
        all += 1;
        if (core(r).when.stage === stage) own += 1;
      }
      expect(own / all, stage).toBeGreaterThanOrEqual(stage === 'adolescent' ? 0.4 : 1);
    }
    // Nobody else says them.
    for (let i = 0; i < 200; i++) {
      const r = answer<Reply>(request('REPLY', `grown:${i}`, {}, [PERSON]), { intent: INTENTS[i % INTENTS.length]!, contact: CONTACTS[i % 4]!, faithBand: 'mid' });
      expect(core(r).when.stage, r.reply).toBeUndefined();
    }
  }, 60_000);

  it('an infant says nothing when something happens', () => {
    for (let i = 0; i < 40; i++) {
      const out = answer<{ says: unknown[] }>(request('REACT', `infant:${i}`, {}, [{ ...PERSON, stage: 'infant' }]), { stage: 'infant', eventClass: 'birth' });
      expect(out.says).toEqual([]);
    }
  });

  it('terse people pick short lines, and brave people seldom speak of fear', () => {
    const lines = (profile: string): Line[] => Array.from({ length: 250 }, (_, i) =>
      answer<{ lines: Line[] }>(request('CONVERSE_SCENE', `fit:${i}`, {}, [PERSON, CEDAR]), { profile, personId: 1 }).lines.filter((l) => l.speaker === 'Ash')).flat();
    // The speaker's own profile comes from their traits, so both people are given them.
    const spoken = (traitsText: string): Line[] => Array.from({ length: 250 }, (_, i) =>
      answer<{ lines: Line[] }>(request('CONVERSE_SCENE', `fit:${i}`, {}, [{ ...PERSON, traitsText }, { ...CEDAR, traitsText }])).lines).flat();
    expect(lines('curious').length).toBeGreaterThan(100);
    const short = (list: Line[]): number => list.filter((l) => words(l.text) <= 8).length / list.length;
    const quiet = spoken('rarely sociable, rarely curious');
    const sociable = spoken('very sociable, very curious');
    expect(short(quiet)).toBeGreaterThan(short(sociable) + 0.05);
    const afraid = (profile: string): number => {
      const cores = Array.from({ length: 300 }, (_, i) =>
        core(answer<Reply>(request('REPLY', `fear:${i}`, {}, [PERSON]), { profile, intent: 'rebuke_threat', contact: 'repeat', faithBand: 'mid' })));
      return cores.filter((f) => (f.tags.emotions ?? []).includes('fear')).length / cores.length;
    };
    expect(afraid('anxious')).toBeGreaterThan(afraid('brave') * 2);
  }, 60_000);
});

describe('C-ECO-R4 §5: nobody repeats themselves', () => {
  /** Replies to one message a day for `days` days, remembered the way the server remembers them. */
  function daily(days: number, over: Partial<EcoWorldView>, person = PERSON): Reply[] {
    const recent = new RecentUse();
    return Array.from({ length: days }, (_, d) => {
      const req = request('REPLY', `daily:${d}`, { belief: { peopleId: 1 } }, [person], 400 + d * DAY);
      const out = answer<Reply>(req, { ...over, recent: recent.view(req) });
      recent.record(req, out);
      return out;
    });
  }

  it('30 replies to the same message in 30 days: no opener or follow-up twice, and no core until every fitting one was said', () => {
    for (const [i, intent] of ['greeting', 'comfort', 'command', 'life_question', 'unclear', 'rebuke_threat'].entries()) {
      const over = { profile: PROFILES[(i * 5) % PROFILES.length]!, faithBand: HEARD[i % 4]!, intent, contact: 'repeat', situation: undefined };
      const replies = daily(30, over);
      const used = (part: string): string[] => replies.flatMap((r) => r.parts).filter((p) => partOf(p) === part).map((p) => p.fragmentId);
      for (const part of ['opener', 'followup', 'echo', 'situation']) expect(new Set(used(part)).size, `${intent} ${part}`).toBe(used(part).length);
      const cores = used('core');
      const fitting = corpus.fragments.filter((f) => f.kind === 'REPLY' && f.part === 'core' && f.when.intent === intent && f.when.contact === 'repeat'
        && (f.when.faithBand === undefined || (f.when.faithBand as string[]).includes(over.faithBand))).length;
      expect(fitting, intent).toBeGreaterThanOrEqual(5);
      for (let k = 0; k + fitting <= cores.length; k++) expect(new Set(cores.slice(k, k + fitting)).size, `${intent} from reply ${k}`).toBe(fitting);
    }
  }, 60_000);

  it('60 talks in 20 days: nobody says a line twice, and nobody hears one again within 3 days', () => {
    const recent = new RecentUse();
    const own = new Set<string>();
    const heard = new Map<string, number>();
    let uses = 0;
    let soon = 0;
    for (let i = 0; i < 60; i++) {
      const tick = 400 + i * 48;
      const req = request('CONVERSE_SCENE', `talk:${i}`, { belief: { peopleId: 1 } }, i % 2 ? [PERSON, CEDAR] : [CEDAR, PERSON], tick);
      const out = answer<{ lines: Line[] }>(req, { recent: recent.view(req) });
      recent.record(req, out);
      const now: string[] = [];
      for (const l of out.lines) {
        const id = l.parts[0]!.fragmentId;
        uses += 1;
        expect(own.has(`${l.speaker}:${id}`), `${l.speaker} says again: ${l.text}`).toBe(false);
        own.add(`${l.speaker}:${id}`);
        if (tick - (heard.get(id) ?? -Infinity) <= 3 * DAY) soon += 1;
        now.push(id);
      }
      for (const id of now) heard.set(id, tick);
    }
    expect(uses).toBeGreaterThan(120);
    expect(soon / uses).toBeLessThanOrEqual(0.01);
  }, 60_000);

  it('the memory lasts 30 days, belongs to the speaker, and is filled from the answer with its parts', () => {
    const recent = new RecentUse();
    const talk = request('CONVERSE_SCENE', 'mem:1', { belief: { peopleId: 1 } });
    recent.record(talk, { lines: [
      { speaker: 'Ash', text: 'a', parts: [{ fragmentId: 'x.a', text: 'a', slots: {} }] },
      { speaker: 'Cedar', text: 'b', parts: [{ fragmentId: 'x.b', text: 'b', slots: {} }] },
    ] });
    const seen = (tick: number, peopleId = 1): Record<string, unknown> => {
      const v = recent.view(request('REPLY', 'mem:q', { belief: { peopleId } }, [PERSON], tick));
      return Object.fromEntries(['x.a', 'x.b'].map((id) => [id, [v.own(7, id) !== undefined, v.own(8, id) !== undefined, v.people(id), v.air(id)]]));
    };
    // [Ash's own, Cedar's own, their people's, in the air]
    expect(seen(401)).toEqual({ 'x.a': [true, false, true, true], 'x.b': [false, true, true, true] });
    expect(seen(400 + 4 * DAY)).toEqual({ 'x.a': [true, false, true, false], 'x.b': [false, true, true, false] });
    expect(seen(401 + 30 * DAY)).toEqual({ 'x.a': [false, false, false, false], 'x.b': [false, false, false, false] });
    expect(seen(401, 2)).toEqual({ 'x.a': [true, false, false, false], 'x.b': [false, true, false, false] });
    // "Longest ago" is the order of the uses, even within one moment.
    const v = recent.view(talk);
    expect(v.own(7, 'x.a')!).toBeLessThan(v.own(8, 'x.b')!);
  });
});

describe('C-ECO-R4 §6: replies that fit the message', () => {
  it('a message that is not understood but names someone gets a line about them, and nothing is added to it', () => {
    for (let i = 0; i < 60; i++) {
      const over = { intent: 'unclear', contact: 'repeat', profile: PROFILES[i % PROFILES.length]!, faithBand: HEARD[i % 4]! };
      const named = answer<Reply>(request('REPLY', `named:${i}`, {}, [PERSON]), { ...over, creatorEntities: ['Cedar'] });
      const parts = named.parts.map(partOf).filter((p) => p !== 'opener');
      expect(parts).toEqual(['echo']);
      expect(named.reply).toContain('Cedar');
      const lost = answer<Reply>(request('REPLY', `lost:${i}`, {}, [PERSON]), { ...over, creatorEntities: [] });
      expect(lost.parts.map(partOf).filter((p) => p !== 'opener')).toEqual(['core']);
    }
  });

  it('there is enough written: replies per message kind, contact and faith; openers and follow-ups per person', () => {
    const reply = corpus.fragments.filter((f) => f.kind === 'REPLY');
    const fits = (f: EcoFragment, key: string, value: string): boolean =>
      f.when[key] === undefined || (Array.isArray(f.when[key]) ? (f.when[key] as string[]).includes(value) : f.when[key] === value);
    const thin: string[] = [];
    for (const intent of INTENTS) for (const contact of CONTACTS) for (const faith of HEARD) {
      const n = reply.filter((f) => f.part === 'core' && f.when.intent === intent && fits(f, 'contact', contact) && fits(f, 'faithBand', faith)).length;
      if (n < (contact === 'repeat' ? 5 : 3)) thin.push(`core ${intent}/${contact}/${faith}: ${n}`);
    }
    for (const profile of PROFILES) for (const faith of FAITH) {
      const n = reply.filter((f) => f.part === 'followup' && fits(f, 'profile', profile) && fits(f, 'faithBand', faith)).length;
      if (n < 4) thin.push(`follow-up ${profile}/${faith}: ${n}`);
    }
    expect(thin).toEqual([]);
    // Openers say what kind of message they suit: "You came back." is not an answer to a threat.
    const openers = reply.filter((f) => f.part === 'opener');
    expect(openers.filter((f) => f.when.intent === undefined).map((f) => f.text)).toEqual([]);
  });
});
