import {
  GREAT_WATER_CHOICES,
  Rng,
  TICKS_PER_DAY,
  calendarAt,
  type GreatWaterChoice,
  type MindRequest,
} from '@qh/contracts';
import type { StructureState } from '../build/basic.js';
import type { WorldState } from '../core/state.js';
import { ageOf, type Human } from '../humans/model.js';
import { createMindRequest } from '../mind/triggers.js';
import { refugeOf, villageOf, type RefugeInfo } from './village.js';

const OPTION_LABELS: Record<GreatWaterChoice, string> = {
  build_ship: 'build a ship',
  build_house: 'build a high house',
  carry_up: 'carry food up',
  stay: 'stay',
};

const BASE_WEIGHTS: Record<GreatWaterChoice, number> = {
  build_ship: 3,
  build_house: 3,
  carry_up: 2,
  stay: 0,
};

function daysLeft(state: WorldState): number {
  const f = state.flood;
  if (!f) return 0;
  return Math.max(0, Math.ceil((f.riseTick - state.tick) / TICKS_PER_DAY));
}

function nearVillage(
  s: StructureState,
  settlement: { x: number; y: number },
  refuge: RefugeInfo | null,
  people: readonly Human[],
): boolean {
  if (Math.max(Math.abs(s.x - settlement.x), Math.abs(s.y - settlement.y)) <= 8) return true;
  if (refuge && Math.max(Math.abs(s.x - refuge.x), Math.abs(s.y - refuge.y)) <= 8) return true;
  const ids = new Set(people.map((p) => p.id));
  return (s.builderId !== null && ids.has(s.builderId)) || (s.ownerId !== null && ids.has(s.ownerId));
}

/** C-REFUGE §2: what a person may choose now, and with what chances. */
export function choicesFor(state: WorldState, h: Human): { options: GreatWaterChoice[]; chances: Record<string, number> } {
  const fallback = { options: ['stay'] as GreatWaterChoice[], chances: { stay: 1 } };
  const f = state.flood;
  if (!f) return fallback;
  const sure = f.warned?.[h.id]?.sure ?? 0;
  const village = villageOf(state, h);
  if (!village) return fallback;
  const refuge = refugeOf(state, village.settlement);
  const days = daysLeft(state);
  const knowsBoth = village.people.some((p) => p.knowledge.includes('CARVING') && p.knowledge.includes('RAFT'));
  const knowsHut = village.people.some((p) => p.knowledge.includes('HUT'));
  const ships = state.structures.filter(
    (s) => s.kind === 'ship' && s.data.great === 1 && nearVillage(s, village.settlement, refuge, village.people),
  );
  const begunShip = ships.some((s) => s.builtTick === null);
  const finishedShip = ships.some((s) => s.builtTick !== null);
  const houses = state.structures.filter(
    (s) => s.kind === 'high_house' && nearVillage(s, village.settlement, refuge, village.people),
  );
  const begunHouse = houses.some((s) => s.builtTick === null);
  const finishedHouse = houses.some((s) => s.builtTick !== null);
  const ship = begunShip || (!finishedShip && days >= (knowsBoth ? 20 : 30));
  const house = refuge !== null && (begunHouse || (!finishedHouse && days >= (knowsHut ? 8 : 14)));
  const carry = refuge !== null && days >= 2;
  const options: GreatWaterChoice[] = [];
  if (ship) options.push('build_ship');
  if (house) options.push('build_house');
  if (carry) options.push('carry_up');
  options.push('stay');
  const others = options.filter((o) => o !== 'stay');
  if (others.length === 0) return { options: ['stay'], chances: { stay: 1 } };
  const weights: Record<string, number> = { ...BASE_WEIGHTS };
  if (begunShip) weights.build_ship! *= 3;
  if (begunHouse) weights.build_house! *= 3;
  const stay = Math.max(0.05, 1 - sure);
  const rest = Math.max(0, 1 - stay);
  const total = others.reduce((n, o) => n + (weights[o] ?? 0), 0);
  const chances: Record<string, number> = { stay };
  for (const o of others) chances[o] = total > 0 ? (rest * (weights[o] ?? 0)) / total : 0;
  return { options, chances };
}

function rollChoice(state: WorldState, options: readonly GreatWaterChoice[], chances: Record<string, number>): GreatWaterChoice {
  const rng = new Rng([...(state.rng.social ?? [1, 2, 3, 4])] as [number, number, number, number]);
  const roll = rng.next();
  state.rng.social = rng.s;
  let sum = 0;
  for (const option of options) {
    sum += Math.max(0, chances[option] ?? 0);
    if (roll < sum) return option;
  }
  return options[options.length - 1] ?? 'stay';
}

function setChoice(state: WorldState, h: Human, choice: GreatWaterChoice): void {
  const f = state.flood;
  const entry = f?.warned?.[h.id];
  if (!f || !entry) return;
  entry.choice = choice;
  entry.decidedSure = entry.sure;
  if (f.decisionPending) delete f.decisionPending[h.id];
}

/** C-REFUGE §2: write a decision; an impossible one becomes carry_up, or stay without a refuge. */
export function resolveGreatWater(state: WorldState, h: Human, choice: string): GreatWaterChoice | null {
  const f = state.flood;
  const entry = f?.warned?.[h.id];
  if (!f || !entry) return null;
  const current = choicesFor(state, h);
  const wanted = (GREAT_WATER_CHOICES as readonly string[]).includes(choice)
    ? (choice as GreatWaterChoice)
    : 'stay';
  let final: GreatWaterChoice;
  if (current.options.includes(wanted)) final = wanted;
  else if (wanted !== 'stay') {
    const village = villageOf(state, h);
    const refuge = village ? refugeOf(state, village.settlement) : null;
    final = refuge ? 'carry_up' : 'stay';
  } else final = 'stay';
  setChoice(state, h, final);
  return final;
}

