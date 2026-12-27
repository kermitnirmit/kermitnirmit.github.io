/**
 * Days are integers: the number of days since 1970-01-01 for a *local* calendar date.
 * Built via Date.UTC so arithmetic is plain integer math with no DST surprises.
 */
export type Day = number;
export type Bucket = 'day' | 'week' | 'month' | 'quarter' | 'year';

const MS_PER_DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export function ymdToDay(y: number, m0: number, d: number): Day {
  return Math.round(Date.UTC(y, m0, d) / MS_PER_DAY);
}

export function keyToDay(key: string): Day {
  const [y, m, d] = key.split('-').map(Number);
  return ymdToDay(y, m - 1, d);
}

export function dayToKey(day: Day): string {
  const d = dayDate(day);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isDayKey(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** A Date whose UTC fields hold the calendar date. Only read it with getUTC*. */
export function dayDate(day: Day): Date {
  return new Date(day * MS_PER_DAY);
}

export const DEFAULT_DAY_START = 3;
export const DAY_START_OPTIONS = [0, 1, 2, 3, 4, 5, 6];

// Compare local clock fields, not elapsed hours, so DST changes don't move the cutoff.
// Calendar operations such as backup filenames still use midnight.
export function today(startHour = 0, now = new Date()): Day {
  return ymdToDay(now.getFullYear(), now.getMonth(), now.getDate()) - (now.getHours() < startHour ? 1 : 0);
}

/** 0 = Sunday … 6 = Saturday */
export function weekdayOf(day: Day): number {
  return dayDate(day).getUTCDay();
}

export function startOfWeek(day: Day, firstWeekday: number): Day {
  return day - ((weekdayOf(day) - firstWeekday + 7) % 7);
}

export function startOfMonth(day: Day): Day {
  const d = dayDate(day);
  return ymdToDay(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

export function bucketStart(day: Day, bucket: Bucket, firstWeekday: number): Day {
  const d = dayDate(day);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (bucket) {
    case 'day':
      return day;
    case 'week':
      return startOfWeek(day, firstWeekday);
    case 'month':
      return ymdToDay(y, m, 1);
    case 'quarter':
      return ymdToDay(y, m - (m % 3), 1);
    case 'year':
      return ymdToDay(y, 0, 1);
  }
}

export function nextBucket(start: Day, bucket: Bucket): Day {
  const d = dayDate(start);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (bucket) {
    case 'day':
      return start + 1;
    case 'week':
      return start + 7;
    case 'month':
      return ymdToDay(y, m + 1, 1);
    case 'quarter':
      return ymdToDay(y, m + 3, 1);
    case 'year':
      return ymdToDay(y + 1, 0, 1);
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
export function fmtDay(day: Day, opts: Intl.DateTimeFormatOptions): string {
  const k = JSON.stringify(opts);
  let f = formatters.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' });
    formatters.set(k, f);
  }
  return f.format(dayDate(day));
}

/** "HH:MM" (24-hour) as the phone shows times, e.g. "9:30 PM". */
export function fmtTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Weekday bitmask (bit 0 = Sunday) as "Mon Wed Fri". */
export const fmtWeekdays = (mask: number) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].filter((_, i) => mask & (1 << i)).join(' ');
