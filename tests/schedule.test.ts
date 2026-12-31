import { describe, it, expect } from 'vitest';
import { parseSchedule } from '../src/config.js';
import { localDate, localMinutes, eligible, due, nextDates, slotId } from '../src/schedule.js';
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
  it('supports exactly fourteen distinct slots per week with stable retry IDs', () => {
    const schedule = parseSchedule({
      on: { schedule: [{ cron: '17 8,20 * * *', timezone: 'Etc/UTC' }] },
    });
    const ids = new Set<string>();
    for (let d = 1; d <= 7; d++)
      for (const h of [8, 20]) {
        const date = `2027-01-0${d}`,
          now = new Date(`${date}T${String(h).padStart(2, '0')}:17:00Z`);
        expect(due('2027-01-01', now, schedule, 1)).toBe(true);
        const id = slotId('test_ai', date, false, schedule, now);
        ids.add(id);
        expect(slotId('test_ai', date, false, schedule, new Date(+now + 3600000))).toBe(id);
      }
    expect(ids.size).toBe(14);
    expect(slotId('test_ai', '2027-01-01', false, schedule, new Date('2027-01-01T20:17:00Z'))).toBe(
      'test_ai:2027-01-01',
    );
    expect(due('2027-01-01', new Date('2027-01-01T08:16:59Z'), schedule, 1)).toBe(false);
  });
  it('rejects duplicate, invalid or excessive hours and preserves timezone-local slots', () => {
    for (const cron of ['17 8,8 * * *', '17 24 * * *', '60 8 * * *', '17 1,2,3,4,5,6,7 * * *'])
      expect(() => parseSchedule({ on: { schedule: [{ cron }] } })).toThrow();
    const schedule = parseSchedule({
      on: { schedule: [{ cron: '17 20,8 * * *', timezone: 'Asia/Karachi' }] },
    });
    expect(schedule.hours).toEqual([8, 20]);
    expect(slotId('test_ai', '2027-01-01', false, schedule, new Date('2027-01-01T03:17:00Z'))).toBe(
      'test_ai:2027-01-01:0817',
    );
    expect(() =>
      slotId('test_ai', '2027-01-01', false, schedule, new Date('2027-01-01T19:00:00Z')),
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
