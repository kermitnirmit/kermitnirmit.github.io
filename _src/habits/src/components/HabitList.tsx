import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { dayFill, tint } from '../cells';
import { inkOn, useColorOf } from '../colors';
import { dayDate, fmtDay, type Day } from '../date';
import { usePress, useWidth } from '../hooks';
import { C_AUTO, C_SKIP, C_YES, checkAt, currentStreak, fmtNum, freqLabel, isDone, scoreAt, valueAt, type Stats } from '../model';
import { actions } from '../store';
import type { AppState, Habit } from '../types';
import { EditHabit } from './EditHabit';
import { NumberPrompt } from './NumberPrompt';
import { SettingsSheet } from './SettingsSheet';
import { Icon, IconButton } from './ui';

interface Props {
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
}

const STRIP_DAYS = 7;
const SQUARE = 12;
const SQUARE_GAP = 3;

export function HabitList({ state, stats, today }: Props) {
  const { habits, settings } = state;
  const colorOf = useColorOf();
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [prompt, setPrompt] = useState<{ habit: Habit; day: Day } | null>(null);
  // Days back from today, so the selection follows "today" across midnight.
  const [back, setBack] = useState(0);
  const sel = today - back;
  const ref = useRef<HTMLElement>(null);
  const width = useWidth(ref);
  // Squares in each card's history strip: whatever fits beside the 52px button.
  const nSquares = Math.max(7, Math.min(42, Math.floor((width - 24 - 26 - 12 - 52 + SQUARE_GAP) / (SQUARE + SQUARE_GAP))));

  const st = (h: Habit) => stats.get(h.id)!;

  // A card you just tapped keeps its group until taps stop for a moment, so it doesn't jump
  // from To do to Done under your finger (and a quick second tap can't hit another habit).
  const [held, setHeld] = useState<ReadonlyMap<string, boolean>>(new Map());
  const holdTimer = useRef<number | undefined>(undefined);
  const hold = (h: Habit) => {
    if (!held.has(h.id)) setHeld(new Map(held).set(h.id, isDone(st(h), sel)));
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setHeld(new Map()), 1200);
  };
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);
  const doneIn = (h: Habit) => held.get(h.id) ?? isDone(st(h), sel);
  const pick = (d: Day) => {
    window.clearTimeout(holdTimer.current);
    setHeld(new Map());
    setBack(today - d);
  };

  const manualOrder = useMemo(
    () => habits.filter((h) => settings.showArchived || !h.archived).sort((a, b) => a.position - b.position),
    [habits, settings.showArchived],
  );

  const sorted = useMemo(() => {
    const list = [...manualOrder];
    switch (settings.sort) {
      case 'name':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'color':
        list.sort((a, b) => a.color - b.color);
        break;
      case 'score':
        list.sort((a, b) => scoreAt(stats.get(b.id)!, today) - scoreAt(stats.get(a.id)!, today));
        break;
    }
    return list;
  }, [manualOrder, settings.sort, stats, today]);

  const active = habits.filter((h) => !h.archived);
  const doneOn = (d: Day) => {
    const live = active.filter((h) => st(h).start <= d);
    return [live.filter((h) => isDone(st(h), d)).length, live.length] as const;
  };
  const [doneSel, totalSel] = doneOn(sel);

  const groups: { title: string; list: Habit[] }[] = reorder
    ? [{ title: '', list: manualOrder }]
    : [
        { title: 'To do', list: sorted.filter((h) => !h.archived && !doneIn(h)) },
        { title: 'Done', list: settings.hideCompleted ? [] : sorted.filter((h) => !h.archived && doneIn(h)) },
        { title: 'Archived', list: sorted.filter((h) => h.archived) },
      ];
  const orderIds = manualOrder.map((h) => h.id);

  const tap = (h: Habit, day: Day) => {
    hold(h);
    if (h.tapCount) actions.bump(h.id, day, h.target);
    else if (h.type === 'number') setPrompt({ habit: h, day });
    else actions.cycle(h.id, day);
  };

  const title = back === 0 ? 'Today' : back === 1 ? 'Yesterday' : fmtDay(sel, { weekday: 'long' });
  const d = dayDate(sel);
  const dateLine = `${fmtDay(sel, { weekday: 'short' })} ${String(d.getUTCDate()).padStart(2, '0')} ${fmtDay(sel, { month: 'short' })}`;

  return (
    <div className="screen list-screen">
      <div className="safe-top" />
      <header className="list-head">
        <div className="title-row">
          <div className="title-block">
            <h1>{reorder ? 'Reorder' : title}</h1>
            <div className="date-line">
              {dateLine}
              {totalSel > 0 && ` · ${doneSel} of ${totalSel} done`}
            </div>
          </div>
          {reorder ? (
            <button className="btn small primary" onClick={() => setReorder(false)}>
              Done
            </button>
          ) : (
            <IconButton name="more" label="Settings" className="square" onClick={() => setMenu(true)} />
          )}
        </div>
        {!reorder && active.length > 0 && (
          <div className="date-strip">
            {Array.from({ length: STRIP_DAYS }, (_, i) => {
              const day = today - STRIP_DAYS + 1 + i;
              const [done, total] = doneOn(day);
              return (
                <DateChip
                  key={day}
                  day={day}
                  frac={total ? done / total : 0}
                  selected={day === sel}
                  label={`${fmtDay(day, { weekday: 'long', month: 'long', day: 'numeric' })}: ${done} of ${total} done`}
                  onClick={() => pick(day)}
                />
              );
            })}
          </div>
        )}
      </header>

      <main className="list" ref={ref}>
        {groups.map(
          (g) =>
            g.list.length > 0 && (
              <section key={g.title} className="group">
                {g.title && <h2 className="group-title">{g.title}</h2>}
                {g.list.map((h, i) => (
                  <HabitCard
                    key={h.id}
                    stats={st(h)}
                    sel={sel}
                    today={today}
                    nSquares={nSquares}
                    color={colorOf(h.color)}
                    onTap={() => tap(h, sel)}
                    onLong={h.tapCount ? () => setPrompt({ habit: h, day: sel }) : undefined}
                    reorder={
                      reorder
                        ? {
                            up: i > 0 ? () => actions.move(h.id, -1, orderIds) : undefined,
                            down: i < g.list.length - 1 ? () => actions.move(h.id, 1, orderIds) : undefined,
                          }
                        : undefined
                    }
                  />
                ))}
              </section>
            ),
        )}

        {habits.length === 0 && (
          <div className="empty">
            <p>No habits yet.</p>
            <button className="btn primary" onClick={() => setCreating(true)}>
              Create your first habit
            </button>
          </div>
        )}
        {active.length > 0 && settings.hideCompleted && totalSel > 0 && doneSel === totalSel && !reorder && <div className="empty">All done 🎉</div>}
      </main>

      {!reorder && habits.length > 0 && (
        <button className="fab" onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} />
          New habit
        </button>
      )}

      {creating && <EditHabit onClose={() => setCreating(false)} />}
      {menu && <SettingsSheet state={state} stats={stats} today={today} onClose={() => setMenu(false)} onReorder={() => setReorder(true)} />}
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

