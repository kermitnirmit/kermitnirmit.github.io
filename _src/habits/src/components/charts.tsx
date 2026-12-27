import { useMemo, useState, type ReactNode } from 'react';
import { dayDate, fmtDay, startOfMonth, startOfWeek, nextBucket, type Bucket, type Day } from '../date';
import { dayFill } from '../cells';
import { bestStreaks, currentStreak, streaks, fmtNum, frequencyByMonth, historyBuckets, scoreBuckets, type BucketPoint, type Stats } from '../model';
import { groupDayFraction, groupScoreBuckets, groupStart } from '../groups';
import { ScrollEnd, Seg } from './ui';

const pct = (v: number) => `${Math.round(v * 100)}%`;

function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Two-line x-axis label; the second line (month / year) only appears when it changes. */
function axisLabel(b: Day, bucket: Bucket, prev: Day | undefined): [string, string] {
  const d = dayDate(b);
  const p = prev === undefined ? undefined : dayDate(prev);
  const yearChanged = !p || p.getUTCFullYear() !== d.getUTCFullYear();
  const monthChanged = !p || p.getUTCMonth() !== d.getUTCMonth() || yearChanged;
  switch (bucket) {
    case 'day':
    case 'week':
      return [String(d.getUTCDate()), monthChanged ? fmtDay(b, { month: 'short' }) : ''];
    case 'month':
      return [fmtDay(b, { month: 'short' }), yearChanged ? String(d.getUTCFullYear()) : ''];
    case 'quarter':
      return [`Q${Math.floor(d.getUTCMonth() / 3) + 1}`, yearChanged ? String(d.getUTCFullYear()) : ''];
    case 'year':
      return [String(d.getUTCFullYear()), ''];
  }
}

const COL = 34;
const PLOT_H = 140;
const TOP = 16;
const BOTTOM = 34;

function XLabels({ points, bucket }: { points: BucketPoint[]; bucket: Bucket }) {
  return points.map((p, i) => {
    const [a, b] = axisLabel(p.start, bucket, points[i - 1]?.start);
    const x = i * COL + COL / 2;
    return (
      <g key={p.start} className="axis-text">
        <text x={x} y={TOP + PLOT_H + 14} textAnchor="middle">
          {a}
        </text>
        {b && (
          <text x={x} y={TOP + PLOT_H + 28} textAnchor="middle">
            {b}
          </text>
        )}
      </g>
    );
  });
}

const SCORE_BUCKETS: [Bucket, string][] = [
  ['day', 'D'],
  ['week', 'W'],
  ['month', 'M'],
  ['quarter', 'Q'],
  ['year', 'Y'],
];

interface ScorePlotProps {
  points: BucketPoint[];
  bucket: Bucket;
  today: Day;
  color: string;
  lines?: { color: string; values: (number | undefined)[] }[];
}

