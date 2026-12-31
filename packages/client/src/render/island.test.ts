import { calendarAt, type HumanView, type WeatherNow } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Camera, foot, iso, motionResolution, writingRate, writingResolution } from './camera.js';
import { interpolate, Scene, spread, trackTo } from './scene.js';
import { sampler } from './paint.js';
import { sunlight } from './atmosphere.js';
import { riverBand } from './terrain.js';

describe('isometric camera', () => {
  it('keeps the same tile under the pointer across a continuous zoom and resize', () => {
    expect(iso(3, 1)).toEqual([64, 64]);
    expect(foot(3, 1)).toEqual([64, 80]);
    const camera = new Camera();
    camera.size = 128;
    camera.resize(1280, 521);
    camera.fit();
    camera.pan(39, -24);
    const p = camera.project(45, 51);
    camera.zoom(p.x, p.y, 2.5);
    for (let frame = 0; frame < 80; frame++) {
      camera.update(16, false);
      expect(camera.project(45, 51).x).toBeCloseTo(p.x, 5);
      expect(camera.project(45, 51).y).toBeCloseTo(p.y, 5);
    }
    camera.resize(1440, 673);
    camera.zoom(123, 345, 2);
    camera.update(0, true);
    for (let i = 0; i < 128; i++) {
      const { x, y } = camera.project(i, 127 - i);
      expect(camera.tile(x, y)).toEqual([i, 127 - i]);
    }
    expect(camera.tile(camera.x, camera.y - 1)).toBeNull();
  });
});

describe('crowds and movement', () => {
  it('uses distinct, stable places even when 34 people share a tile', () => {
    const humans = Array.from({ length: 34 }, (_, id) => ({ id, x: 10, y: 8, alive: true }) as HumanView);
    const positions = spread(humans);
    const anchors = new Set([...positions.values()].map(({ x, y }) => [x, y].join()));
    expect(anchors.size).toBe(34);
    expect(positions).toEqual(spread(humans.reverse()));
    expect(humans.every((h) => h.x === 10 && h.y === 8)).toBe(true);
  });
  it('resumes at the last visible position and fades large jumps in place', () => {
    const start = trackTo(undefined, 0, 0, 0, 200, 1);
    const walk = trackTo(start, 32, 16, 200, 200, -1);
    expect(interpolate(walk, 300)).toMatchObject({ x: 16, y: 8, facing: 1, alpha: 1 });
    const turn = trackTo(walk, -32, 16, 300, 200, 1);
    expect(interpolate(turn, 300)).toMatchObject({ x: 16, y: 8, facing: -1 });
    const jump = trackTo(turn, 800, 600, 500, 200, 1);
    expect(interpolate(jump, 575).x).toBe(-32);
    expect(interpolate(jump, 600).alpha).toBe(0);
    expect(interpolate(jump, 625).x).toBe(800);
    expect(interpolate(jump, 501, true)).toMatchObject({ x: 800, y: 600, alpha: 1, step: 0 });
  });
});