function DateChip({ day, frac, selected, label, onClick }: { day: Day; frac: number; selected: boolean; label: string; onClick: () => void }) {
  const C = 2 * Math.PI * 18;
  return (
    <button className={`date-chip ${selected ? 'on' : ''}`} onClick={onClick} aria-label={label} aria-pressed={selected}>
      <span className="wd">{fmtDay(day, { weekday: 'short' })}</span>
      <span className="chip">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
          <circle cx="20" cy="20" r="18" className="chip-track" />
          {frac > 0 && <circle cx="20" cy="20" r="18" className="chip-ring" strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 20 20)" />}
        </svg>
        <span>{dayDate(day).getUTCDate()}</span>
      </span>
    </button>
  );
}

interface CardProps {
  stats: Stats;
  sel: Day;
  today: Day;
  nSquares: number;
  color: string;
  onTap: () => void;
  onLong?: () => void;
  reorder?: { up?: () => void; down?: () => void };
}

function HabitCard({ stats, sel, today, nSquares, color, onTap, onLong, reorder }: CardProps) {
  const h = stats.habit;
  const streak = currentStreak(stats);
  let sub = freqLabel(h);
  if (h.tapCount && !isDone(stats, sel)) {
    const left = Math.max(1, Math.round(h.target)) - (valueAt(stats, sel) ?? 0);
    sub += ` · ${fmtNum(left)} to go`;
  } else if (streak >= 2) sub += ` · ${streak}-day streak`;

  const squares = Array.from({ length: nSquares }, (_, i) => {
    const day = today - nSquares + 1 + i;
    const f = day < stats.start ? null : dayFill(stats, day);
    const style: CSSProperties = f === null ? {} : { background: color, opacity: f };
    const cls = ['sq'];
    if (f === null && day === today) style.boxShadow = `inset 0 0 0 1.5px ${color}`;
    if (day === sel && sel !== today) cls.push('sel');
    return <span key={day} className={cls.join(' ')} style={style} />;
  });

  return (
    <div className={`habit-card ${h.archived ? 'archived' : ''}`}>
      <a className="habit-main" href={`#/habit/${encodeURIComponent(h.id)}`}>
        <span className="habit-name">{h.name}</span>
        <span className="strip" role="img" aria-label={`${h.name}: last ${nSquares} days`}>
          {squares}
        </span>
        <span className="habit-sub">
          <b style={{ color }}>{Math.round(scoreAt(stats, today) * 100)}%</b> · {sub}
        </span>
      </a>
      {reorder ? (
        <div className="reorder">
          <button className="icon-btn" disabled={!reorder.up} onClick={reorder.up} aria-label={`Move ${h.name} up`}>
            <Icon name="up" />
          </button>
          <button className="icon-btn" disabled={!reorder.down} onClick={reorder.down} aria-label={`Move ${h.name} down`}>
            <Icon name="down" />
          </button>
        </div>
      ) : (
        <DayButton stats={stats} day={sel} color={color} onTap={onTap} onLong={onLong} />
      )}
    </div>
  );
}

