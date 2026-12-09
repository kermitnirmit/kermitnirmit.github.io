import { useMemo, useRef, useState } from 'react';
import { colorOf } from '../colors';
import { dayDate, fmtDay, type Day } from '../date';
import { usePress, useWidth } from '../hooks';
import { C_AUTO, C_SKIP, C_YES, checkAt, fmtNum, isDone, scoreAt, valueAt, type Stats } from '../model';
import { actions } from '../store';
import type { AppState, Habit } from '../types';
import { EditHabit } from './EditHabit';
import { NumberPrompt } from './NumberPrompt';
import { SettingsSheet } from './SettingsSheet';
import { Icon, IconButton, ScoreRing } from './ui';

interface Props {
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
}

const CELL = 44;
const MIN_NAME = 130;

export function HabitList({ state, stats, today }: Props) {
  const { habits, settings } = state;
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [prompt, setPrompt] = useState<{ habit: Habit; day: Day } | null>(null);
  const ref = useRef<HTMLElement>(null);
  const width = useWidth(ref);

  const nDays = Math.max(3, Math.min(30, Math.floor((width - 16 - MIN_NAME) / CELL)));
  const days = Array.from({ length: nDays }, (_, i) => today - nDays + 1 + i);

  const manualOrder = useMemo(
    () => habits.filter((h) => settings.showArchived || !h.archived).sort((a, b) => a.position - b.position),
    [habits, settings.showArchived],
  );

  const visible = useMemo(() => {
    const st = (h: Habit) => stats.get(h.id)!;
    let list = [...manualOrder];
    if (reorder) return list;
    if (settings.hideCompleted) list = list.filter((h) => !isDone(st(h), today));
    switch (settings.sort) {
      case 'name':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'color':
        list.sort((a, b) => a.color - b.color);
        break;
      case 'score':
        list.sort((a, b) => scoreAt(st(b), today) - scoreAt(st(a), today));
        break;
      case 'status':
        list.sort((a, b) => Number(isDone(st(a), today)) - Number(isDone(st(b), today)));
        break;
    }
    return list.sort((a, b) => Number(a.archived) - Number(b.archived));
  }, [manualOrder, reorder, settings.hideCompleted, settings.sort, stats, today]);

  const tap = (h: Habit, day: Day) => {
    if (h.tapCount) actions.bump(h.id, day, h.target);
    else if (h.type === 'number') setPrompt({ habit: h, day });
    else actions.cycle(h.id, day);
  };
  const orderIds = visible.map((h) => h.id);

  return (
    <div className="screen">
      <div className="safe-top" />
      <header className="sticky-head">
        <div className="topbar">
          <h1>Habits</h1>
          {reorder ? (
            <button className="btn small primary" onClick={() => setReorder(false)}>
              Done
            </button>
          ) : (
            <>
              <IconButton name="plus" label="Add habit" onClick={() => setCreating(true)} />
              <IconButton name="more" label="Settings" onClick={() => setMenu(true)} />
            </>
          )}
        </div>
        {!reorder && visible.length > 0 && (
          <div className="day-header">
            <div className="name-col" />
            {days.map((d) => (
              <div key={d} className={`day-cell ${d === today ? 'today' : ''}`}>
                <span>{fmtDay(d, { weekday: 'short' })}</span>
                <b>{dayDate(d).getUTCDate()}</b>
              </div>
            ))}
          </div>
        )}
      </header>

      <main className="list" ref={ref}>
        {visible.map((h, i) => {
          const s = stats.get(h.id)!;
          const color = colorOf(h.color);
          return (
            <div key={h.id} className={`habit-row ${h.archived ? 'archived' : ''}`}>
              <a className="habit-name" href={`#/habit/${encodeURIComponent(h.id)}`}>
                <ScoreRing score={scoreAt(s, today)} color={color} />
                <span style={{ color }}>{h.name}</span>
              </a>
              {reorder ? (
                <>
                  <button className="icon-btn" disabled={i === 0} onClick={() => actions.move(h.id, -1, orderIds)} aria-label="Move up">
                    <Icon name="up" />
                  </button>
                  <button
                    className="icon-btn"
                    disabled={i === visible.length - 1}
                    onClick={() => actions.move(h.id, 1, orderIds)}
                    aria-label="Move down"
                  >
                    <Icon name="down" />
                  </button>
                </>
              ) : (
                days.map((d) => (
                  <CheckCell
                    key={d}
                    stats={s}
                    day={d}
                    color={color}
                    onTap={() => tap(h, d)}
                    onLong={h.tapCount ? () => setPrompt({ habit: h, day: d }) : undefined}
                  />
                ))
              )}
            </div>
          );
        })}

        {habits.length === 0 && (
          <div className="empty">
            <p>No habits yet.</p>
            <button className="btn primary" onClick={() => setCreating(true)}>
              Create your first habit
            </button>
          </div>
        )}
        {habits.length > 0 && visible.length === 0 && (
          <div className="empty">
            <p>{settings.hideCompleted ? 'All done for today 🎉' : 'Nothing to show.'}</p>
          </div>
        )}
      </main>

      {creating && <EditHabit onClose={() => setCreating(false)} />}
      {menu && <SettingsSheet state={state} onClose={() => setMenu(false)} onReorder={() => setReorder(true)} />}
      {prompt && (
        <NumberPrompt
          habit={prompt.habit}
          day={prompt.day}
          current={valueAt(stats.get(prompt.habit.id)!, prompt.day)}
          onClose={() => setPrompt(null)}
        />
      )}
    </div>
  );
}

