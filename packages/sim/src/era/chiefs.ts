import { Rng, TICKS_PER_YEAR } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { createStructure } from '../build/basic.js';
import { checkKingdoms, founderTomb, kingdomOf, KINGDOM_MIN_POP, mainSettlementFor } from '../groups/kingdom.js';
import { nearestLand } from './rematerialize.js';

/** C-KINGDOM-R4 §2: a chief rules about 25 years, and half of them are followed by their own child. */
export const ERA_CHILD_FOLLOWS_PER_YEAR = 0.02;

/** The dead who began this people: no parents on record, and born before it was founded. The first who heard the voice, else the first. */
function founderOf(state: WorldState, peopleId: number, foundedTick: number): Human | undefined {
  const founders = state.humans.filter(
    (h) => !h.alive && h.peopleId === peopleId && h.birthTick <= foundedTick && h.parents.every((p) => p === null),
  );
  return founders.find((h) => h.belief.heardVoice) ?? founders[0];
}

/** The nearest land beside (x, y) with nothing built on it. */
function freeLandNear(state: WorldState, x: number, y: number): [number, number] {
  const taken = new Set(state.structures.map((s) => `${s.x},${s.y}`));
  for (let r = 1; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const [lx, ly] = nearestLand(state, x + dx, y + dy);
        if (!taken.has(`${lx},${ly}`)) return [lx, ly];
      }
    }
  }
  return nearestLand(state, x, y);
}

/**
 * C-KINGDOM-R4 §2: what `years` of an era did to the houses that lead. Everyone alive before it is dead now, so:
 *  - each people's chief stands in a line, and some of the passings in that line went from parent to child;
 *  - a people of 60 or more that knows tombs has raised one for its founder;
 *  - a kingdom's crown is on the new chief, and the servitude of people long dead is over.
 * It draws from its own seeded RNG, so nothing else in the era changes.
 */
export function carryChiefs(state: WorldState, years: number): void {
  state.kingdoms = (state.kingdoms ?? []).filter((k) => state.people.some((p) => p.id === k.peopleId));
  for (const kingdom of state.kingdoms) kingdom.servantPeopleIds = [];
  for (const people of state.people) {
    people.servantToKingdomId = null;
    const living = state.humans.filter((h) => h.alive && h.peopleId === people.id);
    const chief = living.find((h) => h.roles.includes('chief') || h.roles.includes('king'));
    const kingdom = kingdomOf(state, people.id);
    if (!chief) {
      people.kingId = null;
      if (living.length === 0 && kingdom) state.kingdoms = state.kingdoms.filter((k) => k !== kingdom);
      continue;
    }
    const rng = Rng.fromSeed(state.worldSeed >>> 0, `era-chiefs|${people.id}|${state.tick}`);
    const ruled = Math.min(years, Math.floor((state.tick - people.foundedTick) / TICKS_PER_YEAR));
    for (let y = 0; y < ruled; y++) {
      if (rng.next() < ERA_CHILD_FOLLOWS_PER_YEAR) people.chiefSuccessionCount = (people.chiefSuccessionCount ?? 0) + 1;
    }
    people.lastChiefId = chief.id;
    people.kingId = kingdom ? chief.id : null;
    if (kingdom) kingdom.kingId = chief.id;

    if (living.length < KINGDOM_MIN_POP || founderTomb(state, people.id)) continue;
    if (!living.some((h) => h.knowledge.includes('TOMBS'))) continue;
    const settlement = mainSettlementFor(state, people.id);
    const founder = founderOf(state, people.id, people.foundedTick);
    if (!settlement || !founder) continue;
    const [x, y] = freeLandNear(state, settlement.x, settlement.y);
    const tomb = createStructure(state, 'tomb', x, y, null);
    tomb.progress = 100;
    tomb.builtTick = state.tick;
    tomb.data.bodyId = founder.id;
  }
  checkKingdoms(state);
}
