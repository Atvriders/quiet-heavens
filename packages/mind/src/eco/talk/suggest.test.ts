// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-TALK-PAGE: what the page offers to say.
import { describe, expect, it } from 'vitest';
import type { MindRequest } from '@qh/contracts';
import { EcoEngine } from '../engine.js';
import { loadTalk } from './data.js';
import { suggestionsFor } from './suggest.js';
import { factsOf, people, talkWith, withLife } from './testing.js';

const data = loadTalk();
const all = people();
const engine = new EcoEngine();
const me = (req: MindRequest) => ({ id: req.persons[0]!.id, name: req.persons[0]!.name });

describe('C-TALK-PAGE: what is worth saying', () => {
  it('offers three to five different things to everybody, and other ones the next time', () => {
    for (const req of [...all, ...all.map((r) => withLife(r, 'did'))]) {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 12; seed++) {
        const ask = suggestionsFor(factsOf(req), me(req), data, seed);
        expect(ask.length, ask.join(' | ')).toBeGreaterThanOrEqual(3);
        expect(ask.length).toBeLessThanOrEqual(5);
        expect(new Set(ask).size).toBe(ask.length);
        for (const text of ask) { expect(text).toMatch(/^[A-Z].*[.?!]$/); expect(text).not.toMatch(/[<>{}]|undefined/); seen.add(text); }
        expect(suggestionsFor(factsOf(req), me(req), data, seed)).toEqual(ask);
      }
      expect(seen.size).toBeGreaterThan(15);
    }
  });

  it('gets a real answer to whatever it offers', () => {
    const vague: string[] = [];
    for (const req of all) for (let seed = 1; seed <= 6; seed++) for (const text of suggestionsFor(factsOf(req), me(req), data, seed)) {
      const p = talkWith(req, seed, engine);
      p.say('Hello!');
      const { left, ids } = p.say(text);
      if (left.state.matter === 'lost' || ids.length === 0) vague.push(text);
    }
    expect(vague).toEqual([]);
  });

  it('goes on with what was said last, and never offers the same side again', () => {
    const p = talkWith(all[0]!);
    p.say('Hello!');
    p.say('What did you do yesterday?');
    const ask = suggestionsFor(factsOf(p.req), me(p.req), data, 3);
    expect(ask.slice(0, 2)).toEqual(['Why?', 'Who was with you?']);
    for (let seed = 1; seed < 20; seed++) expect(suggestionsFor(factsOf(p.req), me(p.req), data, seed).join('|')).not.toMatch(/yesterday/i);
  });

  it('never offers a request that they would have to refuse', () => {
    const req = structuredClone(all[1]!);
    factsOf(req).skills = [{ skill: 'HUNTING', level: 30 }, { skill: 'BUILDING', level: 30 }];
    const offers = (): string => [...Array(60).keys()].flatMap((seed) => suggestionsFor(factsOf(req), me(req), data, seed + 1)).join('|');
    const asks = (act: 'HUNT' | 'BUILD'): RegExp => new RegExp(data.ways.filter((w) => data.matters.get(w.cell.split('/')[0]!)?.act?.kind === act).map((w) => w.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
    factsOf(req).lacks = [];
    expect(offers()).toMatch(asks('HUNT'));
    factsOf(req).lacks = [{ act: 'HUNT', lack: 'game' }];
    expect(offers()).not.toMatch(asks('HUNT'));
    expect(offers()).toMatch(asks('BUILD'));
  });
});
