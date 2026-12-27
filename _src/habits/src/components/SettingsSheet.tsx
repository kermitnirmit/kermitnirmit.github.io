import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { DAY_START_OPTIONS, fmtTime, type Day } from '../date';
import { exportCSV, exportJSON, readBackup } from '../io';
import type { Stats } from '../model';
import { disablePush, enablePush, pushStatus, sendTestPush } from '../push';
import { actions } from '../store';
import type { AppState, SortMode, Theme } from '../types';
import { BackupSection } from './BackupSection';
import { EditGroup } from './EditGroup';
import { IconButton, Modal, Seg } from './ui';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="setting-row">
      <span>{label}</span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Reminders({ state, stats, today }: { state: AppState; stats: Map<string, Stats>; today: Day }) {
  const [status, setStatus] = useState(pushStatus);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const withReminder = state.habits.filter((h) => !h.archived && h.reminder).length;

  const run = async (f: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
      if (ok) setMsg({ text: ok });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
      setStatus(pushStatus());
    }
  };
  const turnOn = (e: FormEvent) => {
    e.preventDefault();
    void run(() => enablePush(key, { state, stats, today }), 'Reminders are on. Sending a test notification…').then(() =>
      pushStatus() === 'on' ? run(sendTestPush, 'Reminders are on. A test notification is on its way.') : undefined,
    );
  };

  return (
    <>
      <div className="menu-label">Reminders</div>
      {status === 'unsupported' && <p className="muted small">This browser can’t show notifications.</p>}
      {status === 'needs-install' && (
        <p className="muted small">On iPhone, reminders need the Home Screen app: tap Share → Add to Home Screen, then open Habits from there.</p>
      )}
      {status === 'denied' && <p className="muted small">Notifications are blocked for Habits. On iPhone, allow them in Settings → Notifications → Habits.</p>}
      {status === 'off' && (
        <form className="reminder-form" onSubmit={turnOn}>
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Setup key"
            aria-label="Setup key"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button className="btn primary" disabled={busy}>
            Turn on
          </button>
        </form>
      )}
      {status === 'on' && (
        <>
          <p className="muted small">
            On for this device. {withReminder ? `${withReminder} habit${withReminder === 1 ? ' has' : 's have'} a reminder.` : 'Set a reminder time when editing a habit.'}
          </p>
          <button className="menu-item" disabled={busy} onClick={() => run(sendTestPush, 'Test notification sent.')}>
            Send a test notification
          </button>
          <button className="menu-item" disabled={busy} onClick={() => run(disablePush, 'Reminders are off for this device.')}>
            Turn off on this device
          </button>
        </>
      )}
      {msg && <p className={`small ${msg.error ? 'error' : 'muted'}`}>{msg.text}</p>}
    </>
  );
}

export function SettingsSheet({
  state,
  stats,
  today,
  onClose,
  onReorder,
}: {
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
  onClose: () => void;
  onReorder: () => void;
}) {
  const s = state.settings;
  const set = actions.setSettings;
  const fileRef = useRef<HTMLInputElement>(null);
  const [newGroup, setNewGroup] = useState(false);

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const next = await readBackup(f);
      if (confirm(`Replace ALL current data with the ${next.habits.length} habit(s) in this backup?`)) {
        actions.replaceAll(next);
        onClose();
      }
    } catch (err) {
      alert(`Could not read backup: ${(err as Error).message}`);
    }
  };

  return (
    <Modal onClose={onClose} title="Settings" customHeader>
      <header className="settings-head">
        <h3 className="sheet-title">Settings</h3>
        <IconButton name="close" label="Close settings" className="square" onClick={onClose} />
      </header>
      <Row label="Sort by">
        <select value={s.sort === 'status' ? 'manual' : s.sort} onChange={(e) => set({ sort: e.target.value as SortMode })}>
          <option value="manual">Manual</option>
          <option value="name">Name</option>
          <option value="color">Color</option>
          <option value="score">Score</option>
        </select>
      </Row>
      <Switch label="Hide completed" checked={s.hideCompleted} onChange={(v) => set({ hideCompleted: v })} />
      <Switch label="Show archived" checked={s.showArchived} onChange={(v) => set({ showArchived: v })} />
      <Row label="Theme">
        <Seg<Theme>
          value={s.theme}
          options={[
            ['system', 'Auto'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ]}
          onChange={(v) => set({ theme: v })}
        />
      </Row>
      <Row label="Day starts at">
        <select aria-label="Day starts at" value={s.dayStart} onChange={(e) => set({ dayStart: Number(e.target.value) })}>
          {DAY_START_OPTIONS.map((hour) => (
            <option key={hour} value={hour}>{hour === 0 ? 'Midnight' : fmtTime(`${hour}:00`)}</option>
          ))}
        </select>
      </Row>
      {s.dayStart > 0 && (
        <p className="muted small">Check-ins before {fmtTime(`${s.dayStart}:00`)} count toward the previous day. Saved entries stay on their original dates.</p>
      )}
      <Row label="Week starts on">
        <Seg<number>
          value={s.firstWeekday}
          options={[
            [0, 'Sun'],
            [1, 'Mon'],
          ]}
          onChange={(v) => set({ firstWeekday: v })}
        />
      </Row>
      <button
        className="menu-item"
        onClick={() => {
          set({ sort: 'manual' });
          onReorder();
          onClose();
        }}
      >
        Reorder habits and groups…
      </button>
      <button className="menu-item" onClick={() => setNewGroup(true)}>
        New group…
      </button>
      {newGroup && <EditGroup state={state} onClose={() => setNewGroup(false)} />}

      <Reminders state={state} stats={stats} today={today} />
      <BackupSection state={state} onRestored={onClose} />

      <div className="menu-label">Files</div>
      <button className="menu-item" onClick={() => exportJSON(state)}>
        Export backup (JSON)
      </button>
      <button className="menu-item" onClick={() => fileRef.current?.click()}>
        Restore from file (JSON)…
      </button>
      <button className="menu-item" onClick={() => exportCSV(state)}>
        Export spreadsheet (CSV)
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
      <p className="muted small">Your data lives on this device. Turn on Backup above, or export a file every so often.</p>
      <footer className="settings-foot">
        <button className="btn primary" type="button" onClick={onClose}>Done</button>
      </footer>
    </Modal>
  );
}
