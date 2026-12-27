import { Waves } from './Waves';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { dayFill, tint } from '../cells';
import { inkOn, useColorOf } from '../colors';
import { dayDate, dayToKey, fmtDay, fmtTime, weekdayOf, type Day } from '../date';
import { usePress, useWidth } from '../hooks';
import { C_AUTO, C_SKIP, C_YES, checkAt, currentStreak, fmtNum, freqLabel, isDone, scoreAt, valueAt, type Stats } from '../model';
import { actions } from '../store';
import { sortedGroups } from '../groups';
import type { AppState, Group, Habit } from '../types';
import { EditHabit } from './EditHabit';
import { NumberPrompt } from './NumberPrompt';
import { SettingsSheet } from './SettingsSheet';
import { Icon, IconButton, ScrollEnd } from './ui';

interface Props {
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
}

const SQUARE = 12;
const SQUARE_GAP = 3;
/** How far back the date strip can be swiped. */
const MAX_STRIP_DAYS = 400;

interface Section {
  key: string;
  group: Group | null;
  title: string;
  list: Habit[];
  /** Everything in the section, for the header's count (ignores "hide completed"). */
  all: Habit[];
  collapsible: boolean;
}

/** Groups you folded or unfolded by hand, per day. Anything else follows the group's own setting. */
const COLLAPSE_KEY = 'habits/ui/collapsed';
function useCollapseOverrides(dayKey: string) {
  const [map, setMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '{}');
      return raw && typeof raw === 'object' && raw.day === dayKey && raw.map && typeof raw.map === 'object' ? raw.map : {};
    } catch {
      return {};
    }
  });
  const [forDay, setForDay] = useState(dayKey);
  if (forDay !== dayKey) {
    setForDay(dayKey);
    setMap({});
  }
  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify({ day: forDay, map }));
  }, [forDay, map]);
  return [map, (key: string, collapsed: boolean) => setMap((m) => ({ ...m, [key]: collapsed }))] as const;
}

