import { useMemo, useState, type ReactNode } from 'react';
import { dayDate, fmtDay, startOfMonth, startOfWeek, nextBucket, type Bucket, type Day } from '../date';
import {
  bestStreaks,
  C_AUTO,
  C_SKIP,
  C_YES,
  checkAt,
  currentStreak,
  dailyTarget,
  fmtNum,
  frequencyByMonth,
  historyBuckets,
  scoreAt,
  scoreBuckets,
  totalReps,
  valueAt,
  type BucketPoint,
  type Stats,
} from '../model';
import { ScoreRing, ScrollEnd, Seg } from './ui';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signedPct = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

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

export function Overview({ stats, color }: { stats: Stats; color: string }) {
  const t = stats.today;
  const s = scoreAt(stats, t);
  const total = totalReps(stats);
  return (
    <Card title="Overview">
      <div className="overview">
        <ScoreRing score={s} color={color} size={54} stroke={7} />
        <Stat value={pct(s)} label="Score" color={color} />
        <Stat value={signedPct(s - scoreAt(stats, t - 30))} label="Month" />
        <Stat value={signedPct(s - scoreAt(stats, t - 365))} label="Year" />
        <Stat value={stats.habit.type === 'number' ? fmtNum(total) : String(total)} label="Total" />
        <Stat value={String(currentStreak(stats))} label="Streak" />
      </div>
    </Card>
  );
}

function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <div className="stat">
      <b style={color ? { color } : undefined}>{value}</b>
      <span>{label}</span>
    </div>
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

export function ScoreChart({ stats, color, firstWeekday }: { stats: Stats; color: string; firstWeekday: number }) {
  const [bucket, setBucket] = useState<Bucket>('week');
  const pts = useMemo(() => scoreBuckets(stats, bucket, firstWeekday), [stats, bucket, firstWeekday]);
  const width = Math.max(pts.length * COL, 1);
  const H = TOP + PLOT_H + BOTTOM;
  const y = (v: number) => TOP + (1 - v) * PLOT_H;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${i * COL + COL / 2},${y(p.value)}`).join('');
  const grid = [0, 0.25, 0.5, 0.75, 1];

  return (
    <Card title="Score" right={<Seg value={bucket} options={SCORE_BUCKETS} onChange={setBucket} />}>
      <div className="chart-row">
        <ScrollEnd resetKey={bucket}>
          <svg width={width} height={H} className="chart">
            {grid.map((g) => (
              <line key={g} x1={0} x2={width} y1={y(g)} y2={y(g)} className="grid" />
            ))}
            <path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
            {pts.map((p, i) => (
              <circle key={p.start} cx={i * COL + COL / 2} cy={y(p.value)} r={3.5} fill="var(--card)" stroke={color} strokeWidth={2} />
            ))}
            <XLabels points={pts} bucket={bucket} />
          </svg>
        </ScrollEnd>
        <svg width={36} height={H} className="chart axis">
          {grid.map((g) => (
            <text key={g} x={32} y={y(g) + 4} textAnchor="end" className="axis-text">
              {pct(g)}
            </text>
          ))}
        </svg>
      </div>
    </Card>
  );
}

const HISTORY_BUCKETS: [Bucket, string][] = [
  ['week', 'W'],
  ['month', 'M'],
  ['quarter', 'Q'],
  ['year', 'Y'],
];

export function HistoryChart({ stats, color, firstWeekday }: { stats: Stats; color: string; firstWeekday: number }) {
  const [bucket, setBucket] = useState<Bucket>('week');
  const pts = useMemo(() => historyBuckets(stats, bucket, firstWeekday), [stats, bucket, firstWeekday]);
  const max = Math.max(1, ...pts.map((p) => p.value));
  const width = Math.max(pts.length * COL, 1);
  const H = TOP + PLOT_H + BOTTOM;
  const barW = 16;

  return (
    <Card title="History" right={<Seg value={bucket} options={HISTORY_BUCKETS} onChange={setBucket} />}>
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

export function Calendar({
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
  const first = startOfWeek(Math.min(stats.start, t - 7 * 30), firstWeekday);
  const weeks = Math.floor((t - first) / 7) + 1;
  const top = 18;
  const H = top + STEP * 7;
  const width = weeks * STEP;
  const isNum = stats.habit.type === 'number';
  const daily = dailyTarget(stats.habit);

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
      const c = checkAt(stats, day);
      let fill = 'var(--cell-empty)';
      let opacity = 1;
      if (isNum) {
        const v = valueAt(stats, day);
        if (v !== undefined) {
          fill = color;
          opacity = c === C_YES ? 1 : stats.habit.targetType === 'atMost' ? 0.3 : 0.2 + 0.6 * Math.min(1, daily > 0 ? v / daily : 1);
        }
      } else if (c === C_YES) fill = color;
      else if (c === C_AUTO) [fill, opacity] = [color, 0.45];
      else if (c === C_SKIP) [fill, opacity] = [color, 0.2];
      const strong = fill === color && opacity > 0.4;
      const x = w * STEP;
      const y = top + r * STEP;
      cells.push(
        <g key={day} onClick={() => onTap(day)} className="cal-cell">
          <rect x={x} y={y} width={CELL} height={CELL} rx={4} fill={fill} opacity={opacity} />
          {c === C_SKIP && <path d={`M${x + 6} ${y + CELL - 6}L${x + CELL - 6} ${y + 6}`} stroke={color} strokeWidth={1.5} opacity={0.7} />}
          <text x={x + CELL / 2} y={y + CELL / 2 + 3.5} textAnchor="middle" className={strong ? 'cal-num on' : 'cal-num'} style={day === t && !strong ? { fill: color, fontWeight: 700 } : undefined}>
            {dayDate(day).getUTCDate()}
          </text>
        </g>,
      );
    }
  }

  return (
    <Card title="Calendar">
      <div className="chart-row">
        <ScrollEnd resetKey={stats.habit.id}>
          <svg width={width} height={H} className="chart">
            {months}
            {cells}
          </svg>
        </ScrollEnd>
        <svg width={34} height={H} className="chart axis">
          {Array.from({ length: 7 }, (_, r) => (
            <text key={r} x={4} y={top + r * STEP + CELL / 2 + 4} className="axis-text">
              {fmtDay(firstWeekday + r + 3, { weekday: 'short' })}
            </text>
          ))}
        </svg>
      </div>
      <p className="muted small">Tap a day to {stats.habit.tapCount ? 'add one' : isNum ? 'enter a value' : 'toggle it'}.</p>
    </Card>
  );
}

export function Streaks({ stats, color }: { stats: Stats; color: string }) {
  const list = useMemo(() => bestStreaks(stats, 10), [stats]);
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
              <div className="streak-bar" style={{ width: `${Math.max(14, (s.length / max) * 100)}%`, background: color, opacity: s.length === max ? 1 : 0.75 }}>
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

