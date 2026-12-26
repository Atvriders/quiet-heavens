// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). The table of wonders is what page, server, counter and Eco mode agree on.
import { describe, expect, test } from 'vitest';
import {
  ACT_LABELS, DOOR_RULES, DOOR_RULE_LABELS, DREAMS, DREAM_PICTURES, FLOOD_SIZES, FLOOD_WAIT_DAYS, INTERVENTION_ACTS, WONDERS, WONDER_GROUPS, WONDER_IDS,
  WONDER_REFUSALS, underWater, wonderOfNoun, newsText, type SimEvent,
} from './index.js';

const defs = WONDER_IDS.map((id) => ({ id, ...WONDERS[id] }));

describe('the table of wonders', () => {
  test('23 wonders, and the four old ones keep their names, sentences and targets', () => {
    expect(WONDER_IDS).toHaveLength(23);
    expect(new Set(WONDER_IDS).size).toBe(23);
    expect(WONDERS.rain.event).toBe('Rain came out of a clear sky.');
    expect(WONDERS.calm.event).toBe('The storm stopped as if it had been told to.');
    expect(WONDERS.heal.event).toBe('{name} was made well.');
    expect(WONDERS.bless_harvest.event).toBe('The fields came in heavy this season.');
    for (const id of ['rain', 'calm', 'heal', 'bless_harvest'] as const) expect(WONDERS[id].target).toBe('anyone');
  });

  test('every button says what it does, and no two are alike', () => {
    for (const key of ['label', 'help', 'event', 'noun'] as const) expect(new Set(defs.map((d) => d[key])).size, key).toBe(23);
    for (const d of defs) {
      expect(d.help, d.id).toMatch(/^[A-Z].*\.$/);
      expect(d.event, d.id).toMatch(/^[A-Z{].*\.$/);
      expect(d.label.length, d.id).toBeLessThanOrEqual(20);
      expect(WONDER_GROUPS).toContain(d.group);
    }
  });

  test('the vow "World, not people" covers exactly the wonders on people', () => {
    expect(defs.filter((d) => d.onPeople).map((d) => d.id)).toEqual(['heal', 'bless_child', 'open_eyes', 'dream', 'shield']);
    for (const d of defs) expect(d.onPeople, d.id).toBe(d.group === 'people');
  });

  test('the page asks once more before everything that can kill or destroy', () => {
    expect(defs.filter((d) => d.harsh).map((d) => d.id)).toEqual(['storm', 'dry_spell', 'high_water', 'lightning', 'quake']);
  });

  test('the history finds a wonder again by its noun, and by the id that older worlds wrote', () => {
    for (const d of defs) expect(wonderOfNoun(d.noun)).toBe(d.id);
    expect(wonderOfNoun('bless_harvest')).toBe('bless_harvest');
    expect(wonderOfNoun('heal')).toBe('heal');
    expect(wonderOfNoun('nothing of the kind')).toBeNull();
  });

  test('the counter has a name for everything that counts', () => {
    expect(INTERVENTION_ACTS).toEqual([...WONDER_IDS, 'sign', 'herald', 'herald_idea']);
    for (const act of INTERVENTION_ACTS) expect(ACT_LABELS[act], act).toMatch(/^[A-Z]/);
  });

  test('refusals, dreams and doors are complete', () => {
    for (const [code, { status, message }] of Object.entries(WONDER_REFUSALS)) {
      expect([400, 403, 409], code).toContain(status);
      expect(message, code).toMatch(/\.$/);
    }
    for (const p of DREAM_PICTURES) expect(DREAMS[p].text.split(' ').length, p).toBeLessThanOrEqual(20);
    for (const r of DOOR_RULES) expect(DOOR_RULE_LABELS[r], r).toBeTruthy();
  });
});

describe('the great water', () => {
  test('three sizes, three waits', () => {
    expect(Object.fromEntries(Object.entries(FLOOD_SIZES).map(([size, f]) => [size, [f.share, f.riseDays, f.highDays, f.fallDays]]))).toEqual({
      shores: [0.35, 3, 6, 3], lowlands: [0.7, 4, 8, 5], great: [0.94, 5, 12, 6],
    });
    expect(FLOOD_WAIT_DAYS).toEqual([10, 40, 120]);
  });

  test('land is under water when it is not higher than the water', () => {
    expect([underWater(99, 100), underWater(100, 100), underWater(101, 100), underWater(0, -1)]).toEqual([true, true, false, false]);
  });

  test('its beginning and its end are news', () => {
    const say = (ev: Partial<SimEvent>) => newsText({ seq: 1, tick: 1, ...ev } as SimEvent, (id) => (id === 1 ? 'Ash' : 'Birch'));
    expect(say({ type: 'flood.phase', phase: 'waiting' })).toBeNull();
    expect(say({ type: 'flood.phase', phase: 'rising' })).toBe('The sea has begun to climb over the land.');
    expect(say({ type: 'flood.over', days: 21, lost: 0, aboard: 0, inside: 0, high: 9 })).toBe('The great water has gone. Nobody was lost.');
    expect(say({ type: 'flood.over', days: 21, lost: 1, aboard: 0, inside: 0, high: 9 })).toBe('The great water has gone. It took one life.');
    expect(say({ type: 'flood.over', days: 21, lost: 12, aboard: 0, inside: 0, high: 9 })).toBe('The great water has gone. It took 12 lives.');
    expect(say({ type: 'refuge.turned_away', structureId: 3, humanId: 2, ownerId: 1 })).toBe('Ash sent Birch away from the door.');
  });
});
