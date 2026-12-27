/**
 * Reminder notifications: subscribes this device to Web Push and keeps the reminder service
 * (worker/index.ts) told which habits have reminders and which are already done today.
 * Only habit and group names, questions, reminder times and today's done flags are sent.
 */
import { dayToKey, type Day } from './date';
import { membersOf } from './groups';
import { isDone, type Stats } from './model';
import { api, SERVER_URL, setSetupKey } from './server';
import { newId } from './store';
import type { AppState } from './types';

const KEY = 'habits/push/v1';

interface PushConfig {
  deviceId: string;
  setupKey: string;
}

export type PushStatus = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

function loadConfig(): PushConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return c && typeof c.deviceId === 'string' && typeof c.setupKey === 'string' ? c : null;
  } catch {
    return null;
  }
}

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export function pushStatus(): PushStatus {
  const capable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!capable) return isIOS() && !standalone() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return loadConfig() && Notification.permission === 'granted' ? 'on' : 'off';
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error('Reminders need the installed app (the offline service worker isn’t running here).');
  return reg;
}

const b64urlToBytes = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

const call = (method: string, path: string, setupKey: string, body?: unknown) => api(method, path, setupKey, body);

interface Snapshot {
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
}

function payload({ state, stats, today }: Snapshot, sub: PushSubscription) {
  // The worker compares completion with the calendar date the reminder fires.
  const reminderDate = (time: string) =>
    dayToKey(today + (Number(time.slice(0, 2)) < state.settings.dayStart ? 1 : 0));
  const doneToday = (id: string) => {
    const s = stats.get(id);
    return !!s && isDone(s, today);
  };
  const done: Record<string, string> = {};
  const reminders: { id: string; name: string; body: string; time: string; days: number; url: string }[] = [];
  // A routine with its own reminder stands in for its habits' reminders.
  const routineGroups = state.groups.filter((g) => g.routine && g.routineRemind);
  const covered = new Set(routineGroups.map((g) => g.id));
  for (const h of state.habits) {
    if (h.archived || !h.reminder || (h.groupId && covered.has(h.groupId))) continue;
    if (doneToday(h.id)) done[h.id] = reminderDate(h.reminder.time);
    reminders.push({ id: h.id, name: h.name, body: h.question, time: h.reminder.time, days: h.reminder.days, url: `./#/habit/${encodeURIComponent(h.id)}` });
  }
  for (const g of routineGroups) {
    const members = membersOf(state, g.id);
    if (!members.length) continue;
    const id = `group-${g.id}`;
    if (members.every((h) => doneToday(h.id))) done[id] = reminderDate(g.routine!.time);
    reminders.push({ id, name: `${g.name} routine`, body: members.map((h) => h.name).join(' · '), time: g.routine!.time, days: g.routine!.days, url: `./#/group/${encodeURIComponent(g.id)}/run` });
  }
  return {
    subscription: sub.toJSON(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    reminders,
    done,
  };
}

let lastSent = '';

/** Turn reminders on: must start from a tap (iOS only asks for permission from a user gesture). */
export async function enablePush(setupKey: string, snap: Snapshot) {
  const key = setupKey.trim().toLowerCase();
  if (!key) throw new Error('Enter the setup key.');
  // Ask first, while we're still inside the tap.
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications weren’t allowed.');
  const reg = await registration();
  const { publicKey } = await fetch(`${SERVER_URL}/vapid`).then((r) => r.json());
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with a different server key can't receive our pushes: replace it.
  const want = b64urlToBytes(publicKey);
  const have = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
  if (sub && (!have || have.length !== want.length || have.some((b, i) => b !== want[i]))) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  const cfg: PushConfig = { deviceId: loadConfig()?.deviceId ?? newId(), setupKey: key };
  const body = payload(snap, sub);
  await call('PUT', `/devices/${cfg.deviceId}`, key, body);
  localStorage.setItem(KEY, JSON.stringify(cfg));
  setSetupKey(key);
  lastSent = JSON.stringify(body);
}

export async function disablePush() {
  const cfg = loadConfig();
  localStorage.removeItem(KEY);
  lastSent = '';
  const reg = await navigator.serviceWorker.getRegistration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
  if (cfg) await call('DELETE', `/devices/${cfg.deviceId}`, cfg.setupKey).catch(() => {});
}

export async function sendTestPush() {
  const cfg = loadConfig();
  if (!cfg) throw new Error('Reminders are off.');
  await call('POST', `/devices/${cfg.deviceId}/test`, cfg.setupKey);
}

let timer: number | undefined;

/** Tell the service about changes (debounced). Safe to call on every state change. */
export function syncPush(snap: Snapshot) {
  if (pushStatus() !== 'on') return;
  window.clearTimeout(timer);
  timer = window.setTimeout(async () => {
    const cfg = loadConfig();
    if (!cfg) return;
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (!sub) return; // the browser dropped it; turning reminders on again makes a new one
      const body = payload(snap, sub);
      const json = JSON.stringify(body);
      if (json === lastSent) return;
      await call('PUT', `/devices/${cfg.deviceId}`, cfg.setupKey, body);
      lastSent = json;
    } catch (e) {
      console.warn('Reminder sync failed', e);
    }
  }, 1500);
}
