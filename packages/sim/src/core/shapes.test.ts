// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-GROUNDWORK §3: things of one kind are built alike.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_WORLD_CONFIG, NEEDS, SKILLS, TRAITS } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { freshSkills, freshTraits, fullNeeds } from '../humans/model.js';
import { Sim } from '../sim.js';
import { wholeAction, wholeBelief, wholeHuman, wholeNode, wholeRegard, wholeSlot, wholeStructure, wholeTie } from './shapes.js';
import type { WorldState } from './state.js';

/**
 * A village runs a quarter faster when all people, buildings, bushes, ties and regards are built alike (core/shapes.ts). Nothing breaks
 * when one of them gets a field of its own or loses one, everything only gets slower, so nobody would notice without this.
 */
const builds = (list: object[]): string[] => [...new Set(list.map((o) => Object.keys(o).join(' ')))];
const kinds = (s: WorldState): Record<string, object[]> => ({
  people: s.humans,
  'what they need': s.humans.map((h) => h.needs),
  'what they are like': s.humans.map((h) => h.traits),
  'what they can do': s.humans.map((h) => h.skills),
  'what they believe': s.humans.map((h) => h.belief),
  'what they do': s.humans.flatMap((h) => h.action ?? []),
  'what an action remembers': s.humans.flatMap((h) => (h.action?.data ? [h.action.data] : [])),
  'what they carry': s.humans.flatMap((h) => h.inventory),
  buildings: s.structures,
  'bushes, trees and fish': s.nodes,
  ties: s.ties,
  regards: s.regards,
});

describe('things of one kind are built alike', () => {
  it('while a village lives, and after it was saved and opened again', () => {
    const sim = Sim.create({ worldId: 'w_shapes000000', config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S' } });
    const [mx, my] = sim.state.map!.meadow;
    let made = 0;
    for (let i = 0; made < 14 && i < 60; i++) {
      try {
        sim.createHuman({ name: `P${String.fromCharCode(97 + made)}`, sex: made % 2 ? 'M' : 'F', ageYears: 18 + made, x: mx + (i % 6), y: my + Math.floor(i / 6), surprise: true });
        made++;
      } catch { /* water */ }
    }
    const live = (s: Sim, days: number): void => {
      for (let i = 0; i < days * 144; i++) {
        s.step(1);
        s.drainMindRequests();
      }
    };
    live(sim, 9);
    const before = kinds(sim.state);
    for (const [kind, list] of Object.entries(before)) {
      expect(list.length, kind).toBeGreaterThan(0);
      expect(builds(list), kind).toHaveLength(1);
    }
    const again = Sim.restore(sim.snapshot());
    for (const [kind, list] of Object.entries(kinds(again.state))) expect(builds(list), `${kind}, opened again`).toEqual(builds(before[kind]!));
    live(again, 2);
    for (const [kind, list] of Object.entries(kinds(again.state))) expect(builds(list), `${kind}, two days later`).toEqual(builds(before[kind]!));
  });

  it('and stand on whole tiles', () => {
    expect(wholeNode({ id: 1, kind: 'fish', x: 4, y: 9 / 3, qty: 1, max: 1 })).toMatchObject({ x: 4, y: 3 });
  });

  it('needs, traits and skills come in the order of their lists, because dice are thrown in that order', () => {
    expect(Object.keys(fullNeeds())).toEqual([...NEEDS]);
    expect(Object.keys(freshTraits())).toEqual([...TRAITS]);
    expect(Object.keys(freshSkills())).toEqual([...SKILLS]);
  });

  it('and nobody takes a field away from one of them: it is emptied with `= undefined`', () => {
    const nothing = {} as never;
    const person = { action: null, inventory: [], needs: {}, traits: {}, skills: {}, belief: {} } as never;
    const fields = new Set([wholeHuman(person), wholeBelief(nothing), wholeAction(nothing), wholeSlot(nothing), wholeStructure(nothing), wholeNode(nothing), wholeTie(nothing), wholeRegard(nothing)].flatMap((o) => Object.keys(o)));
    const root = path.resolve(import.meta.dirname, '..');
    const taken: string[] = [];
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
      readFileSync(path.join(root, file), 'utf8').split('\n').forEach((line, i) => {
        const field = /\bdelete [\w.!?[\]]*?\.(\w+);/.exec(line)?.[1];
        if (field && fields.has(field)) taken.push(`${file}:${i + 1} ${line.trim()}`);
      });
    }
    expect(taken).toEqual([]);
  });
});
