/** The personal server (worker/index.ts): reminders and encrypted backups. */

export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL || 'https://habits-push.kermitnirmit.workers.dev';

const KEY = 'habits/server/v1';
const LEGACY_PUSH_KEY = 'habits/push/v1';

/** The setup key, saved on this device once it has been entered for reminders or backup. */
export function getSetupKey(): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')?.setupKey;
    if (typeof s === 'string' && s) return s;
    const legacy = JSON.parse(localStorage.getItem(LEGACY_PUSH_KEY) ?? 'null')?.setupKey;
    return typeof legacy === 'string' && legacy ? legacy : null;
  } catch {
    return null;
  }
}

export const normalizeKey = (k: string) => k.trim().toLowerCase();

export function setSetupKey(k: string) {
  localStorage.setItem(KEY, JSON.stringify({ setupKey: normalizeKey(k) }));
}

/** Call the server; throws an Error with a readable message on failure. */
export async function api<T = Record<string, unknown>>(method: string, path: string, setupKey: string | null, body?: unknown): Promise<T> {
  if (!setupKey) throw new Error('Enter the setup key.');
  let res: Response;
  try {
    res = await fetch(SERVER_URL + path, {
      method,
      headers: { Authorization: `Bearer ${normalizeKey(setupKey)}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error('Couldn’t reach the server. Are you online?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status === 401 ? 'That setup key isn’t right.' : (data.error ?? `Server error ${res.status}`));
  return data as T;
}
