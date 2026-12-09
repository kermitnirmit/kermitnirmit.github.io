import { useEffect, useState, type CSSProperties } from 'react';
import { inkOn, useColorOf } from '../colors';
import type { Day } from '../date';
import { currentStreak, fmtNum, freqLabel, scoreAt, totalReps, valueAt, type Stats } from '../model';
import { actions } from '../store';
import type { AppState } from '../types';
import { Frequency, History, ScoreChart, Streaks, Totals } from './charts';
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

const fmtTime = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};
const fmtDays = (mask: number) =>
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].filter((_, i) => mask & (1 << i)).join(' ');

/** "Up 4% this month, 31% this year. 152 check-ins, and a 12-day streak going." */
function summary(s: Stats) {
  const t = s.today;
  const now = scoreAt(s, t);
  const change = (days: number) => Math.round((now - scoreAt(s, t - days)) * 100);
  const m = change(30);
  const y = change(365);
  const word = (v: number) => (v > 0 ? 'Up' : v < 0 ? 'Down' : 'Flat');
  const h = s.habit;
  const total = totalReps(s);
  const totalText =
    h.type === 'number' && !h.tapCount
      ? `${fmtNum(total)}${h.unit ? ' ' + h.unit : ''} logged`
      : `${fmtNum(total)} ${h.tapCount ? (total === 1 ? 'time' : 'times') : total === 1 ? 'check-in' : 'check-ins'}`;
  const streak = currentStreak(s);
  return { m, y, word, totalText, streak };
}

export function HabitDetail({ id, state, stats, onBack }: Props) {
  const habit = state.habits.find((h) => h.id === id);
  const s = stats.get(id);
  const colorOf = useColorOf();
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
  const score = Math.round(scoreAt(s, s.today) * 100);
  const sum = summary(s);

  return (
    <div className="screen detail" style={{ '--habit': color, '--on-habit': inkOn(color) } as CSSProperties}>
      <div className="safe-top" />
      <header className="detail-head">
        <IconButton name="back" label="Back" className="square" onClick={onBack} />
        <span className="spacer" />
        <IconButton name="edit" label="Edit" className="square" onClick={() => setEditing(true)} />
        <IconButton name="more" label="More" className="square" onClick={() => setMenu(true)} />
      </header>

      <main className="detail-body">
        <section className="hero">
          <h1 className="hero-name">
            {habit.name} <span>· {freqLabel(habit)}</span>
          </h1>
          {(habit.question || habit.reminder) && (
            <div className="hero-q">
              {habit.question}
              {habit.question && habit.reminder && ' · '}
              {habit.reminder && `Reminder ${fmtTime(habit.reminder.time)}${habit.reminder.days === 127 ? '' : `, ${fmtDays(habit.reminder.days)}`}`}
            </div>
          )}
          <div className="hero-score" aria-label={`Score ${score}%`}>
            {score}
            <span>%</span>
          </div>
          <p className="hero-sum">
            {sum.word(sum.m)} <b>{Math.abs(sum.m)}%</b> this month, {sum.word(sum.y) === sum.word(sum.m) ? '' : sum.word(sum.y).toLowerCase() + ' '}
            <b>{Math.abs(sum.y)}%</b> this year. <b>{sum.totalText}</b>
            {sum.streak > 0 ? (
              <>
                , and a <b style={{ color }}>{sum.streak}-day streak</b> going.
              </>
            ) : (
              '.'
            )}
            {habit.archived && ' Archived.'}
          </p>
          {habit.notes && <p className="notes">{habit.notes}</p>}
        </section>

        <ScoreChart stats={s} color={color} firstWeekday={fw} />
        <History stats={s} color={color} firstWeekday={fw} onTap={tapDay} />
        <Streaks stats={s} color={color} />
        <Totals stats={s} color={color} firstWeekday={fw} />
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
