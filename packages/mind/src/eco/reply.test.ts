import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { intentOf } from './features.js';
import { contactState, SILENCE_DAYS } from './nlu/state.js';
import { entitiesIn } from './nlu/entities.js';
import { questionType } from './nlu/normalize.js';
import { sentimentOf } from './nlu/sentiment.js';
import { validateCorpus } from './validateCorpus.js';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { PROFILES } from './profiles.js';
import type { MindRequest, PersonContext, Situation } from '@qh/contracts';
import { hygiene } from '../../../../scripts/eco/check-lines.mjs';

interface Fixture {
  text: string;
  intent: string;
}

function fixtures(): Fixture[] {
  const path = fileURLToPath(new URL('../../eco/fixtures/creator-messages.yaml', import.meta.url));
  return parse(readFileSync(path, 'utf8')) as Fixture[];
}

describe('P4.9 Eco understanding of the Creator', () => {
  it('finds the labelled intent in at least 85% of the hand-written fixtures', () => {
    const list = fixtures();
    expect(list).toHaveLength(60);
    const misses: string[] = [];
    for (const f of list) {
      const got = intentOf(f.text);
      if (got !== f.intent) misses.push(`${f.intent} → ${got}: ${f.text.slice(0, 40)}`);
    }
    const accuracy = (list.length - misses.length) / list.length;
    // The confusion is printed so the evidence log carries the matrix.
    console.log(`intent accuracy ${(accuracy * 100).toFixed(1)}% · misses: ${misses.length}`);
    for (const m of misses) console.log('  miss', m);
    expect(accuracy).toBeGreaterThanOrEqual(0.85);
  });

  it('reads question types, sentiment and entities from plain words', () => {
    expect(questionType('Who made the river?')).toBe('who');
    expect(questionType('Where did they go?')).toBe('where');
    expect(questionType('Do you hear me?')).toBe('yesno');
    expect(questionType('Speak now.')).toBe('none');
    expect(sentimentOf('thank you, I love the gift')).toBeGreaterThan(0);
    expect(sentimentOf('I hate this pain and fear')).toBeLessThan(0);
    const named = entitiesIn('Ash, take the fruit from the Violet Tree', {
      people: ['Ash', 'Cedar'],
      landmarks: ['the Violet Tree', 'the White Stone'],
      concepts: ['fruit'],
    });
    expect(named).toContain('Ash');
    expect(named).toContain('the Violet Tree');
    expect(named).toContain('fruit');
    expect(named).not.toContain('Cedar');
  });

  it('tells first, repeat, after silence and after unanswered prayers apart', () => {
    expect(contactState({})).toBe('first');
    expect(contactState({ priorMessages: 2 })).toBe('repeat');
    expect(contactState({ priorMessages: 2, silentDays: SILENCE_DAYS })).toBe('after_silence');
    expect(contactState({ priorMessages: 2, unansweredPrayers: 1 })).toBe('after_unanswered');
  });

  it('meets the C-ECO-R3 REPLY coverage minimums', () => {
    const corpus = loadCorpus();
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    const reply = corpus.fragments.filter((f) => f.kind === 'REPLY');
    // C-ECO-R3 §3: openers keyed by profile only: 12 profiles × ≥ 6.
    const openers = reply.filter((f) => f.part === 'opener');
    for (const profile of PROFILES) {
      expect(openers.filter((f) => f.when.profile === profile).length, `opener ${profile}`).toBeGreaterThanOrEqual(6);
    }
    // New situation part: 8 situations × ≥ 4.
    const situations = reply.filter((f) => f.part === 'situation');
    for (const s of ['marked', 'burned', 'exiled', 'persecuted', 'haven', 'witnessed_sign', 'servant', 'hunted']) {
      expect(situations.filter((f) => f.when.situation === s).length, `situation ${s}`).toBeGreaterThanOrEqual(4);
    }
    // Cores stay 17 intents × 4 contacts ≥ 4; follow-ups 12 × 5 ≥ 2.
    const cores = reply.filter((f) => f.part === 'core');
    for (const intent of ['origin_question', 'identity_claim', 'unclear']) {
      for (const contact of ['first', 'repeat', 'after_silence', 'after_unanswered']) {
        const n = cores.filter((f) => f.when.intent === intent && f.when.contact === contact).length;
        expect(n, `${intent}/${contact}`).toBeGreaterThanOrEqual(4);
      }
    }
    const follows = reply.filter((f) => f.part === 'followup');
    for (const profile of PROFILES) {
      for (const band of ['unknowing', 'doubting', 'low', 'mid', 'high']) {
        const n = follows.filter((f) => f.when.profile === profile && f.when.faithBand === band).length;
        expect(n, `followup ${profile}/${band}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

const REPLY_PERSON: PersonContext = {
  id: 7,
  name: 'Ash',
  sex: 'F',
  ageYears: 30,
  stage: 'adult',
  peopleName: 'the Meadow folk',
  traitsText: 'very curious, patient, rarely afraid',
  needsText: 'a little thirsty',
  mood: 10,
  knowledge: ['FIRE', 'SHELTER'],
  roles: [],
  inventoryText: 'berries (3)',
  planText: null,
  creatorText: 'You have never heard the voice.',
  deitiesText: 'none',
  relationshipsText: 'Cedar (partner, trusts deeply); Tam (child, loves)',
  sharedWords: [],
  lifeSummary: 'Born by the river.',
};

const REPLY_SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, morning',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: ['Rain fell all night.'],
};

function replyRequest(message: string, id: string): MindRequest {
  return {
    id,
    worldId: 'w_reply',
    kind: 'REPLY',
    tier: 'fast',
    priority: 2,
    createdTick: 400,
    expiresTick: 500,
    subjects: [REPLY_PERSON.id],
    persons: [REPLY_PERSON],
    situation: REPLY_SITUATION,
    payload: { creatorMessage: message, contact: 'first' },
    memoryQuery: 'river',
  };
}

const SITUATIONS = ['marked', 'burned', 'exiled', 'persecuted', 'haven', 'witnessed_sign', 'servant', 'hunted'] as const;

function ecoReply(
  engine: EcoEngine,
  corpus: ReturnType<typeof loadCorpus>,
  id: string,
  opts: {
    message?: string;
    contact?: string;
    profile?: string;
    situation?: string | undefined;
    memories?: Array<{ id: number; humanId: number; tick: number; kind: 'observation'; text: string; importance: number; people: number[]; tags: string[]; core: boolean }>;
    payload?: Record<string, unknown>;
  } = {},
): { reply: string; parts: Array<{ fragmentId: string; text: string; slots: Record<string, string> }> } {
  const req = replyRequest(opts.message ?? 'Who made the river?', `p113:${id}`);
  const person = { ...REPLY_PERSON, id: 7 };
  req.persons = [person];
  req.subjects = [person.id];
  req.payload = {
    ...req.payload,
    ...(opts.contact ? { contact: opts.contact } : {}),
    ...(opts.situation !== undefined ? { situation: opts.situation } : {}),
    ...(opts.payload ?? {}),
  };
  const view = extractFeatures(req, opts.memories ?? [], 42);
  if (opts.profile) view.profile = opts.profile;
  const out = engine.complete(req, opts.memories ?? [], view) as {
    reply: string;
    parts: Array<{ fragmentId: string; text: string; slots: Record<string, string> }>;
  };
  expect(corpus.fragments.find((f) => f.id === out.parts[0]!.fragmentId)).toBeTruthy();
  return out;
}

function sentenceCount(text: string): number {
  return text.split(/(?<=[.!?…])\s+/).filter((s) => s.trim().length > 0).length;
}

describe('P11.3 short, true replies', () => {
  const corpus = loadCorpus();
  const engine = new EcoEngine(corpus);
  const partKind = (fragmentId: string): string =>
    `${corpus.fragments.find((f) => f.id === fragmentId)?.kind}/${corpus.fragments.find((f) => f.id === fragmentId)?.part}`;

  it('a reply is a core plus at most one of situation, echo or follow-up, and an optional opener', () => {
    const messages = ['Who made the river?', 'Do not be afraid.', 'Ash, come to the White Stone.', 'Thank you for the rain.'];
    const profiles = [...PROFILES];
    for (let i = 0; i < 240; i++) {
      const contact = ['first', 'repeat', 'after_silence', 'after_unanswered'][i % 4]!;
      const out = ecoReply(engine, corpus, `shape:${i}`, {
        message: messages[i % messages.length]!,
        contact,
        profile: profiles[i % profiles.length]!,
        situation: i % 3 === 0 ? SITUATIONS[i % SITUATIONS.length]! : undefined,
        payload: { entityPeople: ['Ash'], entityLandmarks: ['the White Stone'], entityPlaces: [], entityDeities: [] },
      });
      const parts = out.parts.map((p) => corpus.fragments.find((f) => f.id === p.fragmentId)!);
      const kinds = parts.map((f) => `${f.kind}/${f.part}`);
      // Every part is a REPLY part and the text is exactly the parts joined by one space.
      expect(kinds.every((k) => k.startsWith('REPLY/')), kinds.join(',')).toBe(true);
      expect(out.reply).toBe(out.parts.map((p) => p.text).join(' '));
      // Exactly one core.
      expect(kinds.filter((k) => k === 'REPLY/core').length, kinds.join(',')).toBe(1);
      // At most one of situation, echo or follow-up.
      const extras = kinds.filter((k) => ['REPLY/situation', 'REPLY/echo', 'REPLY/followup'].includes(k));
      expect(extras.length, kinds.join(',')).toBeLessThanOrEqual(1);
      // Optional opener at most one, first.
      const openers = kinds.filter((k) => k === 'REPLY/opener');
      expect(openers.length, kinds.join(',')).toBeLessThanOrEqual(1);
      if (openers.length === 1) expect(kinds[0], kinds.join(',')).toBe('REPLY/opener');
      // Order: opener?, core, extra?
      const coreIdx = kinds.indexOf('REPLY/core');
      if (extras.length === 1) expect(kinds.indexOf(extras[0]!), kinds.join(',')).toBeGreaterThan(coreIdx);
    }
  });

  it('at most 3 sentences and 200 characters, never clipped', () => {
    const nonTerseProfiles = PROFILES.filter((p) => !['quiet', 'brave', 'diligent'].includes(p));
    const messages = ['Do not be afraid.', 'Ash, I name the White Stone and the sun and the moon.', 'Who are you?'];
    for (let i = 0; i < 360; i++) {
      const out = ecoReply(engine, corpus, `length:${i}`, {
        message: messages[i % messages.length]!,
        contact: ['first', 'repeat', 'after_silence', 'after_unanswered'][i % 4]!,
        profile: nonTerseProfiles[i % nonTerseProfiles.length]!,
        situation: SITUATIONS[i % SITUATIONS.length]!,
        payload: { entityPeople: ['Ash'], entityLandmarks: ['the White Stone'], entityPlaces: [], entityDeities: [] },
      });
      expect(out.reply.length, out.reply).toBeLessThanOrEqual(200);
      expect(sentenceCount(out.reply), out.reply).toBeLessThanOrEqual(3);
      expect(out.reply).toBe(out.parts.map((p) => p.text).join(' '));
      // Never clipped: every literal word of every chosen fragment is present
      // in that part's displayed text (a clipped part would lose its tail).
      for (const part of out.parts) {
        const fragment = corpus.fragments.find((f) => f.id === part.fragmentId)!;
        const literal = (fragment.text.replace(/\{[a-z_]+\}/g, ' ').match(/[A-Za-z']+/g) ?? []);
        for (const w of literal) expect(part.text.toLowerCase(), `${part.text} missing ${w}`).toContain(w.toLowerCase());
        expect(/[.!?…]$/.test(part.text.trim()), `part cut without end punctuation: ${part.text}`).toBe(true);
      }
    }
  });

  it('the echo names only people, landmarks, places and deities', () => {
    const message = 'Ash, is the River Mother near Hollow Creek, under the sun and moon?';
    const req = replyRequest(message, 'p113:echo');
    req.payload = {
      ...req.payload,
      entityPeople: ['Ash', 'Cedar'],
      entityLandmarks: ['the White Stone'],
      entityPlaces: ['Hollow Creek'],
      entityDeities: ['the River Mother'],
    };
    const view = extractFeatures(req, [], 42);
    expect(view.creatorEntities).toEqual(expect.arrayContaining(['Ash', 'the River Mother', 'Hollow Creek']));
    // A landmark named in the message is named too.
    const landmarkReq = replyRequest('We will meet at the White Stone.', 'p113:echo-landmark');
    landmarkReq.payload = { ...landmarkReq.payload, entityLandmarks: ['the White Stone'] };
    expect(extractFeatures(landmarkReq, [], 42).creatorEntities).toContain('the White Stone');
    for (const concept of ['sun', 'moon', 'hand', 'made', 'river']) {
      expect(view.creatorEntities.map((e) => e.toLowerCase())).not.toContain(concept);
    }
    // Any echo part can only hold those names, joined with "and".
    const allowed = new Set(['Ash', 'the River Mother', 'Hollow Creek']);
    let echoes = 0;
    for (let i = 0; i < 120; i++) {
      const out = ecoReply(engine, corpus, `echo:${i}`, {
        message,
        contact: 'repeat',
        profile: PROFILES[i % PROFILES.length]!,
        payload: {
          entityPeople: ['Ash', 'Cedar'],
          entityLandmarks: ['the White Stone'],
          entityPlaces: ['Hollow Creek'],
          entityDeities: ['the River Mother'],
        },
      });
      for (const part of out.parts) {
        if (partKind(part.fragmentId) !== 'REPLY/echo') continue;
        echoes += 1;
        const entities = part.slots.entities ?? '';
        expect(entities.length).toBeGreaterThan(0);
        for (const name of entities.split(' and ')) expect(allowed.has(name), `echoed concept: ${name}`).toBe(true);
      }
    }
    expect(echoes).toBeGreaterThan(5);
  });

  it('situation lines appear only for a speaker in that situation', () => {
    for (const s of SITUATIONS) {
      let seenTrue = 0;
      for (let i = 0; i < 60; i++) {
        const out = ecoReply(engine, corpus, `sit-true:${s}:${i}`, {
          message: 'Who made the river?',
          contact: 'repeat',
          profile: PROFILES[i % PROFILES.length]!,
          situation: s,
        });
        for (const part of out.parts) {
          if (partKind(part.fragmentId) !== 'REPLY/situation') continue;
          seenTrue += 1;
          const f = corpus.fragments.find((x) => x.id === part.fragmentId)!;
          expect(f.when.situation, `true ${s}`).toBe(s);
        }
      }
      expect(seenTrue, `situation ${s} never selected when true`).toBeGreaterThan(0);
      // False: no situation at all when the speaker has none.
      for (let i = 0; i < 40; i++) {
        const out = ecoReply(engine, corpus, `sit-none:${s}:${i}`, {
          message: 'Who made the river?',
          contact: 'repeat',
          profile: PROFILES[i % PROFILES.length]!,
          situation: undefined,
        });
        for (const part of out.parts) expect(partKind(part.fragmentId), `no situation for ${s}`).not.toBe('REPLY/situation');
      }
      // False: a different situation never selects this one.
      const other = SITUATIONS.find((x) => x !== s)!;
      for (let i = 0; i < 40; i++) {
        const out = ecoReply(engine, corpus, `sit-other:${s}:${i}`, {
          message: 'Who made the river?',
          contact: 'repeat',
          profile: PROFILES[i % PROFILES.length]!,
          situation: other,
        });
        for (const part of out.parts) {
          if (partKind(part.fragmentId) !== 'REPLY/situation') continue;
          expect(corpus.fragments.find((f) => f.id === part.fragmentId)!.when.situation, `${s} false`).toBe(other);
        }
      }
    }
  });

  it('no reply contains memory, event or story text', () => {
    const MARK = 'ZEBRA-MARKER-TEXT';
    const memories = [
      { id: 1, humanId: 7, tick: 400, kind: 'observation' as const, text: `I remember the ${MARK} by the river.`, importance: 9, people: [], tags: [], core: true },
    ];
    for (let i = 0; i < 60; i++) {
      const out = ecoReply(engine, corpus, `nomem:${i}`, {
        message: 'Do not be afraid.',
        contact: 'repeat',
        profile: PROFILES[i % PROFILES.length]!,
        situation: SITUATIONS[i % SITUATIONS.length]!,
        memories,
        payload: { eventText: `The ${MARK} event.`, tellerVersion: `The ${MARK} story.`, entityPeople: ['Ash'] },
      });
      expect(out.reply).not.toContain(MARK);
      for (const p of out.parts) expect(p.text).not.toContain(MARK);
      for (const p of out.parts) {
        expect(p.fragmentId.startsWith('r3.'), p.fragmentId).toBe(true);
      }
    }
  });

  it('a first message gets a first-contact core', () => {
    for (const contact of ['first', 'repeat', 'after_silence', 'after_unanswered']) {
      for (let i = 0; i < 40; i++) {
        const out = ecoReply(engine, corpus, `contact:${contact}:${i}`, {
          message: 'Who made the river?',
          contact,
          profile: PROFILES[i % PROFILES.length]!,
        });
        const core = out.parts.map((p) => corpus.fragments.find((f) => f.id === p.fragmentId)!).find((f) => f.kind === 'REPLY' && f.part === 'core')!;
        expect(core.when.contact, `${contact}`).toBe(contact);
        expect(core.when.intent, `${contact}`).toBe('origin_question');
      }
    }
    // No contact in the payload defaults to first contact.
    const out = ecoReply(engine, corpus, 'contact:default', { message: 'Who made the river?' });
    const core = out.parts.map((p) => corpus.fragments.find((f) => f.id === p.fragmentId)!).find((f) => f.kind === 'REPLY' && f.part === 'core')!;
    expect(core.when.contact).toBe('first');
  });
});

describe('P9.3 replies read as sentences', () => {
  it('no reply has a glued clause, a run-on, or the speaker\'s own name as a memory', () => {
    const fixturesList = fixtures();
    const intents = [...new Set(fixturesList.map((f) => f.intent))];
    const engine = new EcoEngine(loadCorpus());
    const contacts = ['first', 'repeat', 'after_silence', 'after_unanswered'];
    const ownMemory = new RegExp(`\\bI remember ${REPLY_PERSON.name}\\b`, 'i');
    for (let i = 0; i < 300; i++) {
      const fixture = fixturesList.find((f) => f.intent === intents[i % intents.length])!;
      const req = replyRequest(fixture.text, `reply:${i}`);
      const view = extractFeatures(req, [], 42);
      view.profile = PROFILES[i % PROFILES.length]!;
      view.contact = contacts[i % contacts.length]!;
      const output = engine.complete(req, [], view) as { reply: string; memory?: { text: string } };
      const bad = hygiene(output.reply).filter((h) => h.startsWith('H1') || h.startsWith('H3'));
      expect(bad, `${view.profile}/${view.intent}: ${output.reply}`).toEqual([]);
      expect(output.reply, `${view.profile}/${view.intent}`).not.toMatch(ownMemory);
    }
  });

  it('openers do not share endings (C7), and cover every profile (C-ECO-R3 §3)', () => {
    const openers = loadCorpus().fragments.filter((f) => f.kind === 'REPLY' && f.part === 'opener');
    const endings = new Map<string, number>();
    for (const opener of openers) {
      const words = opener.text.trim().split(/\s+/);
      const ending = words.slice(-4).join(' ');
      endings.set(ending, (endings.get(ending) ?? 0) + 1);
    }
    // C-ECO-R3 uses the hand-written corpus rule C7: no 4-word ending in more than 4 fragments.
    const shared = [...endings.entries()].filter(([, count]) => count > 4);
    expect(shared).toEqual([]);
    const realProfiles = new Set<string>(PROFILES);
    expect(new Set(openers.map((f) => String(f.when.profile)))).toEqual(realProfiles);
    for (const profile of PROFILES) {
      const count = openers.filter((f) => f.when.profile === profile).length;
      expect(count, profile).toBeGreaterThanOrEqual(6);
    }
  });
});
