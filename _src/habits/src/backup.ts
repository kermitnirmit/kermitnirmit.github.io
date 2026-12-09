/**
 * Automatic encrypted backups to the personal server.
 *
 * The passphrase is never stored or sent. It's turned into a non-extractable AES key, kept in
 * IndexedDB on this device, and every backup is encrypted with it before upload. Backups run
 * at most every 30 minutes, and only when something changed. Restoring on a new phone needs the
 * setup key and the passphrase.
 */
import { useSyncExternalStore } from 'react';
import { deriveKey, fromB64, isEnvelope, ITERATIONS, newSalt, open, seal, type Envelope } from './backupCrypto';
import { dayToKey, today } from './date';
import { idbDel, idbGet, idbSet } from './idb';
import { api, getSetupKey, setSetupKey } from './server';
import { sanitizeState } from './store';
import type { AppState } from './types';

const CFG = 'habits/backup/v1';
const IDB_KEY = 'backup-key';
const MIN_GAP = 30 * 60_000;

interface Config {
  on: boolean;
  lastAt?: number;
  lastHash?: string;
  error?: string;
}

interface StoredKey {
  key: CryptoKey;
  salt: Uint8Array<ArrayBuffer>;
  iter: number;
}

export interface BackupInfo {
  name: string;
  size: number;
  at: number;
}

function readCfg(): Config {
  try {
    const c = JSON.parse(localStorage.getItem(CFG) ?? 'null');
    return c && typeof c === 'object' ? c : { on: false };
  } catch {
    return { on: false };
  }
}

let cfg = readCfg();
const listeners = new Set<() => void>();
function setCfg(next: Config) {
  cfg = next;
  if (next.on) localStorage.setItem(CFG, JSON.stringify(next));
  else localStorage.removeItem(CFG);
  listeners.forEach((l) => l());
}

export const useBackupConfig = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => cfg,
  );

async function hashState(state: AppState) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(state)));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function upload(state: AppState, k: StoredKey, hash?: string) {
  const env = await seal(JSON.stringify(state), k.key, k.salt, k.iter);
  await api('PUT', `/backups/${dayToKey(today())}`, getSetupKey(), env);
  setCfg({ on: true, lastAt: Date.now(), lastHash: hash ?? (await hashState(state)) });
}

/** Turn backup on and make the first backup right away. */
export async function enableBackup(setupKey: string, passphrase: string, state: AppState) {
  if (passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
  setSetupKey(setupKey);
  const salt = newSalt();
  const k: StoredKey = { key: await deriveKey(passphrase, salt), salt, iter: ITERATIONS };
  await upload(state, k);
  await idbSet(IDB_KEY, k);
}

export async function backupNow(state: AppState) {
  const k = await idbGet<StoredKey>(IDB_KEY);
  if (!k) {
    setCfg({ on: false });
    throw new Error('Backup key missing on this device. Turn backup on again.');
  }
  try {
    await upload(state, k);
  } catch (e) {
    setCfg({ ...cfg, error: (e as Error).message });
    throw e;
  }
}

let timer: number | undefined;
let running = false;

/** Back up if something changed and the last backup is old enough. Safe to call on every change. */
export function autoBackup(state: AppState) {
  if (!cfg.on) return;
  window.clearTimeout(timer);
  const wait = Math.max(10_000, (cfg.lastAt ?? 0) + MIN_GAP - Date.now());
  timer = window.setTimeout(async () => {
    if (running || !cfg.on) return;
    running = true;
    try {
      const hash = await hashState(state);
      if (hash === cfg.lastHash) return;
      const k = await idbGet<StoredKey>(IDB_KEY);
      if (k) await upload(state, k, hash);
    } catch (e) {
      setCfg({ ...cfg, error: (e as Error).message });
    } finally {
      running = false;
    }
  }, wait);
}

export async function listBackups(setupKey: string): Promise<BackupInfo[]> {
  const { backups } = await api<{ backups: BackupInfo[] }>('GET', '/backups', setupKey);
  return backups;
}

/**
 * Decrypt a backup (throws on a wrong passphrase) without changing anything yet. Call `use()`
 * to adopt it: this device then keeps backing up to the same place with that passphrase.
 */
export async function openBackup(setupKey: string, passphrase: string, name: string) {
  const e = await api<Envelope>('GET', `/backups/${name}`, setupKey);
  if (!isEnvelope(e)) throw new Error('That backup is in a format this app doesn’t understand.');
  const salt = fromB64(e.salt);
  const key = await deriveKey(passphrase, salt, e.iter);
  const state = sanitizeState(JSON.parse(await open(e, key)));
  return {
    state,
    savedAt: e.at,
    async use() {
      setSetupKey(setupKey);
      await idbSet(IDB_KEY, { key, salt, iter: e.iter } satisfies StoredKey);
      setCfg({ on: true, lastAt: e.at, lastHash: await hashState(state) });
    },
  };
}

export async function disableBackup(deleteFromServer: boolean) {
  if (deleteFromServer) await api('DELETE', '/backups', getSetupKey());
  await idbDel(IDB_KEY);
  window.clearTimeout(timer);
  setCfg({ on: false });
}
