import { calendarAt, type Regime } from '@qh/contracts';
import type { Sim } from '../sim.js';
import { regenerateWeatherTable } from './table.js';

/** Test hook: force a regime for `days` starting today. Exported only from @qh/sim/testing. */
export function forceWeatherRegime(sim: Sim, regime: Regime, days: number): void {
  const cal = calendarAt(sim.tick);
  sim.state.forcedRegime = { regime, untilDay: cal.dayIndex + Math.max(0, Math.floor(days)) };
  regenerateWeatherTable(sim.state);
}
