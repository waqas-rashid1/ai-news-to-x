import { describe, it, expect } from 'vitest';
import { parseSchedule } from '../src/config.js';
import { localDate, localMinutes, eligible, due, nextDates } from '../src/schedule.js';
const utc = { timezone: 'Etc/UTC', hour: 15, minute: 17 };
describe('schedule', () => {
  it('uses one source of truth for cron and timezone', () => {
    expect(
      parseSchedule({ on: { schedule: [{ cron: '17 15 * * *', timezone: 'Asia/Karachi' }] } }),
    ).toEqual({ ...utc, timezone: 'Asia/Karachi' });
    expect(() => parseSchedule({ on: { schedule: [{ cron: '*/5 * * * *' }] } })).toThrow();
    expect(() =>
      parseSchedule({ on: { schedule: [{ cron: '17 15 * * *', timezone: 'invalid-zone' }] } }),
    ).toThrow();
  });
  it('handles local midnight and month boundaries', () => {
    expect(localDate(new Date('2026-12-31T20:00:00Z'), 'Asia/Karachi')).toBe('2027-01-01');
    expect(eligible('2026-12-31', '2027-01-02', 2)).toBe(true);
    expect(eligible('2026-12-31', '2027-01-01', 2)).toBe(false);
  });
  it('handles DST without posting twice on a repeated local date', () => {
    expect(localMinutes(new Date('2026-11-01T05:30:00Z'), 'America/New_York')).toBe(90);
    expect(localMinutes(new Date('2026-11-01T06:30:00Z'), 'America/New_York')).toBe(90);
    expect(localMinutes(new Date('2026-03-08T07:00:00Z'), 'America/New_York')).toBe(180);
  });
  it('does not replay yesterday and respects earliest local time', () => {
    expect(due('2026-12-25', new Date('2026-12-26T16:00:00Z'), utc, 2)).toBe(false);
    expect(due('2026-12-25', new Date('2026-12-27T15:16:00Z'), utc, 2)).toBe(false);
    expect(due('2026-12-25', new Date('2026-12-27T15:18:00Z'), utc, 2)).toBe(true);
    expect(nextDates('2026-12-25', new Date('2026-12-26T00:00:00Z'), utc, 2, 3)).toEqual([
      '2026-12-27',
      '2026-12-29',
      '2026-12-31',
    ]);
  });
});
