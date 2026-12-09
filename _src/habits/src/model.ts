import { bucketStart, keyToDay, nextBucket, startOfMonth, weekdayOf, type Bucket, type Day } from './date';
import { ENTRY_SKIP, ENTRY_YES, type Entries, type Habit } from './types';

/** Per-day display state. */
export const C_NONE = 0;
export const C_AUTO = 1; // implied by frequency (e.g. 3x/week already met)
export const C_YES = 2;
export const C_SKIP = 3;

export interface Stats {
  habit: Habit;
  start: Day;
  today: Day;
  initialScore: number;
  check: Uint8Array;
  /** Yes/no: 1 on manual check-ins. Number: the logged amount. */
  reps: Float64Array;
  has: Uint8Array;
  score: Float64Array;
}

export const dailyTarget = (h: Habit) => h.target / Math.max(1, h.freqDen);

/**
 * Score is an exponential moving average, as in Loop Habit Tracker:
 *   score = prev * m + completion * (1 - m),  m = 0.5 ^ (sqrt(freq) / 13)
 * "completion" is a rolling sum of reps over the habit's period, divided by the target.
 */
export function computeStats(habit: Habit, entries: Entries = {}, today: Day): Stats {
  let start = Math.min(today, keyToDay(habit.createdAt));
  const parsed: [Day, number][] = [];
  for (const [k, v] of Object.entries(entries)) {
    const d = keyToDay(k);
    if (!Number.isFinite(d) || d > today || !Number.isFinite(v)) continue;
    parsed.push([d, v]);
    if (d < start) start = d;
  }

  const n = today - start + 1;
  const check = new Uint8Array(n);
  const reps = new Float64Array(n);
  const has = new Uint8Array(n);
  const score = new Float64Array(n);
  const isNum = habit.type === 'number';

  for (const [d, v] of parsed) {
    const i = d - start;
    has[i] = 1;
    if (isNum) reps[i] = Math.max(0, v);
    else if (v === ENTRY_YES) {
      reps[i] = 1;
      check[i] = C_YES;
    } else if (v === ENTRY_SKIP) check[i] = C_SKIP;
  }

  const den = Math.max(1, Math.round(habit.freqDen));
  const num = isNum ? 1 : Math.min(den, Math.max(1, Math.round(habit.freqNum)));
  const freq = num / den;
  const m = Math.pow(0.5, Math.sqrt(freq) / 13);
  let initialScore = 0;

  if (isNum) {
    const daily = habit.target / den;
    const atMost = habit.targetType === 'atMost';
    const target = habit.target;
    for (let i = 0; i < n; i++) {
      if (has[i] && (atMost ? reps[i] <= daily : reps[i] > 0 && reps[i] >= daily)) check[i] = C_YES;
    }
    initialScore = atMost ? 1 : 0;
    let prev = initialScore;
    let rolling = 0;
    for (let i = 0; i < n; i++) {
      rolling += reps[i];
      if (i >= den) rolling -= reps[i - den];
      let pct: number;
      if (!atMost) pct = target > 0 ? Math.min(1, rolling / target) : 1;
      else if (target > 0) pct = Math.min(1, Math.max(0, 1 - (rolling - target) / target));
      else pct = rolling > 0 ? 0 : 1;
      prev = prev * m + pct * (1 - m);
      score[i] = prev;
    }
  } else {
    // Mark days covered by meeting the frequency as auto-yes (display + streaks only).
    if (den > 1) {
      const yes: number[] = [];
      for (let i = 0; i < n; i++) if (check[i] === C_YES) yes.push(i);
      for (let a = 0; a + num - 1 < yes.length; a++) {
        const first = yes[a];
        if (yes[a + num - 1] - first >= den) continue;
        for (let d = first; d < Math.min(n, first + den); d++) if (check[d] === C_NONE) check[d] = C_AUTO;
      }
    }
    // Non-daily habits use a doubled window to smooth irregular schedules.
    const sNum = freq < 1 ? num * 2 : num;
    const sDen = freq < 1 ? den * 2 : den;
    let prev = 0;
    let rolling = 0;
    for (let i = 0; i < n; i++) {
      rolling += reps[i];
      if (i >= sDen) rolling -= reps[i - sDen];
      if (check[i] !== C_SKIP) prev = prev * m + Math.min(1, rolling / sNum) * (1 - m);
      score[i] = prev;
    }
  }

  return { habit, start, today, initialScore, check, reps, has, score };
}

export function scoreAt(s: Stats, day: Day): number {
  if (day < s.start) return s.initialScore;
  return s.score[Math.min(day, s.today) - s.start];
}