interface CellProps {
  stats: Stats;
  day: Day;
  color: string;
  onTap: () => void;
  onLong?: () => void;
}

function CheckCell({ stats, day, color, onTap, onLong }: CellProps) {
  const h = stats.habit;
  const c = checkAt(stats, day);
  const press = usePress(onTap, onLong);
  const label = fmtDay(day, { weekday: 'long', month: 'short', day: 'numeric' });
  if (h.tapCount) {
    const v = valueAt(stats, day) ?? 0;
    const n = Math.max(1, Math.round(h.target));
    return (
      <button className="cell" {...press} aria-label={`${label}: ${fmtNum(v)} of ${n}`}>
        {c === C_YES ? <Icon name="check" style={{ color }} /> : <Tally value={v} target={n} color={color} />}
      </button>
    );
  }
  if (h.type === 'number') {
    const v = valueAt(stats, day);
    return (
      <button className="cell num" onClick={onTap} aria-label={`${label}: ${v ?? 'no value'}`} style={c === C_YES ? { color } : undefined}>
        <b className={v === undefined ? 'dim' : ''}>{fmtNum(v ?? 0)}</b>
        {h.unit && <small>{h.unit}</small>}
      </button>
    );
  }
  const state = c === C_YES ? 'done' : c === C_AUTO ? 'covered by frequency' : c === C_SKIP ? 'skipped' : 'not done';
  return (
    <button className="cell" onClick={onTap} aria-label={`${label}: ${state}`}>
      {c === C_YES && <Icon name="check" style={{ color }} />}
      {c === C_AUTO && <Icon name="check" style={{ color, opacity: 0.4 }} />}
      {c === C_SKIP && <Icon name="skip" size={18} style={{ color, opacity: 0.75 }} />}
      {c !== C_YES && c !== C_AUTO && c !== C_SKIP && <Icon name="x" size={16} className="dim" />}
    </button>
  );
}

/** Progress toward a times-a-day target: dots for small targets, "2/6" for larger ones. */
function Tally({ value, target, color }: { value: number; target: number; color: string }) {
  if (target > 4) {
    return (
      <span className="tally-text" style={value > 0 ? { color } : undefined}>
        {fmtNum(value)}/{target}
      </span>
    );
  }
  return (
    <span className="tally">
      {Array.from({ length: target }, (_, i) => (
        <i key={i} style={i < value ? { background: color, borderColor: color } : undefined} />
      ))}
    </span>
  );
}
