/** Pure scheduling logic for the reminder worker (no Cloudflare APIs, so it is unit-testable). */
import type { PushSubscriptionJSON } from './webpush';

export interface Reminder {
  /** Habit id. */
  id: string;
  name: string;
  /** Notification text under the name, e.g. the habit's question. */
  body: string;
  /** Local time, "HH:MM" (24-hour). */
  time: string;
  /** Weekdays it fires on: bit 0 = Sunday … bit 6 = Saturday. */
  days: number;
  /** Where tapping the notification goes, inside the app (e.g. "./#/group/<id>/run"). */
  url?: string;
}

export interface Device {
  sub: PushSubscriptionJSON;
  /** IANA time zone of the phone, e.g. "America/New_York". */
  tz: string;
  reminders: Reminder[];
  /** Habit id → local date (YYYY-MM-DD) it was last done. A reminder is skipped on that date. */
  done: Record<string, string>;
  /** Habit id → local date a reminder was last sent, so each fires at most once a day. */
  sent: Record<string, string>;
  updated: number;
}

/** How long after its time a reminder may still go out (covers a late or missed cron run). */
export const GRACE_MINUTES = 90;

export interface LocalTime {
  date: string;
  minutes: number;
  weekday: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function localTime(tz: string, now: Date): LocalTime {
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
  } catch {
    return localTime('UTC', now);
  }
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
    weekday: WEEKDAYS.indexOf(p.weekday),
  };
}

export const parseTime = (t: string) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Reminders that should be sent now. */
export function dueReminders(d: Device, now: Date): { local: LocalTime; due: Reminder[] } {
  const local = localTime(d.tz, now);
  const due = d.reminders.filter((r) => {
    const t = parseTime(r.time);
    if (t === null || !(r.days & (1 << local.weekday))) return false;
    const late = local.minutes - t;
    return late >= 0 && late < GRACE_MINUTES && d.done[r.id] !== local.date && d.sent[r.id] !== local.date;
  });
  return { local, due };
}