/** The big button on each card: marks the selected day. */
function DayButton({ stats, day, color, onTap, onLong }: { stats: Stats; day: Day; color: string; onTap: () => void; onLong?: () => void }) {
  const h = stats.habit;
  const c = checkAt(stats, day);
  const press = usePress(onTap, onLong);
  const when = fmtDay(day, { weekday: 'long', month: 'short', day: 'numeric' });
  const filled: CSSProperties = { background: color, color: inkOn(color), borderColor: color };
  const tinted: CSSProperties = { background: tint(color, 0.18), color, borderColor: 'transparent' };

  if (h.tapCount) {
    const v = valueAt(stats, day) ?? 0;
    const n = Math.max(1, Math.round(h.target));
    const label = `${h.name}, ${when}: ${fmtNum(v)} of ${n}. Tap to add one${v >= n ? ' (starts over)' : ''}, hold to type a number`;
    if (c === C_YES)
      return (
        <button className="day-btn" style={filled} {...press} aria-label={label}>
          <Icon name="check" />
        </button>
      );
    return (
      <button className="day-btn" style={v > 0 ? { borderColor: color, color, background: tint(color, 0.1), borderWidth: 3 } : undefined} {...press} aria-label={label}>
        <span className="day-btn-text">
          {fmtNum(v)}/{n}
        </span>
      </button>
    );
  }

  if (h.type === 'number') {
    const v = valueAt(stats, day);
    const label = `${h.name}, ${when}: ${v === undefined ? 'nothing logged' : `${fmtNum(v)}${h.unit ? ' ' + h.unit : ''}`}. Tap to enter a value`;
    return (
      <button className="day-btn" style={v === undefined ? undefined : c === C_YES ? filled : tinted} onClick={onTap} aria-label={label}>
        {v === undefined ? <Icon name="plus" size={20} /> : <span className="day-btn-text">{fmtNum(v)}</span>}
      </button>
    );
  }

  const state = c === C_YES ? 'done' : c === C_AUTO ? 'covered by frequency' : c === C_SKIP ? 'skipped' : 'not done';
  return (
    <button
      className="day-btn"
      style={c === C_YES ? filled : c === C_AUTO ? tinted : c === C_SKIP ? { borderColor: tint(color, 0.5), color } : undefined}
      onClick={onTap}
      aria-label={`${h.name}, ${when}: ${state}. Tap to change`}
    >
      {(c === C_YES || c === C_AUTO) && <Icon name="check" />}
      {c === C_SKIP && <Icon name="skip" size={20} />}
    </button>
  );
}
