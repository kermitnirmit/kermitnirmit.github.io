import { useSyncExternalStore } from 'react';
import { DAY_START_OPTIONS, DEFAULT_DAY_START, dayToKey, isDayKey, today, type Day } from './date';
import { nextCount } from './model';
import { ENTRY_SKIP, ENTRY_YES, type AppState, type Entries, type Group, type Habit, type Reminder, type Settings } from './types';

const KEY = 'habits/state/v1';

export function defaultSettings(): Settings {
  return { theme: 'system', dayStart: DEFAULT_DAY_START, firstWeekday: 0, sort: 'manual', showArchived: false, hideCompleted: false };
}

// crypto.randomUUID only exists in secure contexts; plain-http LAN testing needs a fallback.
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const posInt = (x: unknown, d: number) => Math.max(1, Math.round(num(x, d)));

function normalizeReminder(x: unknown): Reminder | null {
  if (!isObj(x) || typeof x.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)) return null;
  const days = Math.round(num(x.days, 127)) & 127;
  return days ? { time: x.time, days } : null;
}

function normalizeHabit(raw: unknown, i: number): Habit {
  const h = isObj(raw) ? raw : {};
  const freqDen = posInt(h.freqDen, 1);
  return {
    id: str(h.id) || newId(),
    name: str(h.name, 'Habit'),
    question: str(h.question),
    notes: str(h.notes),
    color: Math.round(num(h.color, 0)),
    type: h.type === 'number' ? 'number' : 'yesno',
    freqNum: Math.min(freqDen, posInt(h.freqNum, 1)),
    freqDen,
    target: num(h.target, 1),
    targetType: h.targetType === 'atMost' ? 'atMost' : 'atLeast',
    unit: str(h.unit),
    tapCount: h.tapCount === true && h.type === 'number',
    reminder: normalizeReminder(h.reminder),
    groupId: typeof h.groupId === 'string' && h.groupId ? h.groupId : null,
    archived: h.archived === true,
    position: num(h.position, i),
    createdAt: isDayKey(h.createdAt) ? h.createdAt : dayToKey(today()),
  };
}

function normalizeGroup(raw: unknown, i: number): Group {
  const g = isObj(raw) ? raw : {};
  return {
    id: str(g.id) || newId(),
    name: str(g.name, 'Group').slice(0, 60) || 'Group',
    position: num(g.position, i),
    routine: normalizeReminder(g.routine),
    routineRemind: g.routineRemind === true,
    autoCollapse: g.autoCollapse !== false,
  };
}

/** Validates anything (localStorage, an imported file) into a well-formed AppState. Throws if hopeless. */
export function sanitizeState(raw: unknown): AppState {
  if (!isObj(raw) || !Array.isArray(raw.habits)) throw new Error('This file is not a habits backup.');
  const groups = (Array.isArray(raw.groups) ? raw.groups : []).map(normalizeGroup);
  const groupIds = new Set(groups.map((g) => g.id));
  const habits = raw.habits.map(normalizeHabit).map((h) => (h.groupId && !groupIds.has(h.groupId) ? { ...h, groupId: null } : h));
  const rawEntries = isObj(raw.entries) ? raw.entries : {};
  const entries: Record<string, Entries> = {};
  for (const h of habits) {
    const src = rawEntries[h.id];
    const out: Entries = {};
    if (isObj(src)) for (const [k, v] of Object.entries(src)) if (isDayKey(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    entries[h.id] = out;
  }
  const s = isObj(raw.settings) ? raw.settings : {};
  const d = defaultSettings();
  const settings: Settings = {
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : d.theme,
    dayStart: DAY_START_OPTIONS.find((hour) => hour === s.dayStart) ?? d.dayStart,
    firstWeekday: s.firstWeekday === 1 ? 1 : 0,
    sort: (['manual', 'name', 'color', 'score', 'status'] as const).find((x) => x === s.sort) ?? d.sort,
    showArchived: s.showArchived === true,
    hideCompleted: s.hideCompleted === true,
  };
  return { version: 1, habits, groups, entries, settings };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitizeState(JSON.parse(raw));
  } catch (e) {
    console.error('Failed to load saved state', e);
  }
  return { version: 1, habits: [], groups: [], entries: {}, settings: defaultSettings() };
}

let state: AppState = load();
const listeners = new Set<() => void>();

function commit(next: AppState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) {
    console.error(e);
    alert('Could not save your data (storage full or unavailable).');
  }
  listeners.forEach((l) => l());
}

// Keep multiple open tabs in sync.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    state = sanitizeState(JSON.parse(e.newValue));
    listeners.forEach((l) => l());
  } catch {
    /* ignore */
  }
});

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export const useAppState = () => useSyncExternalStore(subscribe, () => state);
export const getState = () => state;