describe('read-only scene details', () => {
  const person = {
    id: 5,
    mood: 70,
    parents: [null, null] as [null, null],
    partnerId: null,
    householdId: null,
    carerId: null,
    target: null,
    aim: null,
    holding: null,
    ill: false,
    pregnant: false,
    servant: false,
  };
  const fire = { id: 2, peopleId: 9, lit: true, crop: null, builtTick: 0 };
  it('shows a paused first scene without waiting for delta, then replaces it on reconnect', () => {
    const scene = new Scene();
    const msg = {
      t: 'scene' as const,
      tick: 5,
      full: true,
      structures: [fire],
      herds: [{ id: 7, size: 4 }],
      peoples: [{ id: 9, hue: 163, name: 'Hill' }],
    };
    scene.merge(msg);
    expect(scene.structures.get(2)?.lit).toBe(true);
    expect(scene.herds.get(7)?.size).toBe(4);
    expect(scene.hue(9)).toBe(163);
    scene.merge({ ...msg, structures: [{ ...fire, peopleId: null }], herds: [] });
    expect(scene.herds.size).toBe(0);
    expect(scene.structures.size).toBe(1);
    expect(scene.hue(scene.structures.get(2)!.peopleId)).toBeUndefined();
    expect(scene.structureHue(2)).toEqual(scene.structureHue(85));
  });
  it('merges changes and removals, resets omitted data on reconnect', () => {
    const scene = new Scene();
    scene.merge({
      t: 'scene',
      tick: 0,
      full: true,
      people: [person],
      structures: [fire],
      wildfires: [{ x: 1, y: 1 }],
    });
    scene.merge({
      t: 'scene',
      tick: 1,
      full: false,
      people: [{ ...person, mood: 80 }],
      removed: { structures: [2] },
    });
    expect(scene.people.get(5)?.mood).toBe(80);
    expect(scene.structures.size).toBe(0);
    expect(scene.wildfires).toHaveLength(1);
    scene.merge({ t: 'scene', tick: 1, full: true, herds: [{ id: 4, size: 3 }] });
    expect(scene.people.size).toBe(0);
    expect(scene.wildfires).toEqual([]);
    expect(scene.herds.get(4)?.size).toBe(3);
  });
  it('reveals the river signature below a quarter and hides flooded fords', () => {
    expect([0.24, 0.25, 0.85, 0.86].map(riverBand)).toEqual(['dry', 'flow', 'flow', 'flood']);
  });
  it('follows the game clock and keeps scenery independent of the simulation RNG', () => {
    const light = (tick: number) => {
      const cal = calendarAt(tick);
      return sunlight(cal, { isNight: cal.isNight, day: { wind: 'W' } } as WeatherNow);
    };
    expect(light(0).warmth).toBeGreaterThan(light(36).warmth);
    expect(light(36).night).toBe(0);
    expect(light(103).night).toBe(1);
    const a = sampler(99),
      b = sampler(99);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

it('reuses moving scenery until the camera settles, even between wheel events', () => {
  const c = new Camera();
  c.size = 64;
  c.resize(1440, 900);
  c.fit();
  expect(c.moving).toBe(false);
  c.pan(60, 20);
  c.update(16, false);
  expect(c.moving).toBe(true);
  c.update(65, false);
  expect(c.moving).toBe(true);
  c.update(160, false);
  expect(c.moving).toBe(false);
  c.zoom(710, 420, 0.6);
  for (let i = 0; i < 16; i++) c.update(16, false);
  expect(c.moving).toBe(true);
  for (let i = 0; i < 70; i++) c.update(16, false);
  expect(c.moving).toBe(false);
});

it('adjusts pixel cost only on slow movement and restores the full view at rest', () => {
  expect(motionResolution(2, false, 2)).toBe(2);
  expect(motionResolution(1, true, 1)).toBe(1);
  expect(motionResolution(2, true, 1)).toBe(2);
  expect(motionResolution(2, true, 2)).toBeLessThan(2);
  expect(motionResolution(1, true, 2)).toBeGreaterThanOrEqual(0.75);
  expect(motionResolution(1, true, 2)).toBeLessThan(1);
});

it('gives a burst of keystrokes more room without throttling a slow writer', () => {
  expect(writingRate(0, undefined)).toBe(16);
  expect(writingRate(25, 0)).toBe(12);
  expect(writingRate(300, 25)).toBe(16);
});

// Found in the review of 2.2.0: on a sharp or scaled screen every picture of the map cost up to a quarter of a second while somebody wrote.
it('draws the map at ordinary sharpness while somebody writes on a slow computer with a sharp screen', () => {
  expect(writingResolution(2, true, 230)).toBe(1);
  expect(writingResolution(1.25, true, 95)).toBe(1);
  expect(writingResolution(2, false, 230)).toBe(2);
  // A computer that draws quickly keeps its sharp map, and an ordinary screen has nothing to give up.
  expect(writingResolution(2, true, 17)).toBe(2);
  expect(writingResolution(1, true, 230)).toBe(1);
});