/** A score point represents the last observed day in its period, not the axis label. */
function ScorePlot({ points, bucket, today, color, lines }: ScorePlotProps) {
  const [picked, setPicked] = useState<Day | null>(null);
  const selected = points.findIndex(p => p.start === picked);
  const point = points[selected];
  const width = Math.max(points.length * COL, 1);
  const height = TOP + PLOT_H + BOTTOM;
  const x = (i: number) => i * COL + COL / 2;
  const y = (v: number) => TOP + (1 - v) * PLOT_H;
  const grid = [0, 0.25, 0.5, 0.75, 1];
  const dateOf = (p: BucketPoint) => fmtDay(Math.min(today, nextBucket(p.start, bucket) - 1), {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
  const pathOf = (values: (number | undefined)[]) => {
    let path = '';
    let pen = false;
    values.forEach((value, i) => {
      if (value === undefined) return void (pen = false);
      path += `${pen ? 'L' : 'M'}${x(i)},${y(value)}`;
      pen = true;
    });
    return path;
  };
  if (!points.length) return null;
  const current = point ?? points[points.length - 1];

  return (
    <>
      <div className="score-inspect">
        {point ? (
          <><span>{dateOf(point)}</span><strong style={{ color }}>{pct(point.value)}</strong></>
        ) : (
          <span>Tap the graph for a score</span>
        )}
      </div>
      <div className="chart-row">
        <ScrollEnd resetKey={bucket}>
          <svg
            width={width}
            height={height}
            className="chart score-plot"
            role="slider"
            tabIndex={0}
            aria-label={lines ? 'Group score history' : 'Habit score history'}
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={selected < 0 ? points.length : selected + 1}
            aria-valuetext={current && `${dateOf(current)}, ${pct(current.value)}`}
            onClick={e => {
              // Measure against the whole SVG, including the part scrolled out of view.
              const bounds = e.currentTarget.getBoundingClientRect();
              const index = Math.floor((e.clientX - bounds.left) / bounds.width * points.length);
              setPicked(index === selected ? null : points[index]?.start ?? null);
            }}
            onKeyDown={e => {
              if (e.key === 'Escape') return setPicked(null);
              const i = selected < 0 ? points.length - 1 : selected;
              const keys: Record<string, number> = {
                ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1,
                Home: 0, End: points.length - 1,
              };
              if (!(e.key in keys) || !points.length) return;
              e.preventDefault();
              const next = Math.max(0, Math.min(points.length - 1, keys[e.key]));
              setPicked(points[next].start);
              const scroller = e.currentTarget.parentElement!;
              if (next * COL < scroller.scrollLeft) scroller.scrollLeft = next * COL;
              else if ((next + 1) * COL > scroller.scrollLeft + scroller.clientWidth) {
                scroller.scrollLeft = (next + 1) * COL - scroller.clientWidth;
              }
            }}
          >
            {grid.map(g => <line key={g} x1={0} x2={width} y1={y(g)} y2={y(g)} className="grid" />)}
            {lines?.map((line, i) => (
              <path key={i} d={pathOf(line.values)} fill="none" stroke={line.color} strokeOpacity={0.45} strokeWidth={1.5} strokeLinejoin="round" />
            ))}
            <path d={pathOf(points.map(p => p.value))} fill="none" stroke={color} strokeWidth={lines ? 2.5 : 2} strokeLinejoin="round" />
            {points.map((p, i) => <circle key={p.start} cx={x(i)} cy={y(p.value)} r={2.75} fill={color} />)}
            {point && (
              <g className="score-marker">
                <line x1={x(selected)} x2={x(selected)} y1={TOP} y2={TOP + PLOT_H} stroke={color} opacity=".6" strokeDasharray="3 3" />
                <circle cx={x(selected)} cy={y(point.value)} r={6} fill="var(--card)" stroke={color} strokeWidth={3} />
              </g>
            )}
            <XLabels points={points} bucket={bucket} />
          </svg>
        </ScrollEnd>
        <svg width={36} height={height} className="chart axis" aria-hidden="true">
          {grid.map(g => <text key={g} x={32} y={y(g) + 4} textAnchor="end" className="axis-text">{pct(g)}</text>)}
        </svg>
      </div>
    </>
  );
}

export function ScoreChart({ stats, color, firstWeekday }: { stats: Stats; color: string; firstWeekday: number }) {
  const [bucket, setBucket] = useState<Bucket>('week');
  const pts = useMemo(() => scoreBuckets(stats, bucket, firstWeekday), [stats, bucket, firstWeekday]);
  return (
    <Card title="Score" right={<Seg value={bucket} options={SCORE_BUCKETS} onChange={setBucket} />}>
      <ScorePlot key={bucket} points={pts} bucket={bucket} today={stats.today} color={color} />
    </Card>
  );
}

const HISTORY_BUCKETS: [Bucket, string][] = [
  ['week', 'W'],
  ['month', 'M'],
  ['quarter', 'Q'],
  ['year', 'Y'],
];

/** Bar chart of check-ins (or amounts) per week / month / quarter / year. */
export function Totals({ stats, color, firstWeekday }: { stats: Stats; color: string; firstWeekday: number }) {
  const [bucket, setBucket] = useState<Bucket>('week');
  const pts = useMemo(() => historyBuckets(stats, bucket, firstWeekday), [stats, bucket, firstWeekday]);
  const max = Math.max(1, ...pts.map((p) => p.value));
  const width = Math.max(pts.length * COL, 1);
  const H = TOP + PLOT_H + BOTTOM;
  const barW = 16;

  return (
    <Card title="Totals" right={<Seg value={bucket} options={HISTORY_BUCKETS} onChange={setBucket} />}>
      <ScrollEnd resetKey={bucket}>
        <svg width={width} height={H} className="chart">
          <line x1={0} x2={width} y1={TOP + PLOT_H} y2={TOP + PLOT_H} className="grid" />
          {pts.map((p, i) => {
            const h = (p.value / max) * PLOT_H;
            const x = i * COL + (COL - barW) / 2;
            return (
              <g key={p.start}>
                <rect x={x} y={TOP + PLOT_H - h} width={barW} height={h} rx={3} fill={color} />
                {p.value > 0 && (
                  <text x={x + barW / 2} y={TOP + PLOT_H - h - 4} textAnchor="middle" className="axis-text" style={{ fill: color }}>
                    {fmtNum(p.value)}
                  </text>
                )}
              </g>
            );
          })}
          <XLabels points={pts} bucket={bucket} />
        </svg>
      </ScrollEnd>
    </Card>
  );
}

const CELL = 22;
const STEP = 25;

/**
 * Every day of the habit, one column per week, from one week before its first day (so older
 * days can be backfilled) through today. Opens on the current week.
 */
export function History({
  stats,
  color,
  firstWeekday,
  onTap,
}: {
  stats: Stats;
  color: string;
  firstWeekday: number;
  onTap: (day: Day) => void;
}) {
  const t = stats.today;
  const first = startOfWeek(stats.start, firstWeekday) - 7;
  const weeks = Math.floor((t - first) / 7) + 1;
  const top = 18;
  const H = top + STEP * 7;
  const width = weeks * STEP;
  const verb = stats.habit.tapCount ? 'add one' : stats.habit.type === 'number' ? 'enter a value' : 'toggle it';

  const cells = [];
  const months = [];
  for (let w = 0; w < weeks; w++) {
    const colStart = first + w * 7;
    // Label the column holding the 1st of a month (and the first column, unless a label is coming right up).
    const m = startOfMonth(colStart + 6);
    if (m >= colStart || (w === 0 && startOfMonth(colStart + 20) === m)) {
      months.push(
        <text key={`m${w}`} x={w * STEP + 2} y={12} className="axis-text">
          {fmtDay(m, { month: 'short' })}
        </text>,
      );
    }
    for (let r = 0; r < 7; r++) {
      const day = colStart + r;
      if (day > t) continue;
      const x = w * STEP;
      const y = top + r * STEP;
      const label = `${fmtDay(day, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}. Tap to ${verb}`;
      const n = dayDate(day).getUTCDate();
      if (day < stats.start) {
        cells.push(
          <g key={day} onClick={() => onTap(day)} className="cal-cell" role="button" aria-label={label}>
            <rect x={x + 0.75} y={y + 0.75} width={CELL - 1.5} height={CELL - 1.5} rx={5} className="cal-before" />
            <text x={x + CELL / 2} y={y + CELL / 2 + 3.5} textAnchor="middle" className="cal-num">
              {n}
            </text>
          </g>,
        );
        continue;
      }
      const f = dayFill(stats, day);
      const strong = f !== null && f > 0.4;
      cells.push(
        <g key={day} onClick={() => onTap(day)} className="cal-cell" role="button" aria-label={label}>
          <rect x={x} y={y} width={CELL} height={CELL} rx={5} fill={f === null ? 'var(--cell-empty)' : color} opacity={f ?? 1} />
          {day === t && <rect x={x - 1.5} y={y - 1.5} width={CELL + 3} height={CELL + 3} rx={6.5} className="cal-today" />}
          <text x={x + CELL / 2} y={y + CELL / 2 + 3.5} textAnchor="middle" className={strong ? 'cal-num on' : 'cal-num'}>
            {n}
          </text>
        </g>,
      );
    }
  }

  return (
    <Card title="History">
      <div className="chart-row">
        <ScrollEnd resetKey={stats.habit.id}>
          <svg width={width + 2} height={H + 2} className="chart" style={{ overflow: 'visible' }}>
            {months}
            {cells}
          </svg>
        </ScrollEnd>
        <svg width={34} height={H} className="chart axis">
          {Array.from({ length: 7 }, (_, r) => (
            <text key={r} x={6} y={top + r * STEP + CELL / 2 + 4} className="axis-text">
              {fmtDay(firstWeekday + r + 3, { weekday: 'short' })}
            </text>
          ))}
        </svg>
      </div>
    </Card>
  );
}

export function Streaks({ stats, color }: { stats: Stats; color: string }) {
  const live = currentStreak(stats) > 0;
  // The ten longest, plus the streak you're on now even when it's shorter (it gets an outline).
  const list = useMemo(() => {
    const best = bestStreaks(stats, 10);
    if (!live || best.some((s) => s.end >= stats.today - 1)) return best;
    const all = streaks(stats);
    return [all[all.length - 1], ...best.slice(0, 9)];
  }, [stats, live]);
  if (!list.length) return null;
  const max = Math.max(...list.map((s) => s.length));
  const fmt = (d: Day) => fmtDay(d, { month: 'short', day: 'numeric', year: dayDate(d).getUTCFullYear() === dayDate(stats.today).getUTCFullYear() ? undefined : '2-digit' });
  return (
    <Card title="Best streaks">
      <div className="streaks">
        {list.map((s) => (
          <div key={s.start} className="streak">
            <span className="streak-date right">{fmt(s.start)}</span>
            <div className="streak-bar-wrap">
              <div
                className={`streak-bar ${live && s.end >= stats.today - 1 ? 'current' : ''}`}
                style={{ width: `${Math.max(14, (s.length / max) * 100)}%`, background: color, opacity: s.length === max ? 1 : 0.75, color: 'var(--on-habit)' }}
              >
                {s.length}
              </div>
            </div>
            <span className="streak-date">{fmt(s.end)}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function Frequency({ stats, color, firstWeekday }: { stats: Stats; color: string; firstWeekday: number }) {
  const data = useMemo(() => frequencyByMonth(stats), [stats]);
  const months: Day[] = [];
  for (let m = startOfMonth(Math.min(stats.start, stats.today - 330)); m <= stats.today; m = nextBucket(m, 'month')) months.push(m);
  let max = 1;
  for (const row of data.values()) max = Math.max(max, ...row);
  const top = 6;
  const R = 11;
  const H = top + 7 * 2 * R + BOTTOM - 8;
  const width = months.length * COL;

  return (
    <Card title="Frequency">
      <div className="chart-row">
        <ScrollEnd resetKey={stats.habit.id}>
          <svg width={width} height={H} className="chart">
            {months.map((m, i) => {
              const row = data.get(m);
              const cx = i * COL + COL / 2;
              const [a, b] = axisLabel(m, 'month', months[i - 1]);
              return (
                <g key={m}>
                  {Array.from({ length: 7 }, (_, r) => {
                    const wd = (firstWeekday + r) % 7;
                    const v = row?.[wd] ?? 0;
                    const cy = top + r * 2 * R + R;
                    return v > 0 ? (
                      <circle key={r} cx={cx} cy={cy} r={2 + (R - 3) * Math.sqrt(v / max)} fill={color} />
                    ) : (
                      <circle key={r} cx={cx} cy={cy} r={1.5} fill="var(--dim)" />
                    );
                  })}
                  <text x={cx} y={top + 14 * R + 14} textAnchor="middle" className="axis-text">
                    {a}
                  </text>
                  {b && (
                    <text x={cx} y={top + 14 * R + 27} textAnchor="middle" className="axis-text">
                      {b}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </ScrollEnd>
        <svg width={34} height={H} className="chart axis">
          {Array.from({ length: 7 }, (_, r) => (
            <text key={r} x={4} y={top + r * 2 * R + R + 4} className="axis-text">
              {fmtDay(firstWeekday + r + 3, { weekday: 'short' })}
            </text>
          ))}
        </svg>
      </div>
    </Card>
  );
}


/** The group's score (the average of its habits') drawn over each habit's own score, faintly. */
export function GroupScoreChart({ members, colors, firstWeekday, today }: { members: Stats[]; colors: string[]; firstWeekday: number; today: Day }) {
  const [bucket, setBucket] = useState<Bucket>('week');
  const pts = useMemo(() => groupScoreBuckets(members, bucket, firstWeekday, today), [members, bucket, firstWeekday, today]);
  const lines = useMemo(
    () =>
      members.map((s) => {
        const own = new Map(scoreBuckets(s, bucket, firstWeekday).map((p) => [p.start, p.value]));
        return pts.map((p) => own.get(p.start));
      }),
    [members, bucket, firstWeekday, pts],
  );
  return (
    <Card title="Score" right={<Seg value={bucket} options={SCORE_BUCKETS} onChange={setBucket} />}>
      <ScorePlot key={bucket} points={pts} bucket={bucket} today={today} color="var(--text)"
        lines={lines.map((values, i) => ({ values, color: colors[i] }))} />
      <div className="legend">
        <span>
          <i style={{ background: 'var(--text)', height: 2.5 }} />
          Group
        </span>
        {members.map((s, i) => (
          <span key={s.habit.id}>
            <i style={{ background: colors[i], opacity: 0.7 }} />
            {s.habit.name}
          </span>
        ))}
      </div>
    </Card>
  );
}

/** One square per day since the group's first habit began; brighter = more of the group on track. */
export function GroupHistory({ members, firstWeekday, today, resetKey }: { members: Stats[]; firstWeekday: number; today: Day; resetKey: string }) {
  const first = startOfWeek(groupStart(members), firstWeekday);
  const weeks = Math.floor((today - first) / 7) + 1;
  const top = 18;
  const H = top + STEP * 7;
  const cells = [];
  const months = [];
  for (let w = 0; w < weeks; w++) {
    const colStart = first + w * 7;
    const m = startOfMonth(colStart + 6);
    if (m >= colStart || (w === 0 && startOfMonth(colStart + 20) === m)) {
      months.push(
        <text key={`m${w}`} x={w * STEP + 2} y={12} className="axis-text">
          {fmtDay(m, { month: 'short' })}
        </text>,
      );
    }
    for (let r = 0; r < 7; r++) {
      const day = colStart + r;
      if (day > today) continue;
      const f = groupDayFraction(members, day);
      const xx = w * STEP;
      const yy = top + r * STEP;
      cells.push(
        <g key={day}>
          <title>{`${fmtDay(day, { weekday: 'short', month: 'short', day: 'numeric' })}: ${f === null ? 'not started' : `${Math.round(f * 100)}% on track`}`}</title>
          <rect x={xx} y={yy} width={CELL} height={CELL} rx={5} fill={f ? 'var(--text)' : 'var(--cell-empty)'} opacity={f ? 0.18 + 0.82 * f : f === null ? 0.4 : 1} />
          {day === today && <rect x={xx - 1.5} y={yy - 1.5} width={CELL + 3} height={CELL + 3} rx={6.5} className="cal-today accent" />}
          <text x={xx + CELL / 2} y={yy + CELL / 2 + 3.5} textAnchor="middle" className={f !== null && f > 0.6 ? 'cal-num inv' : 'cal-num'}>
            {dayDate(day).getUTCDate()}
          </text>
        </g>,
      );
    }
  }
  return (
    <Card title="History">
      <div className="chart-row">
        <ScrollEnd resetKey={resetKey}>
          <svg width={weeks * STEP + 2} height={H + 2} className="chart" style={{ overflow: 'visible' }} role="img" aria-label="Each day, shaded by how much of the group was done">
            {months}
            {cells}
          </svg>
        </ScrollEnd>
        <svg width={34} height={H} className="chart axis">
          {Array.from({ length: 7 }, (_, r) => (
            <text key={r} x={6} y={top + r * STEP + CELL / 2 + 4} className="axis-text">
              {fmtDay(firstWeekday + r + 3, { weekday: 'short' })}
            </text>
          ))}
        </svg>
      </div>
    </Card>
  );
}
