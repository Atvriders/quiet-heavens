import { describe, expect, it } from 'vitest';
import { WONDERS, WONDER_IDS, WONDER_GROUPS, WONDER_REFUSALS as why } from '@qh/contracts';
import { sections, requestFor, refusal, radius } from './wonders.js';

describe('Wonders', () => {
  it('every wonder has a card in its group', () => {
    expect(sections.map((s) => s.group)).toEqual(WONDER_GROUPS);
    expect(sections.flatMap((s) => s.ids)).toEqual(WONDER_IDS);
    for (const { group, ids } of sections) for (const id of ids) expect(WONDERS[id].group).toBe(group);
  });
  it('the reasons come in the order of the server', () => {
    const vows = { noWonders: true, worldNotPeople: true };
    expect(refusal('heal', vows, true)).toBe(why.vow_no_wonders.message);
    vows.noWonders = false;
    expect(refusal('heal', vows, true)).toBe(why.vow_world_not_people.message);
    expect(refusal('rain', vows, false)).toBeNull();
    expect(refusal('high_water', vows, true)).toBe(why.flood_running.message);
    expect(refusal('low_water', vows, false)).toBe(why.no_flood.message);
    expect(refusal('high_water', vows, false)).toBeNull();
  });
  it('the request has only the fields its wonder needs', () => {
    const choices = { targetId: 7, x: 8, y: 9, size: 'great', waitDays: 40, picture: 'peace' } as const;
    expect(requestFor('storm', choices)).toStrictEqual({ kind: 'storm' });
    expect(requestFor('rain', {})).toStrictEqual({ kind: 'rain' });
    expect(requestFor('heal', choices)).toStrictEqual({ kind: 'heal', targetId: 7 });
    expect(requestFor('shield', choices)).toStrictEqual({ kind: 'shield', targetId: 7 });
    expect(requestFor('dream', choices)).toStrictEqual({ kind: 'dream', targetId: 7, picture: 'peace' });
    expect(requestFor('quake', choices)).toStrictEqual({ kind: 'quake', x: 8, y: 9 });
    expect(requestFor('high_water', choices)).toStrictEqual({
      kind: 'high_water',
      size: 'great',
      waitDays: 40,
    });
    expect([radius('quake'), radius('plenty'), radius('spring')]).toEqual([10, 8, 1]);
  });
});
