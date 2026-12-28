import type { Quote } from '../types';
import type { Milestone } from '../timeline';
import { describeDistance, formatDate, type IsoDate } from '../dates';
import { formatDollars } from '../money';
import { slotColor } from '../palette';
import { useColorMode } from '../hooks';
import { EventList } from './EventList';

type Props = {
  milestones: readonly Milestone[];
  floor: number;
  selected: number;
  onSelect: (index: number) => void;
  today: IsoDate;
  quotes: Record<string, Quote>;
};

/** What the money is being compared with, in words. */
export const keptName = (kept: number, floor: number) => (kept === floor ? 'your cash floor' : 'what you keep');

/** One date in full: what you'd have, what moved that day, and what's left to pay. */
export function Snapshot({ milestones, floor, selected, onSelect, today, quotes }: Props) {
  const mode = useColorMode();
  const m = milestones[selected]!;
  const ahead = m.pending
    .filter((b) => b.amount > 0)
    .sort((a, b) => ((a.date ?? '9999') < (b.date ?? '9999') ? -1 : 1));

  return (
    <div className="snapshot">
      <div className="snapshot-head">
        <h3>{m.isToday ? 'Today' : formatDate(m.date)}</h3>
        <span className="muted">{m.isToday ? formatDate(m.date) : describeDistance(today, m.date)}</span>
        <div className="snapshot-nav">
          <button type="button" className="quiet" disabled={selected === 0} onClick={() => onSelect(selected - 1)}>
            ← Earlier
          </button>
          <button
            type="button"
            className="quiet"
            disabled={selected === milestones.length - 1}
            onClick={() => onSelect(selected + 1)}
          >
            Later →
          </button>
        </div>
      </div>

      <dl className="snapshot-figures" aria-live="polite">
        <div>
          <dt>{m.isToday ? 'You have' : 'You’d have'}</dt>
          <dd>{formatDollars(m.onHand)}</dd>
        </div>
        {m.shares > 0 && (
          <>
            <div>
              <dt>in cash</dt>
              <dd className={m.cash < 0 ? 'over' : undefined}>{formatDollars(m.cash)}</dd>
            </div>
            <div>
              <dt>in shares</dt>
              <dd>{formatDollars(m.shares)}</dd>
            </div>
          </>
        )}
        {m.kept > 0 && (
          <div className="snapshot-spare">
            <dt>{m.spare < 0 ? 'Below' : 'Above'} {keptName(m.kept, floor)}</dt>
            <dd className={m.spare < 0 ? 'over' : undefined}>{formatDollars(Math.abs(m.spare))}</dd>
          </div>
        )}
      </dl>

      <div className="snapshot-lists">
        {m.arrivals.length + m.departures.length > 0 && (
          <div>
            <h4>{m.isToday ? 'Already counted' : 'That day'}</h4>
            <EventList arrivals={m.arrivals} departures={m.departures} quotes={quotes} />
          </div>
        )}
        <div>
          <h4>Still to pay after</h4>
          {ahead.length === 0 ? (
            <p className="muted">Nothing. Everything is paid.</p>
          ) : (
            <ul className="snapshot-ahead">
              {ahead.map((b) => (
                <li key={b.id}>
                  <span
                    className="legend-swatch"
                    style={{ background: b.colorOverride ?? slotColor(b.colorSlot, mode) }}
                    aria-hidden="true"
                  />
                  <span>{b.name.trim() || 'Untitled'}</span>
                  <span className="snapshot-amount">{formatDollars(b.amount)}</span>
                  <span className="muted">{b.date ? formatDate(b.date) : 'No date'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
