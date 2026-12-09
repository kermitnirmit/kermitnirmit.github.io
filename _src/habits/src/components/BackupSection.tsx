import { useState, type FormEvent } from 'react';
import { backupNow, disableBackup, enableBackup, listBackups, openBackup, useBackupConfig, type BackupInfo } from '../backup';
import { getSetupKey } from '../server';
import { actions } from '../store';
import type { AppState } from '../types';

function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

const keyInput = (value: string, set: (v: string) => void) => (
  <input
    value={value}
    onChange={(e) => set(e.target.value)}
    placeholder="Setup key"
    aria-label="Setup key"
    autoCapitalize="none"
    autoCorrect="off"
    spellCheck={false}
    className="mono"
  />
);

export function BackupSection({ state, onRestored }: { state: AppState; onRestored: () => void }) {
  const cfg = useBackupConfig();
  const savedKey = getSetupKey();
  const [mode, setMode] = useState<'idle' | 'setup' | 'restore'>('idle');
  const [key, setKey] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [list, setList] = useState<BackupInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const setupKey = savedKey ?? key;

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const turnOn = (e: FormEvent) => {
    e.preventDefault();
    if (pass !== pass2) return setMsg({ text: 'The passphrases don’t match.', error: true });
    void run(async () => {
      await enableBackup(setupKey, pass, state);
      setMode('idle');
      setPass('');
      setPass2('');
      setMsg({ text: 'Backup is on. First backup saved.' });
    });
  };

  const find = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const all = await listBackups(setupKey);
      if (!all.length) throw new Error('No backups saved yet.');
      setList(all);
    });
  };

  const restore = (b: BackupInfo) =>
    run(async () => {
      let opened;
      try {
        opened = await openBackup(setupKey, pass, b.name);
      } catch (e) {
        // Most likely a mistyped passphrase: go back so it can be fixed.
        setList(null);
        throw e;
      }
      const n = opened.state.habits.length;
      const checks = Object.values(opened.state.entries).reduce((t, e) => t + Object.keys(e).length, 0);
      const ok = confirm(
        `Replace ALL habits and history on this device with this backup?\n\nSaved ${ago(opened.savedAt)}: ${n} habit${n === 1 ? '' : 's'}, ${checks} logged day${checks === 1 ? '' : 's'}.`,
      );
      if (!ok) return;
      await opened.use();
      actions.replaceAll(opened.state);
      onRestored();
    });

  const cancel = () => {
    setMode('idle');
    setList(null);
    setPass('');
    setPass2('');
    setMsg(null);
  };

  return (
    <>
      <div className="menu-label">Backup</div>

      {mode === 'idle' && !cfg.on && (
        <>
          <p className="muted small">
            Saves your habits to your server automatically, encrypted on this phone with a passphrase only you know. Without the passphrase
            nobody can read it, and it can’t be recovered if you forget it.
          </p>
          <button className="menu-item" onClick={() => setMode('setup')}>
            Turn on backup…
          </button>
          <button className="menu-item" onClick={() => setMode('restore')}>
            Restore from backup…
          </button>
        </>
      )}

      {mode === 'idle' && cfg.on && (
        <>
          <p className={`small ${cfg.error ? 'error' : 'muted'}`}>
            {cfg.error ? `Last backup failed: ${cfg.error}` : `On. Last backup ${cfg.lastAt ? ago(cfg.lastAt) : 'never'}.`}
          </p>
          <button className="menu-item" disabled={busy} onClick={() =>
              run(async () => {
                await backupNow(state);
                setMsg({ text: 'Backed up.' });
              })
            }>
            Back up now
          </button>
          <button className="menu-item" onClick={() => setMode('restore')}>
            Restore from backup…
          </button>
          <button
            className="menu-item"
            disabled={busy}
            onClick={() => confirm('Stop backing up from this device? Saved backups stay on the server.') && run(() => disableBackup(false))}
          >
            Turn off backup
          </button>
          <button
            className="menu-item danger"
            disabled={busy}
            onClick={() => confirm('Turn off backup and delete every saved backup from the server? This cannot be undone.') && run(() => disableBackup(true))}
          >
            Turn off and delete saved backups
          </button>
        </>
      )}

      {mode === 'setup' && (
        <form className="stack-form" onSubmit={turnOn}>
          {!savedKey && keyInput(key, setKey)}
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="New passphrase" aria-label="New passphrase" autoComplete="new-password" />
          <input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} placeholder="Passphrase again" aria-label="Passphrase again" autoComplete="new-password" />
          <p className="muted small">Write it down somewhere safe. You’ll need it to restore onto a new phone.</p>
          <div className="actions">
            <span className="spacer" />
            <button type="button" className="btn" onClick={cancel}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Encrypting…' : 'Turn on'}
            </button>
          </div>
        </form>
      )}

      {mode === 'restore' && !list && (
        <form className="stack-form" onSubmit={find}>
          {!savedKey && keyInput(key, setKey)}
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Backup passphrase" aria-label="Backup passphrase" autoComplete="current-password" />
          <div className="actions">
            <span className="spacer" />
            <button type="button" className="btn" onClick={cancel}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || !pass}>
              Find backups
            </button>
          </div>
        </form>
      )}

      {mode === 'restore' && list && (
        <>
          <p className="muted small">Pick one to restore. Dated copies are kept for 35 days.</p>
          {list.map((b) => (
            <button key={b.name} className="menu-item backup-row" disabled={busy} onClick={() => restore(b)}>
              <span>{b.name === 'latest' ? 'Latest' : b.name}</span>
              <span className="muted small">{ago(b.at)}</span>
            </button>
          ))}
          <button className="menu-item" onClick={cancel}>
            Cancel
          </button>
        </>
      )}

      {busy && mode === 'restore' && list && <p className="muted small">Decrypting…</p>}
      {msg && <p className={`small ${msg.error ? 'error' : 'muted'}`}>{msg.text}</p>}
    </>
  );
}
