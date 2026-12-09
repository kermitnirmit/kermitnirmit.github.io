import { describe, expect, it, vi } from 'vitest';
import { dayToKey } from './date';
import { groupDayFraction, groupScoreAt, perfectDays } from './groups';
import { computeStats } from './model';
import { ENTRY_YES, type Habit } from './types';

const T = 20000;
const habit = (p: Partial<Habit>): Habit => ({
  id: 'h', name: 'H', question: '', notes: '', color: 0, type: 'yesno', freqNum: 1, freqDen: 1, target: 1, targetType: 'atLeast',
  unit: '', tapCount: false, reminder: null, groupId: 'g', archived: false, position: 0, createdAt: dayToKey(T - 60), ...p,
});
const days = (from: number, to: number, keep: (d: number) => boolean) => {
  const e: Record<string, number> = {};
  for (let d = from; d <= to; d++) if (keep(d)) e[dayToKey(d)] = ENTRY_YES;
  return e;
};

describe('groups', () => {
  it('a weekly habit met on time does not drag the group below a perfect daily one', () => {
    const daily = computeStats(habit({ id: 'a' }), days(T - 60, T, () => true), T);
    // 3 times a week, done Mon/Wed/Fri-ish: every other day.
    const weekly = computeStats(habit({ id: 'b', freqNum: 3, freqDen: 7 }), days(T - 60, T, (d) => d % 2 === 0), T);
    const g = groupScoreAt([daily, weekly], T)!;
    expect(g).toBeGreaterThan(0.85);
  });

  it('counts a day as fully on track when the weekly habit is already covered', () => {
    const daily = computeStats(habit({ id: 'a' }), days(T - 3, T, () => true), T);
    const weekly = computeStats(habit({ id: 'b', freqNum: 1, freqDen: 7 }), days(T - 3, T - 3, () => true), T);
    expect(groupDayFraction([daily, weekly], T)).toBe(1);
    expect(perfectDays([daily, weekly], T, 4)).toBe(4);
  });

  it('ignores habits that did not exist yet', () => {
    const old = computeStats(habit({ id: 'a' }), days(T - 10, T, () => true), T);
    const fresh = computeStats(habit({ id: 'b', createdAt: dayToKey(T) }), {}, T);
    expect(groupDayFraction([old, fresh], T - 5)).toBe(1);
    expect(groupScoreAt([old, fresh], T - 5)).toBeCloseTo(groupScoreAt([old], T - 5)!);
  });

  it('drops a group link to a group that no longer exists, and keeps old backups loading', async () => {
    // The store touches the browser when it loads.
    vi.stubGlobal('window', { addEventListener() {} });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
    const { sanitizeState } = await import('./store');
    const s = sanitizeState({ habits: [{ id: 'x', name: 'X', groupId: 'gone' }] });
    expect(s.groups).toEqual([]);
    expect(s.habits[0].groupId).toBeNull();
    const t = sanitizeState({ habits: [{ id: 'x', name: 'X', groupId: 'g1' }], groups: [{ id: 'g1', name: 'Morning', routine: { time: '07:00', days: 127 } }] });
    expect(t.habits[0].groupId).toBe('g1');
    expect(t.groups[0]).toMatchObject({ name: 'Morning', autoCollapse: true, routineRemind: false, routine: { time: '07:00', days: 127 } });
  });
});
