import type { MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { EcoEngine } from '../eco/engine.js';
import { loadCorpus } from '../eco/corpus.js';
import { SCHEMAS } from '../schemas.js';
import {
  CHRONICLE_FRAMES,
  CHRONICLE_MAX_EVENTS,
  CHRONICLE_QUIET,
  chronicleFramesFor,
  fillChronicleFrame,
  sentenceFromEvents,
  templateChronicle,
  type ChronicleEventInput,
} from './chronicle.js';

const EVENTS: ChronicleEventInput[] = [
  { type: 'drought', year: 3, text: 'a drought held the land for 9 days' },
  { type: 'idol', year: 4, text: 'the First People carved its first idol' },
  { type: 'split', year: 7, text: 'the River folk parted from the First People' },
  { type: 'technology', year: 7, text: 'the River folk learned farming' },
  { type: 'drought', year: 9, text: 'a drought held the land for 4 days' },
  { type: 'temple', year: 9, text: 'the First People raised a temple' },
  { type: 'notable_death', year: 9, text: 'Ash, the messenger, died' },
  { type: 'awareness', year: 10, text: '2 of the First People came to see the pattern' },
  { type: 'epidemic', year: 10, text: 'a sickness passed through the River folk' },
];

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

describe('P7.3 CHRONICLE template', () => {
  it('embeds a sentence after “that” without changing a person’s name', () => {
    const frame = 'It was in Year {year} that {text}.';
    const event = { type: 'structure.built', year: 1, text: 'A fire pit was built.' };
    expect(fillChronicleFrame(frame, event)).toBe('It was in Year 1 that a fire pit was built.');
    expect(fillChronicleFrame(frame, { ...event, text: 'Ash built a fire pit.' }))
      .toBe('It was in Year 1 that Ash built a fire pit.');
    expect(fillChronicleFrame('{text}.', event)).toBe(event.text);
  });

  it('title is "Years from–to" and each event becomes one sentence', () => {
    const out = templateChronicle({ fromYear: 3, toYear: 10, events: EVENTS });
    expect(out.title).toBe('Years 3–10');
    const sentences = sentencesOf(out.text);
    expect(sentences).toHaveLength(EVENTS.length);
    expect(out.text.length).toBeLessThanOrEqual(1200);
  });

  it('every sentence is a frame filled with an event of the list (traceable), and no other event appears', () => {
    const out = templateChronicle({ fromYear: 3, toYear: 10, events: EVENTS });
    const sentences = sentencesOf(out.text);
    for (const s of sentences) {
      expect(sentenceFromEvents(s, EVENTS), s).toBe(true);
    }
    // every event appears verbatim inside some sentence
    for (const ev of EVENTS) {
      expect(out.text).toContain(ev.text);
    }
    // a sentence built from an event NOT in the list is not traceable
    const outside: ChronicleEventInput = { type: 'drought', year: 4, text: 'a drought held the land for 99 days' };
    expect(sentenceFromEvents(fillChronicleFrame(CHRONICLE_FRAMES[0]!, outside), EVENTS)).toBe(false);
  });

  it('deterministic for a fixed payload; frames vary and never repeat back to back', () => {
    const a = templateChronicle({ fromYear: 1, toYear: 10, events: EVENTS });
    const b = templateChronicle({ fromYear: 1, toYear: 10, events: EVENTS });
    expect(a).toEqual(b);
    const framesUsed = sentencesOf(a.text).map((s) => {
      for (const ev of EVENTS) {
        for (const f of chronicleFramesFor(ev.type)) {
          if (fillChronicleFrame(f, ev) === s) return f;
        }
      }
      return null;
    });
    for (let i = 1; i < framesUsed.length; i++) expect(framesUsed[i]).not.toBe(framesUsed[i - 1]);
    // repeated event types (drought appears twice) use different frames
    const droughtFrames = framesUsed.filter((f, i) => f !== null && EVENTS[i]!.type === 'drought');
    expect(new Set(droughtFrames).size).toBeGreaterThanOrEqual(2);
  });

  it('quiet entry when there are no events; caps events at CHRONICLE_MAX_EVENTS', () => {
    const quiet = templateChronicle({ fromYear: 1, toYear: 1, events: [] });
    expect(quiet.title).toBe('Years 1–1');
    expect(quiet.text).toBe(CHRONICLE_QUIET);
    const many = Array.from({ length: 15 }, (_, i) => ({
      type: 'technology',
      year: 1 + i,
      text: `the people learned craft number ${i + 1}`,
    }));
    const out = templateChronicle({ fromYear: 1, toYear: 15, events: many });
    expect(sentencesOf(out.text)).toHaveLength(CHRONICLE_MAX_EVENTS);
    expect(out.text.length).toBeLessThanOrEqual(1200);
  });

  it('the Eco engine answers CHRONICLE with a schema-valid entry of written lines', () => {
    const corpus = loadCorpus();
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
      payload: {
        scope: 'world',
        fromYear: 3,
        toYear: 10,
        scopeText: 'The chronicle of the world',
        eventsText: EVENTS.map((e) => `Year ${e.year}: ${e.text}`).join('\n'),
        events: EVENTS,
      },
      memoryQuery: '',
    };
    const out = engine.complete(req, [], {} as never) as { title: string; text: string; textParts: Array<{ fragmentId: string }> };
    expect(SCHEMAS.CHRONICLE.safeParse(out).success).toBe(true);
    expect(out.title).toBe('Years 3–10');
    const written = new Set(corpus.fragments.map((f) => f.id));
    expect(out.textParts.length).toBeGreaterThan(5);
    for (const part of out.textParts) expect(written.has(part.fragmentId)).toBe(true);
  });
});
