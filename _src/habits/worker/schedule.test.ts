import { describe, expect, it } from 'vitest';
import { dueReminders, localTime, type Device } from './schedule';

const device = (over: Partial<Device> = {}): Device => ({
  sub: { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'a', auth: 'b' } },
  tz: 'America/New_York',
  reminders: [{ id: 'h1', name: 'Meditate', body: '', time: '08:00', days: 127 }],
  done: {},
  sent: {},
  updated: 0,
  ...over,
});

// 2026-12-09 13:05 UTC = 08:05 in New York (EST, UTC-5), a Wednesday.
const at0805 = new Date('2026-12-09T13:05:00Z');

describe('reminder schedule', () => {
  it('reads local time in the phone time zone', () => {
    expect(localTime('America/New_York', at0805)).toEqual({ date: '2026-12-09', minutes: 8 * 60 + 5, weekday: 3 });
    expect(localTime('Not/AZone', at0805).date).toBe('2026-12-09'); // falls back to UTC
  });

  it('fires once its time has passed, within the grace window', () => {
    expect(dueReminders(device(), at0805).due.map((r) => r.id)).toEqual(['h1']);
    expect(dueReminders(device(), new Date('2026-12-09T12:55:00Z')).due).toEqual([]); // 07:55: too early
    expect(dueReminders(device(), new Date('2026-12-09T14:45:00Z')).due).toEqual([]); // 09:45: too late
  });

  it('skips habits already done or already reminded today', () => {
    expect(dueReminders(device({ done: { h1: '2026-12-09' } }), at0805).due).toEqual([]);
    expect(dueReminders(device({ sent: { h1: '2026-12-09' } }), at0805).due).toEqual([]);
    expect(dueReminders(device({ done: { h1: '2026-12-08' } }), at0805).due).toHaveLength(1);
  });

  it('respects the weekday mask', () => {
    const weekendsOnly = device({ reminders: [{ id: 'h1', name: 'x', body: '', time: '08:00', days: 0b1000001 }] });
    expect(dueReminders(weekendsOnly, at0805).due).toEqual([]);
  });
});
