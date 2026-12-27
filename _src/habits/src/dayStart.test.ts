import { describe, expect, it, vi } from 'vitest';
import { dayToKey, today } from './date';

describe('habit day', () => {
  it('defaults existing users to 3 AM without moving saved entries', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn() });
    vi.stubGlobal('localStorage', { getItem: () => null });
    const { sanitizeState } = await import('./store');
    vi.unstubAllGlobals();
    const entries = { h: { '2026-01-01': 2 } };
    const raw = { habits: [{ id: 'h' }], entries };
    const state = sanitizeState(raw);
    expect(state.settings.dayStart).toBe(3);
    expect(state.entries).toEqual(entries);
    expect(sanitizeState({ ...raw, settings: { dayStart: 0 } }).settings.dayStart).toBe(0);
    expect(sanitizeState({ ...raw, settings: { dayStart: 25 } }).settings.dayStart).toBe(3);
  });

  it('uses local calendar boundaries including New Year and daylight saving transitions', () => {
    const late = new Date(2027, 0, 1, 2, 59, 59, 999);
    expect(dayToKey(today(3, late))).toBe('2026-12-31');
    expect(dayToKey(today(0, late))).toBe('2027-01-01');
    expect(dayToKey(today(3, new Date(2026, 2, 8, 3)))).toBe('2026-03-08');
    expect(dayToKey(today(3, new Date(2026, 10, 1, 2, 30)))).toBe('2026-10-31');
    expect(dayToKey(today(5, new Date(2026, 2, 8, 4, 59)))).toBe('2026-03-07');
  });
});
