import { useState } from 'react';
import { fmtDay, type Day } from '../date';
import { actions } from '../store';
import type { Habit } from '../types';
import { Modal } from './ui';

export function NumberPrompt({ habit, day, current, onClose }: { habit: Habit; day: Day; current?: number; onClose: () => void }) {
  const [v, setV] = useState(current !== undefined ? String(current) : '');
  const save = () => {
    const n = parseFloat(v.replace(',', '.'));
    actions.setEntry(habit.id, day, Number.isFinite(n) ? n : null);
    onClose();
  };
  const bump = (d: number) => setV((cur) => String(Math.max(0, Math.round(((parseFloat(cur) || 0) + d) * 100) / 100)));

  return (
    <Modal onClose={onClose} title={habit.name}>
      <p className="muted">{fmtDay(day, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="num-input">
          <button type="button" className="btn" onClick={() => bump(-1)}>
            −1
          </button>
          <input autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="0" aria-label="Value" />
          <button type="button" className="btn" onClick={() => bump(1)}>
            +1
          </button>
        </div>
        {habit.unit && <p className="muted center">{habit.unit}</p>}
        <div className="actions">
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              actions.setEntry(habit.id, day, null);
              onClose();
            }}
          >
            Clear
          </button>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
