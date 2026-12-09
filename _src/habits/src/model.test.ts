import { describe, expect, it } from 'vitest';
import { dayToKey, keyToDay } from './date';
import { bestStreaks, C_AUTO, C_NONE, C_YES, checkAt, computeStats, historyBuckets, scoreAt } from './model';
import { ENTRY_SKIP, ENTRY_YES, type Entries, type Habit } from './types';

const T = keyToDay('2026-12-08');
const habit = (p: Partial<Habit> = {}): Habit => ({
  id: 'h', name: 'H', question: '', notes: '', color: 0, type: 'yesno', freqNum: 1, freqDen: 1,
  target: 1, targetType: 'atLeast', unit: '', archived: false, position: 0, createdAt: dayToKey(T - 100), ...p,
});
const yes = (...offsets: number[]): Entries => Object.fromEntries(offsets.map((o) => [dayToKey(T - o), ENTRY_YES]));

describe('date', () => {
  it('round-trips keys', () => {
    expect(dayToKey(keyToDay('2024-02-29'))).toBe('2024-02-29');
    expect(keyToDay('2026-03-09') - keyToDay('2026-03-07')).toBe(2); // across US DST change
  });
});

describe('score', () => {
  const m = Math.pow(0.5, 1 / 13);
  it('daily habit: one check-in moves score by (1 - m)', () => {
    const s = computeStats(habit(), yes(0), T);
    expect(scoreAt(s, T)).toBeCloseTo(1 - m, 6);
  });
  it('perfect daily habit approaches 100%', () => {
    const s = computeStats(habit(), yes(...Array.from({ length: 100 }, (_, i) => i)), T);
    expect(scoreAt(s, T)).toBeGreaterThan(0.99);
  });
  it('skip days leave the score unchanged', () => {
    const e = { ...yes(1), [dayToKey(T)]: ENTRY_SKIP };
    const s = computeStats(habit(), e, T);
    expect(scoreAt(s, T)).toBeCloseTo(scoreAt(s, T - 1), 9);
  });
  it('weekly habit done every week stays high', () => {
    const offs = Array.from({ length: 15 }, (_, i) => i * 7);
    const s = computeStats(habit({ freqNum: 1, freqDen: 7 }), yes(...offs), T);
    expect(scoreAt(s, T)).toBeGreaterThan(0.6);
  });
  it('number habit: at-least target over a week', () => {
    const e: Entries = {};
    for (let i = 0; i < 60; i++) if (i % 7 === 0) e[dayToKey(T - i)] = 70; // 70 per week, target 50
    const s = computeStats(habit({ type: 'number', freqDen: 7, target: 50 }), e, T);
    expect(scoreAt(s, T)).toBeGreaterThan(0.4);
    expect(checkAt(s, T)).toBe(C_YES);
  });
});

describe('auto checkmarks and streaks', () => {
  it('3x/week fills the rest of the window', () => {
    const s = computeStats(habit({ freqNum: 3, freqDen: 7 }), yes(10, 9, 8), T);
    expect(checkAt(s, T - 10)).toBe(C_YES);
    expect(checkAt(s, T - 7)).toBe(C_AUTO);
    expect(checkAt(s, T - 4)).toBe(C_AUTO);
    expect(checkAt(s, T - 3)).toBe(C_NONE);
  });
  it('finds best streaks', () => {
    const s = computeStats(habit(), yes(0, 1, 2, 5, 6, 7, 8, 9), T);
    const best = bestStreaks(s);
    expect(best.map((b) => b.length)).toEqual([3, 5]); // newest first
  });
  it('history counts manual reps per week', () => {
    const s = computeStats(habit(), yes(0, 1, 2), T);
    const h = historyBuckets(s, 'week', 0);
    expect(h[h.length - 1].value).toBe(3);
  });
});
