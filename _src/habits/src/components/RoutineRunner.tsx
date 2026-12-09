import { useEffect, useState, type CSSProperties } from 'react';
import { dayFill } from '../cells';
import { inkOn, useColorOf } from '../colors';
import type { Day } from '../date';
import { membersOf } from '../groups';
import { currentStreak, dailyTarget, fmtNum, isDone, valueAt, type Stats } from '../model';
import { actions } from '../store';
import { ENTRY_SKIP, ENTRY_YES, type AppState, type Habit } from '../types';
import { Icon, IconButton } from './ui';

interface Props {
  id: string;
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
  onExit: () => void;
}

type Result = { kind: 'done' | 'skip' | 'later'; note: string };

/**
 * Walks through a group's habits one at a time, in the group's order. Each answer is saved as
 * soon as it's given, so leaving halfway keeps what you did. "Later" changes nothing: the habit
 * stays unchecked on Today.
 */
export function RoutineRunner({ id, state, stats, today, onExit }: Props) {
  const group = state.groups.find((g) => g.id === id);
  const colorOf = useColorOf();
  // The steps are fixed when the routine starts: whatever wasn't done yet.
  const [steps] = useState(() => membersOf(state, id).filter((h) => !isDone(stats.get(h.id)!, today)).map((h) => h.id));
  const [i, setI] = useState(0);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [startedAt] = useState(Date.now);
  const [finishedAt, setFinishedAt] = useState(0);

  useEffect(() => {
    if (!group) onExit();
  }, [group, onExit]);
  if (!group) return null;

  const habits = steps.map((hid) => state.habits.find((h) => h.id === hid)).filter((h): h is Habit => !!h);
  const answer = (h: Habit, r: Result, value?: number) => {
    if (value !== undefined) actions.setEntry(h.id, today, value);
    setResults({ ...results, [h.id]: r });
    if (i + 1 >= habits.length) setFinishedAt(Date.now());
    setI(i + 1);
  };

  if (i >= habits.length) {
    const doneCount = Object.values(results).filter((r) => r.kind === 'done').length;
    const mins = Math.max(1, Math.round((finishedAt - startedAt) / 60000));
    const later = habits.filter((h) => results[h.id]?.kind === 'later');
    return (
      <div className="screen runner">
        <div className="safe-top" />
        <header className="runner-head">
          <IconButton name="close" label="Close" className="square" onClick={onExit} />
        </header>
        <main className="runner-end">
          <span className="end-badge">
            <Icon name="check" size={36} />
          </span>
          <h1>{group.name}, done</h1>
          <p className="muted">
            {habits.length === 0
              ? 'Everything in this group was already done today.'
              : `${doneCount} of ${habits.length} in ${mins} ${mins === 1 ? 'minute' : 'minutes'}.`}
          </p>
          {habits.length > 0 && (
            <section className="card member-list">
              {habits.map((h) => {
                const r = results[h.id] ?? { kind: 'later', note: 'later' };
                const c = colorOf(h.color);
                return (
                  <div key={h.id} className="member">
                    <span className="result" style={r.kind === 'done' ? { background: c, color: inkOn(c) } : { border: `2px dashed ${c}`, color: c }}>
                      {r.kind === 'done' && <Icon name="check" size={16} />}
                      {r.kind === 'skip' && <Icon name="skip" size={14} />}
                    </span>
                    <span className="nm" style={r.kind === 'done' ? undefined : { color: 'var(--muted)' }}>
                      {h.name}
                    </span>
                    <span className="pc muted">{r.note}</span>
                  </div>
                );
              })}
            </section>
          )}
          {later.length > 0 && <p className="muted small center">{later.length === 1 ? `“${later[0].name}” stays` : 'Those stay'} on Today, unchecked, until you get to it.</p>}
        </main>
        <div className="runner-actions">
          <button className="btn primary big" onClick={onExit}>
            Back to Today
          </button>
        </div>
      </div>
    );
  }

  const h = habits[i];
  return (
    <Step
      key={h.id}
      habit={h}
      stats={stats.get(h.id)!}
      today={today}
      color={colorOf(h.color)}
      group={group.name}
      index={i}
      total={habits.length}
      next={habits[i + 1]?.name}
      onExit={onExit}
      onAnswer={(r, v) => answer(h, r, v)}
    />
  );
}

