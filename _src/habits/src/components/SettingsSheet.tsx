import { useRef, type ChangeEvent, type ReactNode } from 'react';
import { exportCSV, exportJSON, readBackup } from '../io';
import { actions } from '../store';
import type { AppState, SortMode, Theme } from '../types';
import { Modal, Seg } from './ui';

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

export function SettingsSheet({ state, onClose, onReorder }: { state: AppState; onClose: () => void; onReorder: () => void }) {
  const s = state.settings;
  const set = actions.setSettings;
  const fileRef = useRef<HTMLInputElement>(null);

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
    <Modal onClose={onClose} title="Settings">
      <Row label="Sort by">
        <select value={s.sort} onChange={(e) => set({ sort: e.target.value as SortMode })}>
          <option value="manual">Manual</option>
          <option value="name">Name</option>
          <option value="color">Color</option>
          <option value="score">Score</option>
          <option value="status">Status</option>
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
        Reorder habits…
      </button>

      <div className="menu-label">Data</div>
      <button className="menu-item" onClick={() => exportJSON(state)}>
        Export backup (JSON)
      </button>
      <button className="menu-item" onClick={() => fileRef.current?.click()}>
        Restore from backup…
      </button>
      <button className="menu-item" onClick={() => exportCSV(state)}>
        Export spreadsheet (CSV)
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
      <p className="muted small">Your data lives only on this device. Export a backup every so often.</p>
    </Modal>
  );
}
