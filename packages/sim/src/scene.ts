import { calendarAt, type ItemKind, type SceneRows } from '@qh/contracts';
import type { WorldState } from './core/state.js';
import { CROP_DAYS } from './farm/crops.js';
import type { Human } from './humans/model.js';

/** How far from its settlement's middle a building without an owner still counts as part of it. */
const VILLAGE_RADIUS = 15;

/** C-VIEW-R4: what a picture needs beyond the views. It only reads. */
export function sceneRows(state: WorldState): SceneRows {
  const peopleOf = new Map<number, number>(state.humans.map((h) => [h.id, h.peopleId]));
  const near = (x: number, y: number): number | null => {
    let best: number | null = null;
    let bestDistance = VILLAGE_RADIUS + 1;
    for (const s of state.settlements) {
      const d = Math.max(Math.abs(s.x - x), Math.abs(s.y - y));
      if (d < bestDistance) [best, bestDistance] = [s.peopleId, d];
    }
    return best;
  };
  const today = calendarAt(state.tick).dayIndex;
  const grown = (data: { plantedDay?: unknown; ripe?: unknown }): number | null => {
    if (typeof data.plantedDay !== 'number') return null;
    return data.ripe === 1 ? 100 : Math.min(90, Math.floor(((today - data.plantedDay) * 10) / CROP_DAYS) * 10);
  };
  return {
    people: state.humans.filter((h) => h.alive).map((h) => scenePerson(h)),
    peoples: state.people.map((p) => ({ id: p.id, name: p.name, hue: p.hue })),
    nodes: state.nodes.map((n) => ({ id: n.id, kind: n.kind, x: n.x, y: n.y, fill: n.qty < 1 ? 0 : n.qty <= n.max / 2 ? 1 : 2 })),
    structures: state.structures.map((s) => ({
      id: s.id,
      peopleId: peopleOf.get(s.ownerId ?? -1) ?? peopleOf.get(s.builderId ?? -1) ?? near(s.x, s.y),
      lit: s.litUntilTick !== null && s.litUntilTick > state.tick,
      builtTick: s.builtTick,
      crop: s.kind === 'field' ? grown(s.data) : null,
    })),
    herds: state.herds.map((h) => ({ id: h.id, size: h.size })),
    artifacts: state.artifacts.map((a) => ({ id: a.id, kind: a.kind, x: a.x, y: a.y, deityId: a.deityId, condition: Math.round(a.condition ?? 100) })),
    wildfires: state.fires.map((f) => ({ x: f.x, y: f.y })),
  };
}

type Person = SceneRows['people'][number];

function aimOf(h: Human): Person['aim'] {
  const t = h.action?.target;
  if (!t || t.kind === 'tile' || t.kind === 'resourceKind' || t.id === undefined) return null;
  return t.kind === 'landmark' ? { kind: t.kind, id: t.id } : { kind: t.kind, id: t.id };
}

/** What they carry most of; of two equals, what they have carried longer. */
function holdingOf(h: Human): ItemKind | null {
  let most: Human['inventory'][number] | null = null;
  for (const slot of h.inventory) if (slot.qty > (most?.qty ?? 0)) most = slot;
  return (most?.item as ItemKind | undefined) ?? null;
}

function scenePerson(h: Human): Person {
  return {
    id: h.id,
    mood: Math.round(h.mood / 10) * 10,
    parents: h.parents,
    partnerId: h.partnerId,
    householdId: h.householdId,
    carerId: h.carerId,
    target: (h.action && h.path?.at(-1)) ?? null,
    aim: aimOf(h),
    holding: holdingOf(h),
    ill: h.illUntilTick !== null,
    pregnant: h.pregnantUntilTick !== null,
    servant: (h.status ?? 'free') !== 'free',
  };
}
