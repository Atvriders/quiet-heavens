export const TICK_MINUTES = 10;
export const TICKS_PER_HOUR = 6;
export const TICKS_PER_DAY = 144;
export const DAYS_PER_SEASON = 30;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
export const DAYS_PER_YEAR = 120;
export const TICKS_PER_YEAR = 17_280;
/** tick 0 = Year 1, Spring, Day 1, 06:00 */
export const START_MINUTE_OF_DAY = 360;
/** ticks per real second for speed index 0..5 = pause, 1x, 5x, 20x, 100x, max(cap) */
export const SPEED_TICKS_PER_SECOND = [0, 2.4, 12, 48, 240, 2400] as const;
export type SpeedIndex = 0 | 1 | 2 | 3 | 4 | 5;
export const SUNRISE_MINUTE: Record<Season, number> = { spring: 360, summer: 300, autumn: 390, winter: 450 };
export const SUNSET_MINUTE: Record<Season, number> = { spring: 1140, summer: 1260, autumn: 1110, winter: 1020 };

export interface Calendar {
  tick: number;
  dayIndex: number;
  year: number;
  season: Season;
  dayOfYear: number; // 0..119
  dayOfSeason: number; // 1..30
  minuteOfDay: number; // 0..1439
  hour: number;
  minute: number;
  isNight: boolean;
}

export function calendarAt(tick: number): Calendar {
  const total = START_MINUTE_OF_DAY + tick * TICK_MINUTES;
  const dayIndex = Math.floor(total / 1440);
  const minuteOfDay = total - dayIndex * 1440;
  const dayOfYear = dayIndex % DAYS_PER_YEAR;
  const season = SEASONS[Math.floor(dayOfYear / DAYS_PER_SEASON)]!;
  return {
    tick,
    dayIndex,
    year: Math.floor(dayIndex / DAYS_PER_YEAR) + 1,
    season,
    dayOfYear,
    dayOfSeason: (dayOfYear % DAYS_PER_SEASON) + 1,
    minuteOfDay,
    hour: Math.floor(minuteOfDay / 60),
    minute: minuteOfDay % 60,
    isNight: minuteOfDay < SUNRISE_MINUTE[season] || minuteOfDay >= SUNSET_MINUTE[season],
  };
}

/** first tick at or after the given day/minute */
export function tickAt(dayIndex: number, minuteOfDay: number): number {
  return Math.ceil((dayIndex * 1440 + minuteOfDay - START_MINUTE_OF_DAY) / TICK_MINUTES);
}

export function ageYears(birthTick: number, tick: number): number {
  return (tick - birthTick) / TICKS_PER_YEAR;
}

/** true when [prevTick, tick] crosses a midnight */
export function crossesMidnight(prevTick: number, tick: number): boolean {
  return calendarAt(prevTick).dayIndex !== calendarAt(tick).dayIndex;
}
