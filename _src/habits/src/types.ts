export type HabitType = 'yesno' | 'number';
export type TargetType = 'atLeast' | 'atMost';
export type SortMode = 'manual' | 'name' | 'color' | 'score' | 'status';
export type Theme = 'system' | 'light' | 'dark';

export interface Habit {
  id: string;
  name: string;
  question: string;
  notes: string;
  color: number; // index into PALETTE
  type: HabitType;
  /** Yes/no habits: `freqNum` times every `freqDen` days. Number habits: target is per `freqDen` days. */
  freqNum: number;
  freqDen: number;
  target: number;
  targetType: TargetType;
  unit: string;
  /** Number habits only: tap a day to add one (0 → 1 → … → target → 0), e.g. "brush teeth 2× a day". */
  tapCount: boolean;
  /** Daily notification time, or null for none. */
  reminder: Reminder | null;
  archived: boolean;
  position: number;
  createdAt: string; // YYYY-MM-DD
}

export interface Reminder {
  /** Local time, "HH:MM" (24-hour). */
  time: string;
  /** Weekdays it fires on: bit 0 = Sunday … bit 6 = Saturday. */
  days: number;
}

/** Stored values per day (YYYY-MM-DD). Yes/no habits store ENTRY_YES / ENTRY_SKIP; number habits store the amount. */
export type Entries = Record<string, number>;

export const ENTRY_YES = 2;
export const ENTRY_SKIP = 3;

export interface Settings {
  theme: Theme;
  firstWeekday: number; // 0 = Sunday, 1 = Monday
  sort: SortMode;
  showArchived: boolean;
  hideCompleted: boolean;
}

export interface AppState {
  version: 1;
  habits: Habit[];
  entries: Record<string, Entries>;
  settings: Settings;
}
