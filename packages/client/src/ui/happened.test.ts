import { expect, test, vi } from 'vitest';
import {
  PAGE_EVENT_TYPES,
  FORETOLD,
  QUARREL_CAUSES,
  type EventOf,
  type ForetoldKind,
  type HumanView,
} from '@qh/contracts';
import { announcement, collect } from './happened.js';
import { caption } from './atlas.js';
import { subject } from '../render/director.js';
import { figure } from '../render/figures.js';
import type { Brush } from '../render/paint.js';

const name = (id: number) => (id === 1 ? 'Rowan' : 'Elm');
test('every cause of an argument and none, then peace', () => {
  const base = { seq: 1, tick: 1, a: 1, b: 2 };
  const suffix = [' about food', ' out of jealousy', ' about who does the work', ' about you', ''];
  [...QUARREL_CAUSES, undefined].forEach((cause, i) => {
    const event: EventOf<'human.argued'> = {
      ...base,
      type: 'human.argued',
      cause,
      damage: 0,
      humanId: 1,
      otherId: 2,
    };
    expect(caption(event, name)).toBe('Rowan and Elm have quarrelled' + suffix[i] + '.');
    expect(subject(event)).toEqual({ id: 1, priority: 2 });
  });
  const peace: EventOf<'relationship.reconciled'> = { ...base, type: 'relationship.reconciled', affinity: 0 };
  expect(caption(peace, name)).toBe('Rowan and Elm have made up.');
  expect(subject(peace)).toEqual({ id: 1, priority: 2 });
});
test('both endings of every announcement, named or unnamed', () => {
  for (const what of Object.keys(FORETOLD) as ForetoldKind[]) {
    for (const who of [undefined, 'Ash']) {
      const success = announcement(what, true, who, 1);
      const failed = announcement(what, false, who, 12);
      expect(success).toMatch(/, as you said\. 1 person had been told\.$/);
      expect(failed).toMatch(/\. 12 people had been told\.$/);
      expect(success + failed).not.toMatch(/[{}]|undefined/);
      if (what === 'birth') expect(failed).toContain(who ? 'Ash had no child.' : 'No child was born.');
      else if (what === 'death') expect(failed).toContain(who ? 'Ash is still alive.' : 'Nobody died.');
      else if (what === 'dry') expect(failed).toContain('It rained after all.');
      else expect(failed.toLowerCase()).toContain(FORETOLD[what].thing + ' did not come.');
    }
  }
  expect(announcement('rain', true, undefined, 12)).toBe('It rained, as you said. 12 people had been told.');
});
test('events of the same announcement make one notice even in separate frames', () => {
  const event: EventOf<'foretold.resolved'> = {
    seq: 1,
    tick: 25,
    type: 'foretold.resolved',
    what: 'storm',
    came: false,
    whoId: null,
    humanId: 1,
  };
  const start = collect([], [event], name);
  const all = collect(
    start,
    Array.from({ length: 12 }, (_, i) => ({ ...event, humanId: i + 1, seq: i + 1 })),
    name,
  );
  expect(all).toHaveLength(1);
  expect(all[0]?.text).toBe('The storm did not come. 12 people had been told.');
  expect(collect(all, [{ ...event, tick: 27, seq: 13 }], name)).toHaveLength(2);
});
test('two who argue are not drawn like two who fight', ({ onTestFinished }) => {
  vi.stubGlobal('Path2D', class {});
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  function drawing(action: HumanView['action']) {
    const strokes: unknown[] = [];
    const c = new Proxy(
      {},
      {
        get:
          (_, key) =>
          (...args: unknown[]) => {
            strokes.push([key, ...args]);
            return { addColorStop: () => {} };
          },
      },
    ) as Brush;
    for (const id of [1, 2]) {
      const h = {
        action,
        id,
        stage: 'adult',
        sex: 'M',
        roles: [],
        appearance: { skin: 1, hair: 1, hairStyle: 1, clothingHue: 50 },
      } as unknown as HumanView;
      figure(c, h, { time: 1, stride: 0, speaking: false, prayer: false });
    }
    return strokes;
  }
  expect(drawing('ARGUE')).not.toEqual(drawing('FIGHT'));
  expect(drawing('ARGUE')).not.toEqual(drawing('TALK'));
});

test('the socket carries both changes of a bond and the outcome of an announcement', () => {
  expect(PAGE_EVENT_TYPES).toEqual(
    expect.arrayContaining(['human.argued', 'relationship.reconciled', 'foretold.resolved']),
  );
});
