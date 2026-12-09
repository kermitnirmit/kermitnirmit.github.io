import { useEffect, useState, type CSSProperties } from 'react';
import { colorOf } from '../colors';
import type { Day } from '../date';
import { freqLabel, valueAt, type Stats } from '../model';
import { actions } from '../store';
import type { AppState } from '../types';
import { Calendar, Frequency, HistoryChart, Overview, ScoreChart, Streaks } from './charts';
import { EditHabit } from './EditHabit';
import { NumberPrompt } from './NumberPrompt';
import { IconButton, Modal } from './ui';

interface Props {
  id: string;
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
  onBack: () => void;
}

export function HabitDetail({ id, state, stats, onBack }: Props) {
  const habit = state.habits.find((h) => h.id === id);
  const s = stats.get(id);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [prompt, setPrompt] = useState<Day | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  useEffect(() => {
    if (!habit) onBack();
  }, [habit, onBack]);
  if (!habit || !s) return null;

  const color = colorOf(habit.color);
  const fw = state.settings.firstWeekday;
  const tapDay = (day: Day) => {
    if (habit.tapCount) actions.bump(habit.id, day, habit.target);
    else if (habit.type === 'number') setPrompt(day);
    else actions.cycle(habit.id, day);
  };

  return (
    <div className="screen detail" style={{ '--habit': color, '--statusbar': color } as CSSProperties}>
      <div className="safe-top" />
      <header className="detail-head">
        <div className="topbar">
          <IconButton name="back" label="Back" onClick={onBack} />
          <h1>{habit.name}</h1>
          <IconButton name="edit" label="Edit" onClick={() => setEditing(true)} />
          <IconButton name="more" label="More" onClick={() => setMenu(true)} />
        </div>
        <div className="detail-sub">
          {habit.question && <div>{habit.question}</div>}
          <div className="freq">
            {freqLabel(habit)}
            {habit.archived && ' · Archived'}
          </div>
        </div>
      </header>

      <main className="detail-body">
        {habit.notes && <p className="notes">{habit.notes}</p>}
        <Overview stats={s} color={color} />
        <ScoreChart stats={s} color={color} firstWeekday={fw} />
        <HistoryChart stats={s} color={color} firstWeekday={fw} />
        <Calendar stats={s} color={color} firstWeekday={fw} onTap={tapDay} />
        <Streaks stats={s} color={color} />
        <Frequency stats={s} color={color} firstWeekday={fw} />
      </main>

      {editing && <EditHabit habit={habit} onClose={() => setEditing(false)} />}
      {prompt !== null && <NumberPrompt habit={habit} day={prompt} current={valueAt(s, prompt)} onClose={() => setPrompt(null)} />}
      {menu && (
        <Modal onClose={() => setMenu(false)} title={habit.name}>
          <button
            className="menu-item"
            onClick={() => {
              actions.updateHabit(habit.id, { archived: !habit.archived });
              setMenu(false);
            }}
          >
            {habit.archived ? 'Unarchive' : 'Archive'}
          </button>
          <button
            className="menu-item danger"
            onClick={() => {
              if (confirm(`Delete "${habit.name}" and all its history? This cannot be undone.`)) actions.deleteHabit(habit.id);
            }}
          >
            Delete
          </button>
        </Modal>
      )}
    </div>
  );
}