function Step({
  habit: h,
  stats,
  today,
  color,
  group,
  index,
  total,
  next,
  onExit,
  onAnswer,
}: {
  habit: Habit;
  stats: Stats;
  today: Day;
  color: string;
  group: string;
  index: number;
  total: number;
  next?: string;
  onExit: () => void;
  onAnswer: (r: Result, value?: number) => void;
}) {
  const isNum = h.type === 'number';
  const cur = valueAt(stats, today);
  const [val, setVal] = useState(() => {
    if (h.tapCount) return String(Math.min(Math.max(1, Math.round(h.target)), (cur ?? 0) + 1));
    if (cur !== undefined) return fmtNum(cur);
    return h.targetType === 'atLeast' ? fmtNum(Math.ceil(dailyTarget(h))) : '0';
  });
  const n = Math.max(0, parseFloat(val.replace(',', '.')) || 0);
  const streak = currentStreak(stats);
  const unit = h.tapCount ? (n === 1 ? 'time' : 'times') : h.unit;
  const strip = Array.from({ length: 14 }, (_, k) => {
    const d = today - 13 + k;
    const f = d < stats.start ? null : dayFill(stats, d);
    const style: CSSProperties = f === null ? {} : { background: color, opacity: f };
    if (f === null && d === today) style.boxShadow = `inset 0 0 0 1.5px ${color}`;
    return <span key={d} className="sq" style={style} />;
  });

  return (
    <div className="screen runner" style={{ '--habit': color, '--on-habit': inkOn(color) } as CSSProperties}>
      <div className="safe-top" />
      <header className="runner-head">
        <IconButton name="close" label="Leave routine" className="square" onClick={onExit} />
        <div className="runner-progress" aria-label={`Step ${index + 1} of ${total}`}>
          {Array.from({ length: total }, (_, k) => (
            <span key={k} className={k < index ? 'past' : k === index ? 'now' : ''} />
          ))}
        </div>
        <span className="runner-count">
          {index + 1}/{total}
        </span>
      </header>
      <main className="runner-step">
        <span className="runner-group">{group}</span>
        <h1>{h.name}</h1>
        {h.question && <p className="runner-q">{h.question}</p>}
        {isNum && (
          <div className="stepper">
            <button type="button" aria-label="Less" onClick={() => setVal(fmtNum(Math.max(0, n - 1)))}>
              <Icon name="minus" />
            </button>
            <input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} aria-label={unit || 'Amount'} />
            <button type="button" aria-label="More" onClick={() => setVal(fmtNum(n + 1))}>
              <Icon name="plus" />
            </button>
          </div>
        )}
        {isNum && unit && <span className="muted">{unit}</span>}
        <span className="strip runner-strip" role="img" aria-label={`${h.name}: last 14 days`}>
          {strip}
        </span>
        {streak >= 2 && <span className="small" style={{ color }}>{streak}-day streak</span>}
      </main>
      <div className="runner-actions">
        <button
          className="btn primary big habit-colored"
          onClick={() => (isNum ? onAnswer({ kind: 'done', note: `${fmtNum(n)}${unit ? ' ' + unit : ''}` }, n) : onAnswer({ kind: 'done', note: 'done' }, ENTRY_YES))}
        >
          <Icon name="check" />
          {isNum ? `Save ${fmtNum(n)}${unit ? ' ' + unit : ''}` : 'Done'}
        </button>
        <div className="row">
          {!isNum && (
            <button className="btn" onClick={() => onAnswer({ kind: 'skip', note: 'skipped' }, ENTRY_SKIP)}>
              Skip today
            </button>
          )}
          <button className="btn" onClick={() => onAnswer({ kind: 'later', note: 'later' })}>
            Later
          </button>
        </div>
        <p className="muted small center">{next ? `Up next: ${next}` : 'Last one'}</p>
      </div>
    </div>
  );
}
