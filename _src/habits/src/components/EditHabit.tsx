import { useState, type FormEvent } from 'react';
import { PALETTE, usePalette } from '../colors';
import { actions, getState, type HabitDraft } from '../store';
import type { Habit, HabitType, TargetType } from '../types';
import { Modal, Seg } from './ui';

type FreqMode = 'daily' | 'weekly' | 'perWeek' | 'perMonth' | 'custom';
/** What the editor offers. 'multi' is stored as a tap-to-count number habit. */
type Kind = 'yesno' | 'multi' | 'number';

const KIND_HELP: Record<Kind, string> = {
  yesno: 'Did you do it today? e.g. meditate, take vitamins.',
  multi: 'A few times a day, e.g. brush teeth morning and night. Tap once each time.',
  number: 'How much? e.g. miles run, pages read, glasses of water.',
};
const NAME_HINT: Record<Kind, string> = { yesno: 'Exercise', multi: 'Brush teeth', number: 'Run' };
const QUESTION_HINT: Record<Kind, string> = {
  yesno: 'Did you exercise today?',
  multi: 'Did you brush your teeth?',
  number: 'How many miles did you run today?',
};

function deriveMode(num: number, den: number): FreqMode {
  if (num === 1 && den === 1) return 'daily';
  if (num === 1 && den === 7) return 'weekly';
  if (den === 7) return 'perWeek';
  if (den === 30) return 'perMonth';
  return 'custom';
}

function defaultColor(): number {
  const used = new Set(getState().habits.filter((h) => !h.archived).map((h) => h.color));
  const free = PALETTE.findIndex((_, i) => !used.has(i));
  return free >= 0 ? free : getState().habits.length % PALETTE.length;
}

const toInt = (s: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(s) || lo)));

export function EditHabit({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const palette = usePalette();
  const [kind, setKind] = useState<Kind>(habit ? (habit.tapCount ? 'multi' : habit.type) : 'yesno');
  const type: HabitType = kind === 'yesno' ? 'yesno' : 'number';
  const [times, setTimes] = useState(String(habit?.tapCount ? habit.target : 2));
  const [name, setName] = useState(habit?.name ?? '');
  const [question, setQuestion] = useState(habit?.question ?? '');
  const [notes, setNotes] = useState(habit?.notes ?? '');
  const [color, setColor] = useState(habit?.color ?? defaultColor);

  const [mode, setMode] = useState<FreqMode>(habit && habit.type === 'yesno' ? deriveMode(habit.freqNum, habit.freqDen) : 'daily');
  const [n, setN] = useState(String(habit?.type === 'yesno' && habit.freqNum > 1 ? habit.freqNum : 3));
  const [m, setM] = useState(String(habit?.type === 'yesno' && mode === 'custom' ? habit.freqDen : 10));

  const [unit, setUnit] = useState(habit?.unit ?? '');
  const [target, setTarget] = useState(habit?.type === 'number' ? String(habit.target) : '');
  const [targetType, setTargetType] = useState<TargetType>(habit?.targetType ?? 'atLeast');
  const [period, setPeriod] = useState<number>(habit?.type === 'number' ? ([1, 7, 30].includes(habit.freqDen) ? habit.freqDen : 7) : 1);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    let freqNum = 1;
    let freqDen = 1;
    if (type === 'yesno') {
      if (mode === 'weekly') freqDen = 7;
      else if (mode === 'perWeek') [freqNum, freqDen] = [toInt(n, 1, 7), 7];
      else if (mode === 'perMonth') [freqNum, freqDen] = [toInt(n, 1, 30), 30];
      else if (mode === 'custom') {
        freqDen = toInt(m, 1, 365);
        freqNum = toInt(n, 1, freqDen);
      }
    } else if (kind === 'number') freqDen = period;

    const draft: HabitDraft = {
      name: name.trim(),
      question: question.trim(),
      notes: notes.trim(),
      color,
      type,
      freqNum,
      freqDen,
      target: kind === 'multi' ? toInt(times, 1, 20) : kind === 'number' ? Math.max(0, parseFloat(target.replace(',', '.')) || 0) : 1,
      targetType: kind === 'multi' ? 'atLeast' : targetType,
      unit: kind === 'multi' ? 'times' : kind === 'number' ? unit.trim() : '',
      tapCount: kind === 'multi',
    };
    if (habit) actions.updateHabit(habit.id, draft);
    else actions.addHabit(draft);
    onClose();
  };

  return (
    <Modal onClose={onClose} title={habit ? 'Edit habit' : 'New habit'}>
      <form onSubmit={save}>
        {!habit && (
          <div className="field">
            <Seg<Kind>
              value={kind}
              options={[
                ['yesno', 'Yes / No'],
                ['multi', 'Times a day'],
                ['number', 'Measurable'],
              ]}
              onChange={setKind}
            />
            <p className="muted small">{KIND_HELP[kind]}</p>
          </div>
        )}

        <div className="field">
          <label htmlFor="h-name">Name</label>
          <input id="h-name" autoFocus={!habit} value={name} onChange={(e) => setName(e.target.value)} placeholder={NAME_HINT[kind]} required />
        </div>

        <div className="field">
          <label>Color</label>
          <div className="swatches">
            {palette.map((c, i) => (
              <button
                key={c}
                type="button"
                className={`swatch ${i === color ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(i)}
                aria-label={`Color ${i + 1}`}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="h-q">Question</label>
          <input
            id="h-q"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={QUESTION_HINT[kind]}
          />
        </div>

        {kind === 'multi' && (
          <div className="field">
            <label htmlFor="h-times">Times per day</label>
            <input id="h-times" inputMode="numeric" value={times} onChange={(e) => setTimes(e.target.value)} required />
          </div>
        )}
        {kind === 'yesno' && (
          <div className="field">
            <label htmlFor="h-freq">Frequency</label>
            <select id="h-freq" value={mode} onChange={(e) => setMode(e.target.value as FreqMode)}>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
              <option value="perWeek">Times per week</option>
              <option value="perMonth">Times per month</option>
              <option value="custom">Times in a number of days</option>
            </select>
            {(mode === 'perWeek' || mode === 'perMonth' || mode === 'custom') && (
              <div className="inline-fields">
                <input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} aria-label="Times" />
                <span>{mode === 'perWeek' ? 'times per week' : mode === 'perMonth' ? 'times per month' : 'times in'}</span>
                {mode === 'custom' && (
                  <>
                    <input inputMode="numeric" value={m} onChange={(e) => setM(e.target.value)} aria-label="Days" />
                    <span>days</span>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {kind === 'number' && (
          <>
            <div className="field">
              <label>Target</label>
              <div className="inline-fields">
                <select value={targetType} onChange={(e) => setTargetType(e.target.value as TargetType)} aria-label="Target type">
                  <option value="atLeast">At least</option>
                  <option value="atMost">At most</option>
                </select>
                <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="10" aria-label="Target" required />
                <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="unit" aria-label="Unit" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="h-period">Per</label>
              <select id="h-period" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
                <option value={1}>Day</option>
                <option value={7}>Week</option>
                <option value={30}>Month</option>
              </select>
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor="h-notes">Notes</label>
          <textarea id="h-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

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
