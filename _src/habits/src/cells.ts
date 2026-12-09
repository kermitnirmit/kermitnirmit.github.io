import type { Day } from './date';
import { C_AUTO, C_SKIP, C_YES, checkAt, dailyTarget, valueAt, type Stats } from './model';

/** Fill for one day square in a heatmap: the habit color at some opacity, or null for an empty day. */
export function dayFill(s: Stats, day: Day): number | null {
  const c = checkAt(s, day);
  if (s.habit.type === 'number') {
    const v = valueAt(s, day);
    if (v === undefined) return null;
    if (c === C_YES) return 1;
    if (s.habit.targetType === 'atMost') return 0.3;
    const daily = dailyTarget(s.habit);
    return 0.2 + 0.6 * Math.min(1, daily > 0 ? v / daily : 1);
  }
  if (c === C_YES) return 1;
  if (c === C_AUTO) return 0.45;
  if (c === C_SKIP) return 0.2;
  return null;
}

/** A translucent version of a hex color, for tinted backgrounds. */
export const tint = (hex: string, alpha: number) => `color-mix(in srgb, ${hex} ${Math.round(alpha * 100)}%, transparent)`;