function warningText(state: WorldState, h: Human): string {
  const entry = state.flood?.warned?.[h.id];
  if (!entry) return 'The sea is climbing over the land.';
  if (entry.by === 'voice') return 'The voice said that the sea will climb over the land.';
  if (entry.by === 'dream') return 'You dreamed that the sea came up past the houses.';
  if (entry.by === 'person') {
    const from = entry.fromId !== null ? state.humans.find((o) => o.id === entry.fromId) : undefined;
    return `${from?.name ?? 'Somebody'} says that the sea will climb over the land.`;
  }
  return 'The sea is climbing over the land.';
}

function askDecision(state: WorldState, h: Human): MindRequest {
  const f = state.flood!;
  const choices = choicesFor(state, h);
  const days = daysLeft(state);
  const deadlineTick = state.tick + TICKS_PER_DAY;
  const request = createMindRequest(
    state,
    'DECIDE',
    [h],
    {
      decision: 'great_water',
      questionText: `${warningText(state, h)} ${days === 0 ? 'The water is coming now.' : days === 1 ? 'The water comes tomorrow.' : `The water comes in ${days} days.`} What will you do?`,
      options: choices.options.map((id) => ({ id, label: OPTION_LABELS[id] })),
      chances: choices.chances,
      days,
      deadlineTick,
    },
    { priority: 1 },
  );
  f.decisionAsks!.count += 1;
  (f.decisionPending ??= {})[h.id] = {
    requestId: request.id,
    deadlineTick,
    chances: { ...choices.chances },
  };
  return request;
}

/** Roll any unanswered decision whose deadline has passed. */
export function rollExpiredGreatWater(state: WorldState): void {
  const f = state.flood;
  if (!f?.decisionPending) return;
  for (const [idText, pending] of Object.entries(f.decisionPending)) {
    if (state.tick <= pending.deadlineTick) continue;
    const id = Number(idText);
    const h = state.humans.find((o) => o.id === id && o.alive);
    delete f.decisionPending[id];
    const entry = f.warned?.[id];
    if (!h || !entry) continue;
    if (entry.choice !== null) {
      // Asked again and no answer: what they decided stands, and they are not asked the same every day.
      entry.decidedSure = entry.sure;
      continue;
    }
    const options = GREAT_WATER_CHOICES.filter((o) => pending.chances[o] !== undefined) as GreatWaterChoice[];
    setChoice(state, h, rollChoice(state, options.length > 0 ? options : ['stay'], pending.chances));
  }
}

/** C-REFUGE §2: an expired unanswered request is rolled by its chances. */
export function expireGreatWaterRequest(state: WorldState, req: MindRequest): void {
  if (req.kind !== 'DECIDE' || req.payload.decision !== 'great_water') return;
  const id = req.subjects[0];
  if (id === undefined) return;
  const f = state.flood;
  const entry = f?.warned?.[id];
  if (!f || !entry) return;
  const pending = f.decisionPending?.[id];
  if (pending) {
    delete f.decisionPending![id];
    if (entry.choice !== null) {
      entry.decidedSure = entry.sure;
      return;
    }
    const options = GREAT_WATER_CHOICES.filter((o) => pending.chances[o] !== undefined) as GreatWaterChoice[];
    entry.choice = rollChoice(state, options.length > 0 ? options : ['stay'], pending.chances);
    entry.decidedSure = entry.sure;
    return;
  }
  if (entry.choice !== null) return;
  const h = state.humans.find((o) => o.id === id && o.alive);
  if (!h) return;
  const choices = choicesFor(state, h);
  setChoice(state, h, rollChoice(state, choices.options, choices.chances));
}

/** C-REFUGE §2: hourly between 06:00 and 20:00 until the water is highest. */
export function greatWaterHourly(state: WorldState): void {
  const f = state.flood;
  if (!f) return;
  rollExpiredGreatWater(state);
  const hour = calendarAt(state.tick).hour;
  if (hour < 6 || hour >= 20 || state.tick >= f.highTick) return;
  const day = calendarAt(state.tick).dayIndex;
  if (!f.decisionAsks || f.decisionAsks.day !== day) f.decisionAsks = { day, count: 0 };
  const warned = f.warned ?? {};
  const candidates = state.humans
    .filter((h) => {
      if (!h.alive || ageOf(h, state.tick) < 16) return false;
      const entry = warned[h.id];
      if (!entry) return false;
      if (f.decisionPending?.[h.id]) return false;
      if (entry.choice === null) return true;
      return entry.decidedSure !== undefined && entry.sure - entry.decidedSure >= 0.2 - 1e-9;
    })
    .sort((a, b) => warned[b.id]!.sure - warned[a.id]!.sure || a.id - b.id);
  for (const h of candidates) {
    const choices = choicesFor(state, h);
    const others = choices.options.filter((o) => o !== 'stay');
    if (others.length === 0) {
      // Nothing is left to decide. What they decided before stands: whoever built the ship has not done nothing.
      setChoice(state, h, warned[h.id]!.choice ?? 'stay');
      continue;
    }
    if (f.decisionAsks.count < 12) {
      askDecision(state, h);
    } else {
      setChoice(state, h, rollChoice(state, choices.options, choices.chances));
    }
  }
}
