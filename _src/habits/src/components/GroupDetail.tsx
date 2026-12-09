import { useEffect, useState } from 'react';
import { useColorOf } from '../colors';
import { fmtTime, fmtWeekdays, type Day } from '../date';
import { groupScoreAt, membersOf, perfectDays } from '../groups';
import { scoreAt, type Stats } from '../model';
import type { AppState } from '../types';
import { GroupHistory, GroupScoreChart } from './charts';
import { EditGroup } from './EditGroup';
import { Icon, IconButton } from './ui';

interface Props {
  id: string;
  state: AppState;
  stats: Map<string, Stats>;
  today: Day;
  onBack: () => void;
}

export function GroupDetail({ id, state, stats, today, onBack }: Props) {
  const group = state.groups.find((g) => g.id === id);
  const colorOf = useColorOf();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  useEffect(() => {
    if (!group) onBack();
  }, [group, onBack]);
  if (!group) return null;

  const habits = membersOf(state, id);
  const members = habits.map((h) => stats.get(h.id)!).filter(Boolean);
  const colors = habits.map((h) => colorOf(h.color));
  const now = groupScoreAt(members, today);
  const month = groupScoreAt(members, today - 30);
  const change = now !== null && month !== null ? Math.round((now - month) * 100) : 0;
  const perfect = members.length ? perfectDays(members, today, 30) : 0;
  const r = group.routine;

  return (
    <div className="screen detail">
      <div className="safe-top" />
      <header className="detail-head">
        <IconButton name="back" label="Back" className="square" onClick={onBack} />
        <span className="spacer" />
        <IconButton name="edit" label="Edit group" className="square" onClick={() => setEditing(true)} />
      </header>

      <main className="detail-body">
        <section className="hero">
          <div className="hero-kicker">
            Group · {habits.length} {habits.length === 1 ? 'habit' : 'habits'}
            {r && ` · Routine ${fmtTime(r.time)}${r.days === 127 ? '' : `, ${fmtWeekdays(r.days)}`}`}
          </div>
          <div className="group-hero-row">
            <h1>{group.name}</h1>
            {now !== null && (
              <span className="score" aria-label={`Score ${Math.round(now * 100)}%`}>
                {Math.round(now * 100)}
                <span>%</span>
              </span>
            )}
          </div>
          {members.length > 0 ? (
            <p className="hero-sum">
              {change > 0 ? 'Up' : change < 0 ? 'Down' : 'Flat'} <b>{Math.abs(change)}%</b> this month. Everything on track on <b>{perfect}</b> of the last 30 days.
            </p>
          ) : (
            <p className="hero-sum">No habits in this group yet. Tap the pencil to add some.</p>
          )}
        </section>

        {members.length > 0 && (
          <>
            <GroupScoreChart members={members} colors={colors} firstWeekday={state.settings.firstWeekday} today={today} />
            <GroupHistory members={members} firstWeekday={state.settings.firstWeekday} today={today} resetKey={id} />
            <section className="card member-list">
              {habits.map((h, i) => (
                <a key={h.id} className="member" href={`#/habit/${encodeURIComponent(h.id)}`}>
                  <span className="dot" style={{ background: colors[i] }} />
                  <span className="nm">{h.name}</span>
                  <span className="pc" style={{ color: colors[i] }}>
                    {Math.round(scoreAt(members[i], today) * 100)}%
                  </span>
                  <Icon name="right" size={16} className="icon" />
                </a>
              ))}
            </section>
          </>
        )}
      </main>

      {editing && <EditGroup group={group} state={state} onClose={() => setEditing(false)} />}
    </div>
  );
}