export type HabitDraft = Omit<Habit, 'id' | 'position' | 'createdAt' | 'archived'>;

export const actions = {
  addHabit(draft: HabitDraft): string {
    const id = newId();
    const position = state.habits.reduce((m, h) => Math.max(m, h.position + 1), 0);
    const habit: Habit = { ...draft, id, position, archived: false, createdAt: dayToKey(today(state.settings.dayStart)) };
    commit({ ...state, habits: [...state.habits, habit], entries: { ...state.entries, [id]: {} } });
    return id;
  },

  updateHabit(id: string, patch: Partial<Habit>) {
    commit({ ...state, habits: state.habits.map((h) => (h.id === id ? { ...h, ...patch, id } : h)) });
  },

  deleteHabit(id: string) {
    const entries = { ...state.entries };
    delete entries[id];
    commit({ ...state, habits: state.habits.filter((h) => h.id !== id), entries });
  },

  setEntry(id: string, day: Day, value: number | null) {
    const cur = { ...(state.entries[id] ?? {}) };
    const k = dayToKey(day);
    if (value === null) delete cur[k];
    else cur[k] = value;
    commit({ ...state, entries: { ...state.entries, [id]: cur } });
  },

  /** Yes/no tap cycle: empty → done → skipped → empty. */
  cycle(id: string, day: Day) {
    const v = state.entries[id]?.[dayToKey(day)];
    this.setEntry(id, day, v === ENTRY_YES ? ENTRY_SKIP : v === ENTRY_SKIP ? null : ENTRY_YES);
  },

  /** Tap-to-count habits: add one, wrapping back to empty after the target. */
  bump(id: string, day: Day, target: number) {
    this.setEntry(id, day, nextCount(state.entries[id]?.[dayToKey(day)] ?? 0, target));
  },

  /** Swap a habit with its neighbour in the given (manual-order) list. */
  move(id: string, dir: -1 | 1, orderedIds: string[]) {
    const i = orderedIds.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= orderedIds.length) return;
    const order = [...orderedIds];
    [order[i], order[j]] = [order[j], order[i]];
    const rank = new Map(order.map((hid, idx) => [hid, idx]));
    const rest = state.habits.filter((h) => !rank.has(h.id)).sort((a, b) => a.position - b.position);
    rest.forEach((h, idx) => rank.set(h.id, order.length + idx));
    commit({ ...state, habits: state.habits.map((h) => ({ ...h, position: rank.get(h.id)! })) });
  },

  addGroup(name: string): string {
    const id = newId();
    const position = state.groups.reduce((m, g) => Math.max(m, g.position + 1), 0);
    const group: Group = { id, name: name.trim() || 'Group', position, routine: null, routineRemind: false, autoCollapse: true };
    commit({ ...state, groups: [...state.groups, group] });
    return id;
  },

  /**
   * Save a group and exactly which habits are in it, in order. Habits taken out go back to no
   * group; the members keep the slots they had in the overall order, reshuffled into the new one.
   */
  saveGroup(id: string, patch: Partial<Omit<Group, 'id'>>, memberIds: string[]) {
    const exists = state.groups.some((g) => g.id === id);
    const groups = exists
      ? state.groups.map((g) => (g.id === id ? { ...g, ...patch, id } : g))
      : [...state.groups, { id, name: 'Group', position: state.groups.reduce((m, g) => Math.max(m, g.position + 1), 0), routine: null, routineRemind: false, autoCollapse: true, ...patch }];
    const members = new Set(memberIds);
    const slots = state.habits
      .filter((h) => members.has(h.id))
      .map((h) => h.position)
      .sort((a, b) => a - b);
    const slotOf = new Map(memberIds.filter((hid) => state.habits.some((h) => h.id === hid)).map((hid, i) => [hid, slots[i]]));
    const habits = state.habits.map((h) => {
      if (members.has(h.id)) return { ...h, groupId: id, position: slotOf.get(h.id) ?? h.position };
      if (h.groupId === id) return { ...h, groupId: null };
      return h;
    });
    commit({ ...state, groups, habits });
  },

  deleteGroup(id: string) {
    commit({
      ...state,
      groups: state.groups.filter((g) => g.id !== id),
      habits: state.habits.map((h) => (h.groupId === id ? { ...h, groupId: null } : h)),
    });
  },

  /** Swap a group with its neighbour in the group order. */
  moveGroup(id: string, dir: -1 | 1) {
    const order = [...state.groups].sort((a, b) => a.position - b.position).map((g) => g.id);
    const i = order.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    commit({ ...state, groups: state.groups.map((g) => ({ ...g, position: order.indexOf(g.id) })) });
  },

  setSettings(patch: Partial<Settings>) {
    commit({ ...state, settings: { ...state.settings, ...patch } });
  },

  replaceAll(next: AppState) {
    commit(next);
  },
};
