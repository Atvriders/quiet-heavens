import type { HumanView } from '@qh/contracts';
import { foot } from './camera.js';
import { clamp } from './paint.js';

// Optional picture-only information. Keep this seam local until the new
// server contract is tagged. No inferred fire, mood or population.
interface PersonDetails {
  id: number;
  mood?: number;
  ill?: boolean;
  holding?: string | null;
}
interface StructureDetails {
  id: number;
  peopleId: number;
  lit: boolean;
}
interface Site {
  id: number;
  kind: string;
  x: number;
  y: number;
}
export interface SceneMessage {
  full: boolean;
  peoples?: { id: number; hue: number }[];
  people?: PersonDetails[];
  structures?: StructureDetails[];
  herds?: { id: number; size: number }[];
  nodes?: Site[];
  artifacts?: (Site & { condition: number })[];
  wildfires?: { x: number; y: number }[];
  removed?: Partial<Record<'people' | 'peoples' | 'structures' | 'herds' | 'nodes' | 'artifacts', number[]>>;
}
export class Scene {
  people = new Map<number, PersonDetails>();
  peoples = new Map<number, { id: number; hue: number }>();
  structures = new Map<number, StructureDetails>();
  nodes = new Map<number, Site>();
  herds = new Map<number, { id: number; size: number }>();
  artifacts = new Map<number, Site & { condition: number }>();
  wildfires: { x: number; y: number }[] = [];
  merge(msg: SceneMessage) {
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
