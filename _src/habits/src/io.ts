import { dayToKey, keyToDay, today } from './date';
import { sanitizeState } from './store';
import { ENTRY_SKIP, ENTRY_YES, type AppState } from './types';

async function saveFile(name: string, mime: string, text: string) {
  const file = new File([text], name, { type: mime });
  // On iPhone the share sheet ("Save to Files") is far nicer than a download.
  if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJSON(state: AppState) {
  return saveFile(`habits-backup-${dayToKey(today())}.json`, 'application/json', JSON.stringify(state, null, 2));
}

export async function readBackup(file: File): Promise<AppState> {
  return sanitizeState(JSON.parse(await file.text()));
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** One row per day (newest first), one column per habit. Y = done, S = skipped, numbers as-is. */
export function exportCSV(state: AppState) {
  const habits = [...state.habits].sort((a, b) => a.position - b.position);
  let first = today();
  for (const h of habits) for (const k of Object.keys(state.entries[h.id] ?? {})) first = Math.min(first, keyToDay(k));
  const lines = [['Date', ...habits.map((h) => h.name)].map(csvCell).join(',')];
  for (let d = today(); d >= first; d--) {
    const k = dayToKey(d);
    const row = habits.map((h) => {
      const v = state.entries[h.id]?.[k];
      if (v === undefined) return '';
      if (h.type === 'number') return String(v);
      return v === ENTRY_YES ? 'Y' : v === ENTRY_SKIP ? 'S' : '';
    });
    lines.push([k, ...row].join(','));
  }
  return saveFile(`habits-${dayToKey(today())}.csv`, 'text/csv', lines.join('\n') + '\n');
}
