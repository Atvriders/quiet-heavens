import type { MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { EcoEngine } from '../eco/engine.js';
import { loadCorpus } from '../eco/corpus.js';
import { SCHEMAS } from '../schemas.js';
import { templateBiography, type BiographyTemplatePayload } from './biography.js';

const PAYLOAD: BiographyTemplatePayload = {
  peopleName: 'the River folk',
  peopleSummary: 'the River folk, 40 people, 3 crafts known',
  peopleCreatorVersion: 'Keep the ford clean.',
  persons: [
    { key: '101', name: 'Ash', ageYears: 44, role: 'chief', lineage: 'Ash', faithBand: 'devout' },
    { key: '102', name: 'Wren', ageYears: 31, role: 'priest, carver', lineage: 'Cedar', faithBand: 'steadfast' },
    { key: '103', name: 'Tam', ageYears: 18, role: 'no office', lineage: 'no recorded line', faithBand: 'wavering' },
  ],
};

describe('P7.4 BIOGRAPHY template', () => {
  it('is schema-valid and uses the person facts, lineage, role and the people’s Maker story', () => {
    const out = templateBiography(PAYLOAD);
    expect(SCHEMAS.BIOGRAPHY.safeParse(out).success).toBe(true);
    expect(out.people).toHaveLength(3);
    expect(out.people.map((p) => p.key)).toEqual(['101', '102', '103']);
    expect(out.people[0]!.lifeSummary).toContain('Ash');
    expect(out.people[0]!.lifeSummary).toContain('the River folk');
    expect(out.people[0]!.lifeSummary).toContain('chief');
    expect(out.people[0]!.lifeSummary).toContain('line of Ash');
    expect(out.people[0]!.conception).toContain('Keep the ford clean.');
    expect(out.people[0]!.memories.length).toBeGreaterThanOrEqual(1);
    expect(out.people[0]!.memories.length).toBeLessThanOrEqual(3);
    // the Maker's words appear among the memories of every person
    for (const p of out.people) {
      expect(p.memories.some((m) => m.text.includes('Keep the ford clean.'))).toBe(true);
      expect(Number.isInteger(p.memories[0]!.importance)).toBe(true);
    }
  });

  it('caps at six people and handles a people with no Maker story', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), name: `Person${i}`, ageYears: 20 + i }));
    const out = templateBiography({ peopleName: 'the Hill folk', persons: many });
    expect(out.people).toHaveLength(6);
    expect(SCHEMAS.BIOGRAPHY.safeParse(out).success).toBe(true);
    expect(out.people[0]!.conception).toBe('I have not heard the voice.');
    expect(out.people[0]!.memories.some((m) => m.text.includes('no words of the Maker'))).toBe(true);
  });

  it('the Eco engine answers BIOGRAPHY with a schema-valid sketch list', () => {
    const engine = new EcoEngine(loadCorpus());
    const req: MindRequest = {
      id: 'w_test:BIOGRAPHY:1',
      worldId: 'w_test',
      kind: 'BIOGRAPHY',
      tier: 'bulk',
      priority: 4,
      createdTick: 100,
      expiresTick: null,
      subjects: [101, 102],
      persons: [],
      situation: null,
      payload: { ...PAYLOAD, persons: PAYLOAD.persons!.slice(0, 2) },
      memoryQuery: '',
    };
    const out = engine.complete(req, [], {} as never);
    expect(SCHEMAS.BIOGRAPHY.safeParse(out).success).toBe(true);
    const people = (out as { people: Array<{ key: string }> }).people;
    expect(people.map((p) => p.key)).toEqual(['101', '102']);
  });
});
