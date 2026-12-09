import { useCallback, useEffect, useMemo } from 'react';
import { HabitDetail } from './components/HabitDetail';
import { HabitList } from './components/HabitList';
import { DarkContext } from './colors';
import { hasNavigatedInApp, useDark, useHash, useToday } from './hooks';
import { computeStats, type Stats } from './model';
import { autoBackup } from './backup';
import { syncPush } from './push';
import { useAppState } from './store';

export default function App() {
  const state = useAppState();
  const today = useToday();
  const hash = useHash();

  const theme = state.settings.theme;
  const dark = useDark(theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d0e12' : '#f4f4f0');
  }, [theme, dark]);

  const stats = useMemo(() => {
    const m = new Map<string, Stats>();
    for (const h of state.habits) m.set(h.id, computeStats(h, state.entries[h.id], today));
    return m;
  }, [state.habits, state.entries, today]);

  // Keep the reminder service up to date (which habits have reminders, which are done today).
  useEffect(() => {
    syncPush({ state, stats, today });
  }, [state, stats, today]);

  // Encrypted backup whenever something changed (throttled inside).
  useEffect(() => {
    autoBackup(state);
  }, [state]);

  const goBack = useCallback(() => {
    if (hasNavigatedInApp()) history.back();
    else location.replace('#/');
  }, []);

  const match = hash.match(/^#\/habit\/(.+)$/);
  return (
    <DarkContext.Provider value={dark}>
    <div className="app">
      {match ? (
        <HabitDetail id={decodeURIComponent(match[1])} state={state} stats={stats} today={today} onBack={goBack} />
      ) : (
        <HabitList state={state} stats={stats} today={today} />
      )}
    </div>
    </DarkContext.Provider>
  );
}
