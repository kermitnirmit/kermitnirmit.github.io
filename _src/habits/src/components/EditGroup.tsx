import { useState, type FormEvent } from 'react';
import { useColorOf } from '../colors';
import { membersOf } from '../groups';
import { actions, newId } from '../store';
import type { AppState, Group } from '../types';
import { Icon, Modal } from './ui';

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function EditGroup({ group, state, onClose }: { group?: Group; state: AppState; onClose: () => void }) {
  const colorOf = useColorOf();
  const [name, setName] = useState(group?.name ?? '');
  const [order, setOrder] = useState<string[]>(() => (group ? membersOf(state, group.id).map((h) => h.id) : []));
  const [adding, setAdding] = useState(!group);
  const [routineOn, setRoutineOn] = useState(!!group?.routine);
  const [time, setTime] = useState(group?.routine?.time ?? '21:00');
  const [days, setDays] = useState(group?.routine?.days ?? 127);
  // A routine you're setting up for the first time starts with its own reminder on.
  const [remind, setRemind] = useState(group?.routine ? group.routineRemind : true);
  const [autoCollapse, setAutoCollapse] = useState(group?.autoCollapse ?? true);

  const byId = new Map(state.habits.map((h) => [h.id, h]));
  const groupName = new Map(state.groups.map((g) => [g.id, g.name]));
  const others = state.habits.filter((h) => !h.archived && !order.includes(h.id)).sort((a, b) => a.position - b.position);
  const fw = state.settings.firstWeekday;

  const move = (i: number, dir: -1 | 1) => {
    const next = [...order];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setOrder(next);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const routine = routineOn && days && /^\d\d:\d\d$/.test(time) ? { time, days } : null;
    actions.saveGroup(group?.id ?? newId(), { name: name.trim(), routine, routineRemind: !!routine && remind, autoCollapse }, order);
    onClose();
  };

  return (
    <Modal onClose={onClose} title={group ? 'Edit group' : 'New group'}>
      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="g-name">Name</label>
          <input id="g-name" className="name-input" autoFocus={!group} value={name} onChange={(e) => setName(e.target.value)} placeholder="Evening" maxLength={60} required />
        </div>

        <div className="field">
          <label>Habits{order.length > 1 ? ' · in this order' : ''}</label>
          <div className="pick-list">
            {order.map((hid, i) => {
              const h = byId.get(hid);
              if (!h) return null;
              return (
                <div key={hid} className="pick-row">
                  <span className="dot" style={{ background: colorOf(h.color) }} />
                  <span className="nm">{h.name}</span>
                  <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${h.name} up`}>
                    <Icon name="up" size={18} />
                  </button>
                  <button type="button" className="icon-btn" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${h.name} down`}>
                    <Icon name="down" size={18} />
                  </button>
                  <button type="button" className="icon-btn" onClick={() => setOrder(order.filter((x) => x !== hid))} aria-label={`Take ${h.name} out of the group`}>
                    <Icon name="close" size={16} />
                  </button>
                </div>
              );
            })}
            {!order.length && !adding && <p className="muted small pick-empty">No habits yet.</p>}
            {adding ? (
              <>
                {others.map((h) => (
                  <button key={h.id} type="button" className="pick-row add" onClick={() => setOrder([...order, h.id])}>
                    <span className="dot" style={{ background: colorOf(h.color) }} />
                    <span className="nm">{h.name}</span>
                    {h.groupId && <span className="muted small">from {groupName.get(h.groupId)}</span>}
                    <Icon name="plus" size={18} />
                  </button>
                ))}
                {!others.length && <p className="muted small pick-empty">Every habit is already in this group.</p>}
                {order.length > 0 && (
                  <button type="button" className="pick-more" onClick={() => setAdding(false)}>
                    Done adding
                  </button>
                )}
              </>
            ) : (
              <button type="button" className="pick-more" onClick={() => setAdding(true)}>
                + Add habits
              </button>
            )}
          </div>
        </div>

        <div className="field">
          <label className="field-switch">
            <span>Routine</span>
            <input type="checkbox" className="switch" checked={routineOn} onChange={(e) => setRoutineOn(e.target.checked)} />
          </label>
          <p className="muted small">Optional. Adds a Start button on Today that walks you through these habits in order. You can still check them off one by one.</p>
          {routineOn && (
            <div className="routine-fields">
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Routine time" required />
              <div className="weekdays" role="group" aria-label="Routine days">
                {Array.from({ length: 7 }, (_, i) => {
                  const wd = (fw + i) % 7;
                  const on = (days & (1 << wd)) !== 0;
                  return (
                    <button key={wd} type="button" className={on ? 'on' : ''} aria-pressed={on} aria-label={WEEKDAY_NAMES[wd]} onClick={() => setDays(days ^ (1 << wd))}>
                      {WEEKDAY_NAMES[wd][0]}
                    </button>
                  );
                })}
              </div>
              {days === 0 && <p className="muted small">Pick at least one day.</p>}
              <label className="field-switch">
                <span className="small-label">One reminder for the routine instead of one per habit</span>
                <input type="checkbox" className="switch" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
              </label>
            </div>
          )}
        </div>

        <div className="field">
          <label className="field-switch">
            <span className="small-label">Fold away on Today when all done</span>
            <input type="checkbox" className="switch" checked={autoCollapse} onChange={(e) => setAutoCollapse(e.target.checked)} />
          </label>
        </div>

        {group && (
          <button
            type="button"
            className="menu-item danger"
            onClick={() => {
              if (confirm(`Delete the group "${group.name}"? Its habits and their history stay.`)) {
                actions.deleteGroup(group.id);
                onClose();
              }
            }}
          >
            Delete group (keeps the habits)
          </button>
        )}

        <div className="actions">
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
