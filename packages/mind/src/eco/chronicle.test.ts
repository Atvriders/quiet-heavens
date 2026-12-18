import { Rng, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import type { ChronicleEventInput } from '../templates/chronicle.js';
import type { BiographyTemplatePayload } from '../templates/biography.js';
import {
  CHRONICLE_EVENT_TYPES,
  CHRONICLE_MIN_CONNECTIVES,
  CHRONICLE_MIN_FRAMES,
  TOTAL_FRAGMENTS_MIN,
  loadCorpus,
} from './corpus.js';
import {
  ecoBiography,
  ecoChronicle,
  ecoChronicleConnectives,
  ecoChronicleFrames,
  sentenceFromEcoEvents,
} from './chronicle.js';
import { EcoEngine } from './engine.js';
import { validateCorpus } from './validateCorpus.js';

const corpus = loadCorpus();

const EVENTS: ChronicleEventInput[] = [
  { type: 'drought', year: 3, text: 'a drought held the land for 9 days' },
  { type: 'idol', year: 4, text: 'the First People carved its first idol' },
  { type: 'drought', year: 6, text: 'a drought held the land for 3 days' },
  { type: 'split', year: 7, text: 'the River folk parted from the First People' },
  { type: 'drought', year: 8, text: 'a drought held the land for 12 days' },
  { type: 'technology', year: 8, text: 'the River folk learned farming' },
  { type: 'epidemic', year: 9, text: 'a sickness passed through the River folk' },
  { type: 'drought', year: 10, text: 'a drought held the land for 5 days' },
  { type: 'notable_death', year: 10, text: 'Ash, the messenger, died' },
];

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function frameOf(sentence: string, events: ChronicleEventInput[]): string | null {
  let body = sentence;
  for (const c of ecoChronicleConnectives(corpus.fragments)) {
    if (body.startsWith(`${c} `)) {
      body = body.slice(c.length + 1);
      break;
    }
  }
  const lower = body.charAt(0).toLowerCase() + body.slice(1);
  for (const ev of events) {
    for (const frame of ecoChronicleFrames(corpus.fragments, ev.type)) {
      const filled = frame.replace('{year}', String(ev.year)).replace('{text}', ev.text.replace(/\.+$/, ''));
      const fLower = filled.charAt(0).toLowerCase() + filled.slice(1);
      if (fLower === lower) return `${ev.type}::${frame}`;
    }
  }
  return null;
}

describe('P7.8 Eco chronicle and biographies', () => {
  it('every sentence of an era chronicle cites an event in the list (traceable)', () => {
    const out = ecoChronicle({ fromYear: 3, toYear: 10, events: EVENTS }, Rng.fromSeed(1, 'chron'), corpus.fragments);
    expect(SCHEMAS.CHRONICLE.safeParse(out).success).toBe(true);
    expect(out.title).toBe('Years 3–10');
    const sentences = sentencesOf(out.text);
    expect(sentences).toHaveLength(EVENTS.length);
    for (const s of sentences) {
      expect(sentenceFromEcoEvents(s, EVENTS, corpus.fragments), s).toBe(true);
    }
    for (const ev of EVENTS) expect(out.text).toContain(ev.text);
    const outside: ChronicleEventInput = { type: 'drought', year: 4, text: 'a drought held the land for 99 days' };
    expect(sentenceFromEcoEvents('In Year 4, a drought held the land for 99 days.', EVENTS, corpus.fragments)).toBe(false);
    expect(sentenceFromEcoEvents(`In Year 4, ${outside.text}.`, [outside], [])).toBe(true);
    // deterministic for a fixed seed
    const again = ecoChronicle({ fromYear: 3, toYear: 10, events: EVENTS }, Rng.fromSeed(1, 'chron'), corpus.fragments);
    expect(again).toEqual(out);
  });

  it('repeated event types use >= 3 different frames, no frame repeats within an entry, and connectives vary', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const out = ecoChronicle({ fromYear: 3, toYear: 10, events: EVENTS }, Rng.fromSeed(seed, 'chron'), corpus.fragments);
      const sentences = sentencesOf(out.text);
      const frames = sentences.map((s) => frameOf(s, EVENTS));
      expect(frames.every((f) => f !== null), `seed ${seed}`).toBe(true);
      // No frame repeats within one entry.
      expect(new Set(frames).size, `seed ${seed} unique frames`).toBe(frames.length);
      // The four drought events use at least three different frames.
      const droughtFrames = frames.filter((f) => f!.startsWith('drought::'));
      expect(new Set(droughtFrames).size, `seed ${seed} drought frames`).toBeGreaterThanOrEqual(3);
      // Connectives vary across the entry.
      const connectors = new Set<string>();
      for (const s of sentences.slice(1)) {
        for (const c of ecoChronicleConnectives(corpus.fragments)) {
          if (s.startsWith(`${c} `)) connectors.add(c);
        }
      }
      expect(connectors.size, `seed ${seed} connectives`).toBeGreaterThanOrEqual(5);
    }
    // Every drought frame offered by the corpus is a real frame with {year} and {text}.
    const drought = ecoChronicleFrames(corpus.fragments, 'drought');
    expect(drought.length).toBeGreaterThanOrEqual(CHRONICLE_MIN_FRAMES);
    for (const f of drought) {
      expect(f).toContain('{year}');
      expect(f).toContain('{text}');
    }
  });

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

  it('meets the C-ECO corpus minimums (coverage validator, frames per event type, connectives, total)', () => {
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    expect(verdict.ok).toBe(true);
    expect(corpus.fragments.length).toBeGreaterThanOrEqual(TOTAL_FRAGMENTS_MIN);
    expect(verdict.counts.chronicleConnectives).toBeGreaterThanOrEqual(CHRONICLE_MIN_CONNECTIVES);
    for (const type of CHRONICLE_EVENT_TYPES) {
      expect(ecoChronicleFrames(corpus.fragments, type).length, type).toBeGreaterThanOrEqual(CHRONICLE_MIN_FRAMES);
    }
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
      payload: { fromYear: 3, toYear: 10, events: EVENTS },
      memoryQuery: '',
    };
    const out = engine.complete(req, [], {} as never) as { title: string; text: string };
    expect(SCHEMAS.CHRONICLE.safeParse(out).success).toBe(true);
    for (const s of sentencesOf(out.text)) expect(sentenceFromEcoEvents(s, EVENTS, corpus.fragments), s).toBe(true);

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