export function checkAt(s: Stats, day: Day): number {
  return day < s.start || day > s.today ? C_NONE : s.check[day - s.start];
}

export function valueAt(s: Stats, day: Day): number | undefined {
  if (day < s.start || day > s.today || !s.has[day - s.start]) return undefined;
  return s.reps[day - s.start];
}

export function isDone(s: Stats, day: Day): boolean {
  return checkAt(s, day) !== C_NONE;
}

export function totalReps(s: Stats): number {
  let t = 0;
  for (const r of s.reps) t += r;
  return t;
}

export interface Streak {
  start: Day;
  end: Day;
  length: number;
}

/** Runs of consecutive completed (or skipped / auto) days. */
export function streaks(s: Stats): Streak[] {
  const out: Streak[] = [];
  let runStart = -1;
  for (let i = 0; i <= s.check.length; i++) {
    const on = i < s.check.length && s.check[i] !== C_NONE;
    if (on && runStart < 0) runStart = i;
    if (!on && runStart >= 0) {
      out.push({ start: s.start + runStart, end: s.start + i - 1, length: i - runStart });
      runStart = -1;
    }
  }
  return out;
}

export function bestStreaks(s: Stats, count = 10): Streak[] {
  return streaks(s)
    .sort((a, b) => b.length - a.length || b.end - a.end)
    .slice(0, count)
    .sort((a, b) => b.end - a.end);
}

export function currentStreak(s: Stats): number {
  const all = streaks(s);
  const last = all[all.length - 1];
  return last && last.end >= s.today - 1 ? last.length : 0;
}

export interface BucketPoint {
  start: Day;
  value: number;
}

export function historyBuckets(s: Stats, bucket: Bucket, firstWeekday: number): BucketPoint[] {
  const out: BucketPoint[] = [];
  for (let b = bucketStart(s.start, bucket, firstWeekday); b <= s.today; ) {
    const nb = nextBucket(b, bucket);
    let sum = 0;
    for (let d = Math.max(b, s.start); d < Math.min(nb, s.today + 1); d++) sum += s.reps[d - s.start];
    out.push({ start: b, value: sum });
    b = nb;
  }
  return out;
}

export function scoreBuckets(s: Stats, bucket: Bucket, firstWeekday: number): BucketPoint[] {
  const out: BucketPoint[] = [];
  for (let b = bucketStart(s.start, bucket, firstWeekday); b <= s.today; ) {
    const nb = nextBucket(b, bucket);
    out.push({ start: b, value: scoreAt(s, Math.min(nb - 1, s.today)) });
    b = nb;
  }
  return out;
}

/** Map of month-start day -> count of active days per weekday (index 0 = Sunday). */
export function frequencyByMonth(s: Stats): Map<Day, number[]> {
  const out = new Map<Day, number[]>();
  for (let i = 0; i < s.reps.length; i++) {
    if (s.reps[i] <= 0) continue;
    const day = s.start + i;
    const key = startOfMonth(day);
    let row = out.get(key);
    if (!row) out.set(key, (row = [0, 0, 0, 0, 0, 0, 0]));
    row[weekdayOf(day)]++;
  }
  return out;
}

/** Next value when tapping a tap-to-count day: 0 → 1 → … → target → empty (null). */
export function nextCount(current: number, target: number): number | null {
  const max = Math.max(1, Math.round(target));
  const next = Math.floor(current) + 1;
  return next > max ? null : next;
}

export function freqLabel(h: Habit): string {
  const { freqNum: n, freqDen: d } = h;
  if (h.tapCount) {
    const t = Math.round(h.target);
    return t === 1 ? 'Once a day' : `${t} times a day`;
  }
  if (h.type === 'number') {
    const per = d === 1 ? 'per day' : d === 7 ? 'per week' : d === 30 ? 'per month' : `per ${d} days`;
    return `${h.targetType === 'atMost' ? 'At most' : 'At least'} ${fmtNum(h.target)}${h.unit ? ' ' + h.unit : ''} ${per}`;
  }
  if (n === 1 && d === 1) return 'Every day';
  if (n === 1 && d === 7) return 'Every week';
  if (n === 1 && d === 30) return 'Every month';
  if (n === 1) return `Every ${d} days`;
  if (d === 7) return `${n} times per week`;
  if (d === 30) return `${n} times per month`;
  return `${n} times in ${d} days`;
}

export function fmtNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 10000) return `${Math.round(v / 1000)}k`;
  if (a >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(v * 100) / 100);
}
