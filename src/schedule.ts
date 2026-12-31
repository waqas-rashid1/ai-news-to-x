import type { Schedule } from './config.js';
const DAY = 86400000;
export function dayNumber(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Expected YYYY-MM-DD');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date)
    throw new Error('Invalid calendar date');
  return parsed.valueOf() / DAY;
}
export function localDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function addDays(date: string, days: number): string {
  return new Date((dayNumber(date) + days) * DAY).toISOString().slice(0, 10);
}
export function localMinutes(now: Date, timezone: string): number {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  return (
    Number(p.find((v) => v.type === 'hour')?.value) * 60 +
    Number(p.find((v) => v.type === 'minute')?.value)
  );
}
export function eligible(start: string, date: string, cadence: number): boolean {
  const delta = dayNumber(date) - dayNumber(start);
  return delta >= 0 && delta % cadence === 0;
}
export function due(start: string, now: Date, schedule: Schedule, cadence: number): boolean {
  return (
    eligible(start, localDate(now, schedule.timezone), cadence) &&
    localMinutes(now, schedule.timezone) >= schedule.hour * 60 + schedule.minute
  );
}
export function nextDates(
  start: string,
  now: Date,
  schedule: Schedule,
  cadence: number,
  count = 5,
): string[] {
  const today = localDate(now, schedule.timezone);
  let first = Math.max(dayNumber(start), dayNumber(today));
  first += (cadence - ((first - dayNumber(start)) % cadence)) % cadence;
  return Array.from({ length: count }, (_, i) =>
    new Date((first + i * cadence) * DAY).toISOString().slice(0, 10),
  );
}
export function scheduleTimes(schedule: Schedule): string {
  return (schedule.hours || [schedule.hour])
    .map((h) => `${String(h).padStart(2, '0')}:${String(schedule.minute).padStart(2, '0')}`)
    .join(', ');
}
export function slotId(
  handle: string,
  date: string,
  test = false,
  schedule?: Schedule,
  now = new Date(),
): string {
  dayNumber(date);
  if (test) return `${handle}:test:${date}`;
  if (!schedule) return `${handle}:${date}`;
  if (date !== localDate(now, schedule.timezone))
    throw new Error('Slot date must be current local date');
  const hours = schedule.hours || [schedule.hour];
  const active = hours
    .filter((h) => h * 60 + schedule.minute <= localMinutes(now, schedule.timezone))
    .at(-1);
  if (active === undefined) throw new Error('No posting slot yet');
  // Keep the final daily slot compatible with legacy single-post ledgers.
  return active === hours.at(-1)
    ? `${handle}:${date}`
    : `${handle}:${date}:${String(active).padStart(2, '0')}${String(schedule.minute).padStart(2, '0')}`;
}
