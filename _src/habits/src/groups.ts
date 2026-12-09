/**
 * Group math. A group's score is the plain average of its habits' scores: each habit's score
 * already accounts for its own frequency, so daily and "3 a week" habits mix without one
 * dragging the other down on days it isn't expected.
 */
import { bucketStart, nextBucket, type Bucket, type Day } from './date';
import { isDone, scoreAt, type BucketPoint, type Stats } from './model';
import type { AppState, Group, Habit } from './types';

export const sortedGroups = (state: AppState): Group[] => [...state.groups].sort((a, b) => a.position - b.position);

/** A group's habits in their order (which is also the routine's order). */
export function membersOf(state: AppState, groupId: string, includeArchived = false): Habit[] {
  return state.habits.filter((h) => h.groupId === groupId && (includeArchived || !h.archived)).sort((a, b) => a.position - b.position);
}

/** Habits that existed on that day. */
const liveOn = (members: Stats[], day: Day) => members.filter((s) => s.start <= day);

export function groupScoreAt(members: Stats[], day: Day): number | null {
  const live = liveOn(members, day);
  if (!live.length) return null;
  return live.reduce((t, s) => t + scoreAt(s, day), 0) / live.length;
}

/**
 * How much of the group was on track that day, 0..1, or null before any of it existed.
 * On track = done, skipped, or (for a "3 a week" kind of habit) already covered that week:
 * the same rule as the check button on Today.
 */
export function groupDayFraction(members: Stats[], day: Day): number | null {
  const live = liveOn(members, day);
  if (!live.length) return null;
  return live.filter((s) => isDone(s, day)).length / live.length;
}

export function allDoneOn(members: Stats[], day: Day): boolean {
  return groupDayFraction(members, day) === 1;
}

export function groupStart(members: Stats[]): Day {
  return Math.min(...members.map((s) => s.start));
}

export function groupScoreBuckets(members: Stats[], bucket: Bucket, firstWeekday: number, today: Day): BucketPoint[] {
  const out: BucketPoint[] = [];
  if (!members.length) return out;
  for (let b = bucketStart(groupStart(members), bucket, firstWeekday); b <= today; ) {
    const nb = nextBucket(b, bucket);
    out.push({ start: b, value: groupScoreAt(members, Math.min(nb - 1, today)) ?? 0 });
    b = nb;
  }
  return out;
}

/** Days in the last `n` (ending today) when everything in the group was on track. */
export function perfectDays(members: Stats[], today: Day, n: number): number {
  let c = 0;
  for (let d = today - n + 1; d <= today; d++) if (allDoneOn(members, d)) c++;
  return c;
}
