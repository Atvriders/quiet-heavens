import type { HumanView } from '@qh/contracts';
import { foot } from './camera.js';
import { clamp } from './paint.js';

import type { SceneMsg, SceneRows, SceneList } from '@qh/contracts';

function sceneMap<T extends SceneList>() {
  return new Map<number, SceneRows[T][number]>();
}
export class Scene {
  nodeRevision = 0;
  readonly people = sceneMap<'people'>();
  readonly peoples = sceneMap<'peoples'>();
  readonly structures = sceneMap<'structures'>();
  readonly nodes = sceneMap<'nodes'>();
  readonly herds = sceneMap<'herds'>();
  readonly artifacts = sceneMap<'artifacts'>();
  wildfires: SceneRows['wildfires'] = [];
  hue(id: number | null | undefined) {
    return id == null ? undefined : this.peoples.get(id)?.hue;
  }
  structureHue(id: number) {
    return this.hue(this.structures.get(id)?.peopleId) ?? 32;
  }
  merge(msg: SceneMsg) {
    if (msg.full || msg.nodes?.length || msg.removed?.nodes?.length) this.nodeRevision++;
    const patch = <T extends { id: number }>(
      items: Map<number, T>,
      rows: T[] | undefined,
      removed: number[] | undefined,
    ) => {
      if (msg.full) items.clear();
      for (const row of rows ?? []) items.set(row.id, row);
      for (const id of removed ?? []) items.delete(id);
    };
    patch(this.people, msg.people, msg.removed?.people);
    patch(this.peoples, msg.peoples, msg.removed?.peoples);
    patch(this.structures, msg.structures, msg.removed?.structures);
    patch(this.nodes, msg.nodes, msg.removed?.nodes);
    patch(this.herds, msg.herds, msg.removed?.herds);
    patch(this.artifacts, msg.artifacts, msg.removed?.artifacts);
    if (msg.full || msg.wildfires) this.wildfires = msg.wildfires ?? [];
  }
}

export interface Track {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  at: number;
  duration: number;
  facing: number;
  jump: boolean;
}

export function interpolate(track: Track, now: number, reduced = false) {
  const p = reduced ? 1 : clamp((now - track.at) / track.duration);
  const alpha = track.jump ? Math.abs(p * 2 - 1) : 1;
  const f = track.jump ? (p < 0.5 ? 0 : 1) : p;
  const x = track.fromX + (track.x - track.fromX) * f;
  const y = track.fromY + (track.y - track.fromY) * f;
  const still = track.x === track.fromX && track.y === track.fromY;
  const step = track.jump || still || p === 1 || reduced ? 0 : Math.sin(p * Math.PI * 2);
  return { x, y, alpha, step, facing: track.facing };
}

export function trackTo(
  last: Track | undefined,
  x: number,
  y: number,
  at: number,
  duration: number,
  facing: number,
): Track {
  if (last && last.x === x && last.y === y) return last;
  const from = last ? interpolate(last, at) : { x, y };
  const dx = x - from.x,
    dy = y - from.y;
  return {
    fromX: from.x,
    fromY: from.y,
    x,
    y,
    at,
    duration,
    facing: Math.abs(dx) > 0.4 ? Math.sign(dx) : (last?.facing ?? facing),
    jump: Math.hypot(dx, dy * 2) > 146,
  };
}

/** Screen-space presentation only. Everyone keeps their real tile. */
export function spread(people: HumanView[]) {
  const groups = new Map<string, HumanView[]>();
  for (const p of people)
    if (p.alive) {
      const key = p.x + ',' + p.y;
      const group = groups.get(key);
      if (group) group.push(p);
      else groups.set(key, [p]);
    }
  const result = new Map<number, { x: number; y: number; facing: number; count: number }>();
  for (const group of groups.values()) {
    group.sort((a, b) => a.id - b.id);
    const n = group.length,
      cols = Math.min(n, Math.ceil(Math.sqrt(n * 1.4))),
      rows = Math.ceil(n / cols);
    group.forEach((p, i) => {
      const [x, y] = foot(p.x, p.y);
      const row = Math.floor(i / cols),
        columns = Math.min(n - row * cols, cols);
      const offset = (i % cols) - (columns - 1) / 2;
      result.set(p.id, {
        x: x + offset * (n > 6 ? 14 : 21),
        y: y + (row - (rows - 1) / 2) * 13 + offset * 2,
        facing: offset === 0 ? (p.id % 2 ? 1 : -1) : offset > 0 ? -1 : 1,
        count: n,
      });
    });
  }
  return result;
}
