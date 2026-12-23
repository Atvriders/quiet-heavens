import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { calendarAt, type WeatherDay } from '@qh/contracts';
import { ensureWeatherThrough, weatherDay } from '../weather/table.js';
import { createMindRequest } from '../mind/triggers.js';
import { resolvePromisesForMiracle } from './promises.js';
import { answerMatchingPrayers } from './prayers.js';

export type MiracleKind = 'rain' | 'calm' | 'heal' | 'bless_harvest';

export const MIRACLE_WITNESS_TILES = 10;

function witnesses(state: WorldState, aroundId: number | null): Human[] {
  const anchor = aroundId !== null ? state.humans.find((h) => h.id === aroundId) : undefined;
  const alive = state.humans.filter((h) => h.alive);
  if (!anchor) return alive;
  return alive.filter(
    (h) => Math.max(Math.abs(h.x - anchor.x), Math.abs(h.y - anchor.y)) <= MIRACLE_WITNESS_TILES,
  );
}

function reactToMiracle(state: WorldState, people: readonly Human[], text: string): void {
  for (const h of people) {
    createMindRequest(state, 'REACT', [h], { eventText: text, salience: 9 }, { priority: 0 });
  }
}

/**
 * C-MIRACLES: four wonders, each with a real effect on the world, a Ledger row
 * (written by the runner) and a REACT for everyone who could see it.
 */
export function performMiracle(
  state: WorldState,
  kind: MiracleKind,
  targetId: number | null,
): void {
  const dayIndex = calendarAt(state.tick).dayIndex;
  switch (kind) {
    case 'rain': {
      ensureWeatherThrough(state, dayIndex + 1);
      const tomorrow: WeatherDay = weatherDay(state, dayIndex + 1);
      tomorrow.sky = 'rain';
      tomorrow.precipMm = 15;
      tomorrow.override = 'miracle_rain';
      answerMatchingPrayers(state, 'rain', targetId);
      reactToMiracle(state, witnesses(state, targetId), 'Rain came out of a clear sky.');
      break;
    }
    case 'calm': {
      ensureWeatherThrough(state, dayIndex);
      weatherDay(state, dayIndex).sky = 'cloudy';
      weatherDay(state, dayIndex).override = 'miracle_calm';
      answerMatchingPrayers(state, 'calm', targetId);
      reactToMiracle(state, witnesses(state, targetId), 'The storm stopped as if it had been told to.');
      break;
    }
    case 'heal': {
      const target =
        (targetId !== null ? state.humans.find((h) => h.id === targetId) : undefined) ??
        state.humans.find((h) => h.alive && h.illUntilTick !== null);
      if (target) {
        target.needs.health = 100;
        target.illUntilTick = null;
        answerMatchingPrayers(state, 'heal', target.id);
        reactToMiracle(state, witnesses(state, target.id), `${target.name} was made well.`);
      }
      break;
    }
    case 'bless_harvest': {
      const peopleId =
        targetId !== null ? (state.humans.find((h) => h.id === targetId)?.peopleId ?? null) : null;
      const untilDay = dayIndex + (30 - (dayIndex % 30));
      state.harvestBlessing = { peopleId, untilDay };
      answerMatchingPrayers(state, 'bless_harvest', targetId);
      reactToMiracle(state, witnesses(state, targetId), 'The fields came in heavy this season.');
      break;
    }
  }
  resolvePromisesForMiracle(state, kind, targetId);
  emit(state, 'miracle', { kind, targetId });
}

/** C-MIRACLES: ×1.5 while a blessing runs for that person's people. */
export function harvestMultiplier(state: WorldState, h: Human): number {
  const b = state.harvestBlessing;
  if (!b) return 1;
  const dayIndex = calendarAt(state.tick).dayIndex;
  if (dayIndex > b.untilDay) return 1;
  if (b.peopleId !== null && b.peopleId !== h.peopleId) return 1;
  return 1.5;
}