export function HabitList({ state, stats: liveStats, today }: Props) {
  const { habits, settings } = state;
  const colorOf = useColorOf();
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [prompt, setPrompt] = useState<{ habit: Habit; day: Day } | null>(null);
  // Days back from today, so the selection follows "today" across the configured day boundary.
  const [back, setBack] = useState(0);
  const sel = today - back;
  const ref = useRef<HTMLElement>(null);
  const width = useWidth(ref);
  // Squares in each card's history strip: whatever fits beside the 52px button.
  // Reorder mode swaps the button for two arrows, which take more room.
  const nSquares = Math.max(7, Math.min(42, Math.floor((width - 24 - 26 - 12 - (reorder ? 96 : 52) + SQUARE_GAP) / (SQUARE + SQUARE_GAP))));
  const [overrides, setOverride] = useCollapseOverrides(dayToKey(sel));

  // Persist taps immediately. Only the day buttons read through to the new
  // values until the burst ends, so sorting, rings and auto-folding agree.
  const [held, setHeld] = useState<{ day: Day; stats: Map<string, Stats> } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const stats = held?.day === sel ? held.stats : liveStats;
  const st = (h: Habit) => stats.get(h.id) ?? liveStats.get(h.id)!;
  const hold = () => {
    setHeld({ day: sel, stats });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHeld(null), 400);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const doneIn = (h: Habit) => isDone(st(h), sel);
  const pick = (d: Day) => {
    window.clearTimeout(timer.current);
    setHeld(null);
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
        list.sort((a, b) => scoreAt(stats.get(b.id) ?? liveStats.get(b.id)!, today) - scoreAt(stats.get(a.id) ?? liveStats.get(a.id)!, today));
        break;
    }
    return list;
  }, [manualOrder, settings.sort, stats, liveStats, today]);

  const active = habits.filter((h) => !h.archived);
  const doneOn = (d: Day) => {
    const live = active.filter((h) => st(h).start <= d);
    return [live.filter((h) => isDone(st(h), d)).length, live.length] as const;
  };
  const [doneSel, totalSel] = doneOn(sel);

  const groups = sortedGroups(state);
  const grouped = groups.some((g) => active.some((h) => h.groupId === g.id));
  const live = sorted.filter((h) => !h.archived);
  const todoThenDone = (list: Habit[]) => [...list.filter((h) => !doneIn(h)), ...(settings.hideCompleted ? [] : list.filter((h) => doneIn(h)))];

  let sections: Section[];
  if (reorder) {
    sections = grouped
      ? [
          ...groups.map((g) => {
            const list = manualOrder.filter((h) => h.groupId === g.id);
            return { key: g.id, group: g, title: g.name, list, all: list, collapsible: false };
          }),
          { key: 'other', group: null, title: 'Other', list: manualOrder.filter((h) => !h.groupId), all: [], collapsible: false },
        ]
      : [{ key: 'all', group: null, title: '', list: manualOrder, all: [], collapsible: false }];
  } else if (grouped) {
    sections = [
      ...groups.map((g) => {
        const all = live.filter((h) => h.groupId === g.id);
        return { key: g.id, group: g, title: g.name, list: todoThenDone(all), all, collapsible: true };
      }),
    ];
    const other = live.filter((h) => !h.groupId);
    sections.push({ key: 'other', group: null, title: 'Other', list: todoThenDone(other), all: other, collapsible: true });
    sections.push({ key: 'archived', group: null, title: 'Archived', list: sorted.filter((h) => h.archived), all: [], collapsible: false });
  } else {
    sections = [
      { key: 'todo', group: null, title: 'To do', list: live.filter((h) => !doneIn(h)), all: [], collapsible: false },
      { key: 'done', group: null, title: 'Done', list: settings.hideCompleted ? [] : live.filter((h) => doneIn(h)), all: [], collapsible: false },
      { key: 'archived', group: null, title: 'Archived', list: sorted.filter((h) => h.archived), all: [], collapsible: false },
    ];
  }

  const tap = (h: Habit, day: Day) => {
    if (h.tapCount || h.type !== 'number') hold();
    if (h.tapCount) actions.bump(h.id, day, h.target);
    else if (h.type === 'number') setPrompt({ habit: h, day });
    else actions.cycle(h.id, day);
  };

  const title = back === 0 ? 'Today' : back === 1 ? 'Yesterday' : fmtDay(sel, { weekday: 'long' });
  const d = dayDate(sel);
  const dateLine = `${fmtDay(sel, { weekday: 'short' })} ${String(d.getUTCDate()).padStart(2, '0')} ${fmtDay(sel, { month: 'short' })}`;

  // The strip reaches back to the oldest habit's first day (at least a week).
  const first = active.length ? Math.min(...active.map((h) => st(h).start)) : today;
  const stripDays = Math.min(MAX_STRIP_DAYS, Math.max(7, today - first + 1));

  const cards = (sec: Section) =>
    sec.list.map((h, i) => (
      <HabitCard
        key={h.id}
        stats={st(h)}
        live={liveStats.get(h.id)!}
        sel={sel}
        today={today}
        nSquares={nSquares}
        color={colorOf(h.color)}
        onTap={() => tap(h, sel)}
        onLong={h.tapCount ? () => setPrompt({ habit: h, day: sel }) : undefined}
        reorder={
          reorder
            ? {
                up: i > 0 ? () => actions.move(h.id, -1, sec.list.map((x) => x.id)) : undefined,
                down: i < sec.list.length - 1 ? () => actions.move(h.id, 1, sec.list.map((x) => x.id)) : undefined,
              }
            : undefined
        }
      />
    ));

  return (
    <div className="screen list-screen">
      <div className="safe-top" />
      <header className="list-head">
        <Waves />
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
          <div className="date-strip" role="group" aria-label="Days. Swipe right for older days.">
            <ScrollEnd resetKey="dates" className="date-scroll">
              <div className="date-row">
                {Array.from({ length: stripDays }, (_, i) => {
                  const day = today - stripDays + 1 + i;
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
            </ScrollEnd>
          </div>
        )}
      </header>

      <main className="list" ref={ref}>
        {sections.map((sec) => {
          if (!sec.list.length && !(sec.collapsible && sec.all.length)) return null;
          if (reorder && sec.group) {
            const gi = groups.indexOf(sec.group);
            return (
              <section key={sec.key} className="group">
                <div className="group-head">
                  <span className="group-name static">{sec.title}</span>
                  <span className="spacer" />
                  <button className="icon-btn" disabled={gi === 0} onClick={() => actions.moveGroup(sec.group!.id, -1)} aria-label={`Move group ${sec.title} up`}>
                    <Icon name="up" />
                  </button>
                  <button className="icon-btn" disabled={gi === groups.length - 1} onClick={() => actions.moveGroup(sec.group!.id, 1)} aria-label={`Move group ${sec.title} down`}>
                    <Icon name="down" />
                  </button>
                </div>
                {cards(sec)}
              </section>
            );
          }
          if (!sec.collapsible)
            return (
              <section key={sec.key} className="group">
                {sec.title && <h2 className="group-title">{sec.title}</h2>}
                {cards(sec)}
              </section>
            );
          const done = sec.all.filter((h) => isDone(st(h), sel)).length;
          const allDone = done === sec.all.length;
          const auto = (sec.group ? sec.group.autoCollapse : true) && allDone;
          const collapsed = overrides[sec.key] ?? auto;
          const routine = sec.group?.routine ?? null;
          const showStart = !!routine && sel === today && !allDone && (routine.days & (1 << weekdayOf(today))) !== 0;
          return (
            <section key={sec.key} className="group">
              <SectionHead
                section={sec}
                done={done}
                collapsed={collapsed}
                showStart={showStart}
                onToggle={() => setOverride(sec.key, !collapsed)}
              />
              {collapsed ? (
                <button className="group-folded" onClick={() => setOverride(sec.key, false)} aria-label={`Show ${sec.title}`}>
                  <span className="dots" aria-hidden>
                    {sec.all.slice(0, 8).map((h) => (
                      <span key={h.id} style={{ background: colorOf(h.color) }} />
                    ))}
                  </span>
                  {allDone ? `All ${sec.all.length} done` : `${sec.all.length - done} to go`} · tap to show
                </button>
              ) : (
                cards(sec)
              )}
            </section>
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
        {active.length > 0 && settings.hideCompleted && !grouped && totalSel > 0 && doneSel === totalSel && !reorder && <div className="empty">All done 🎉</div>}
      </main>

      {!reorder && habits.length > 0 && (
        <button className="fab" onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} />
          New habit
        </button>
      )}

      {creating && <EditHabit onClose={() => setCreating(false)} />}
      {menu && <SettingsSheet state={state} stats={liveStats} today={today} onClose={() => setMenu(false)} onReorder={() => setReorder(true)} />}
      {prompt && (
        <NumberPrompt
          habit={prompt.habit}
          day={prompt.day}
          current={valueAt(liveStats.get(prompt.habit.id)!, prompt.day)}
          onClose={() => setPrompt(null)}
        />
      )}
    </div>
  );
}

/**
 * A group's header: its name opens the group page; the bar, count and chevron fold it away;
 * a routine adds a Start button.
 */
function SectionHead({
  section,
  done,
  collapsed,
  showStart,
  onToggle,
}: {
  section: Section;
  done: number;
  collapsed: boolean;
  showStart: boolean;
  onToggle: () => void;
}) {
  const g = section.group;
  const total = section.all.length;
  const allDone = done === total;
  const routine = g?.routine ?? null;
  return (
    <div className="group-head">
      {g ? (
        <a className="group-name" href={`#/group/${encodeURIComponent(g.id)}`} aria-label={`Open ${g.name}`}>
          <span>{g.name}</span>
          <Icon name="right" size={14} />
        </a>
      ) : (
        <span className="group-name static">{section.title}</span>
      )}
      {showStart && g && (
        <a className="start-pill" href={`#/group/${encodeURIComponent(g.id)}/run`} aria-label={`Start ${g.name} routine`}>
          <Icon name="play" size={11} style={{ fill: 'currentColor' }} />
          Start
          <span className="t">{fmtTime(routine!.time)}</span>
        </a>
      )}
      {routine && !showStart && <span className="group-time">{fmtTime(routine.time)}</span>}
      <button className="group-toggle" onClick={onToggle} aria-expanded={!collapsed} aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${section.title}, ${done} of ${total} done`}>
        <span className="group-bar">
          <span className={allDone ? 'full' : ''} style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </span>
        <span className={`group-count ${allDone ? 'full' : ''}`}>
          {done}/{total}
          {allDone && ' ✓'}
        </span>
        <Icon name={collapsed ? 'down' : 'up'} size={16} className="chev" />
      </button>
    </div>
  );
}

function DateChip({ day, frac, selected, label, onClick }: { day: Day; frac: number; selected: boolean; label: string; onClick: () => void }) {
  const C = 2 * Math.PI * 18;
  return (
    <button className={`date-chip ${selected ? 'on' : ''}`} onClick={onClick} aria-label={label} aria-pressed={selected}>
      <span className={`wd ${dayDate(day).getUTCDate() === 1 ? 'month' : ''}`}>{fmtDay(day, dayDate(day).getUTCDate() === 1 ? { month: 'short' } : { weekday: 'short' })}</span>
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
  live: Stats;
  stats: Stats;
  sel: Day;
  today: Day;
  nSquares: number;
  color: string;
  onTap: () => void;
  onLong?: () => void;
  reorder?: { up?: () => void; down?: () => void };
}

function HabitCard({ live, stats, sel, today, nSquares, color, onTap, onLong, reorder }: CardProps) {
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
        <DayButton stats={live} day={sel} color={color} onTap={onTap} onLong={onLong} />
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
      {c === C_SKIP && <span aria-hidden="true" className="skip-dash" />}
    </button>
  );
}
