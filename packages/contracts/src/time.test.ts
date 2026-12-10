import { describe, expect, it } from 'vitest';
import {
  DAYS_PER_YEAR,
  TICKS_PER_DAY,
  TICKS_PER_YEAR,
  calendarAt,
  crossesMidnight,
  tickAt,
} from './time.js';

describe('time', () => {
  it('calendarAt(0) is Year 1 spring day 1 at 06:00, not night', () => {
    const c = calendarAt(0);
    expect(c).toMatchObject({ year: 1, season: 'spring', dayOfSeason: 1, hour: 6, minute: 0, isNight: false, dayIndex: 0 });
  });

  it('calendarAt(108) is dayIndex 1 at midnight, night', () => {
    const c = calendarAt(108);
    expect(c.dayIndex).toBe(1);
    expect(c.hour).toBe(0);
    expect(c.isNight).toBe(true);
  });

  it('calendarAt(17280).year === 2', () => {
    expect(calendarAt(17280).year).toBe(2);
  });

  it('crossesMidnight detects the boundary exactly once', () => {
    expect(crossesMidnight(107, 108)).toBe(true);
    expect(crossesMidnight(108, 109)).toBe(false);
  });

  it('tickAt(1, 0) === 108', () => {
    expect(tickAt(1, 0)).toBe(108);
  });

  it('TICKS_PER_YEAR === TICKS_PER_DAY * DAYS_PER_YEAR', () => {
    expect(TICKS_PER_YEAR).toBe(TICKS_PER_DAY * DAYS_PER_YEAR);
  });
});
