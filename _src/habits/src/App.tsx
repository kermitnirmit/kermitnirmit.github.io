import { useCallback, useEffect, useMemo } from 'react';
import { HabitDetail } from './components/HabitDetail';
import { HabitList } from './components/HabitList';
import { hasNavigatedInApp, useHash, useToday } from './hooks';
import { computeStats, type Stats } from './model';
import { useAppState } from './store';

export default function App() {
  const state = useAppState();
  const today = useToday();
  const hash = useHash();

  const theme = state.settings.theme;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const stats = useMemo(() => {
    const m = new Map<string, Stats>();
    for (const h of state.habits) m.set(h.id, computeStats(h, state.entries[h.id], today));
    return m;
  }, [state.habits, state.entries, today]);

  const goBack = useCallback(() => {
    if (hasNavigatedInApp()) history.back();
    else location.replace('#/');
  }, []);

  const match = hash.match(/^#\/habit\/(.+)$/);
  return (
    <div className="app">
      {match ? (
        <HabitDetail id={decodeURIComponent(match[1])} state={state} stats={stats} today={today} onBack={goBack} />
      ) : (
        <HabitList state={state} stats={stats} today={today} />
      )}
    </div>
  );
}
