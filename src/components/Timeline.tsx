import { useState } from 'react';
import type { Quote } from '../types';
import type { Milestone, Projection } from '../timeline';
import { lowestPoint, lowestWithShareDrop, shortfallRun, SHARE_SWING_BPS } from '../chart';
import { describeDistance, formatDate, type IsoDate } from '../dates';
import { formatDollars, formatPercentBps } from '../money';
import { EventList } from './EventList';
import { keptName, Snapshot } from './Snapshot';
import { TimelineChart } from './TimelineChart';

type Props = {
  projection: Projection;
  /** The part of what's kept that is the cash floor; the rest is undated buckets. */
  floor: number;
  today: IsoDate;
  quotes: Record<string, Quote>;
};

/** Only the marks that appear, and only when there's more than one to tell apart. */
function Legend({ milestones, floor }: { milestones: readonly Milestone[]; floor: number }) {
  const { kept } = milestones[0]!;
  const undated = kept - floor;
  return (
    <ul className="legend">
      <li>
        <span className="legend-swatch cash" aria-hidden="true" />
        Cash
      </li>
      {milestones.some((m) => m.shares > 0) && (
        <li>
          <span className="legend-swatch shares" aria-hidden="true" />
          Shares, at today’s price
        </li>
      )}
      {kept > 0 && (
        <li>
          <span className="legend-floor" aria-hidden="true" />
          {floor > 0 ? `Cash floor ${formatDollars(floor)}` : 'Kept'}
          {undated > 0 && `${floor > 0 ? ' +' : ''} ${formatDollars(undated)} for buckets with no date`}
        </li>
      )}
      {milestones.some((m) => m.spare < 0) && (
        <li>
          <span className="legend-swatch short" aria-hidden="true" />
          Short
        </li>
      )}
    </ul>
  );
}

/** The one sentence the chart is there to support: how tight does it get, and when? */
function Headline({ milestones, floor }: { milestones: readonly Milestone[]; floor: number }) {
  const low = lowestPoint(milestones);
  const end = milestones[milestones.length - 1]!;
  const isShort = low.spare < 0;
  const above = low.kept === 0 ? ' to spare' : ` above ${keptName(low.kept, floor)}`;

  let text: string;
  if (isShort) {
    const run = shortfallRun(milestones, low);
    const other = milestones.find((m) => m.spare < 0 && (m.date < run.from || (run.until !== null && m.date > run.until)));
    const from = run.from === milestones[0]!.date ? 'today' : formatDate(run.from);
    text = `Short by up to ${formatDollars(-low.spare)}, from ${from} ${run.until ? `until ${formatDate(run.until)}` : 'to the end of the plan'}${other ? `, and also on ${formatDate(other.date)}` : ''}.`;
  } else if (low.isToday) {
    text = `It never gets tighter than today, with ${formatDollars(low.spare)}${above}.`;
  } else {
    text = `Tightest on ${formatDate(low.date)}, with ${formatDollars(low.spare)}${above}.`;
  }
  if (end !== low && end.spare >= 0) text += ` By ${formatDate(end.date)} that’s ${formatDollars(end.spare)}.`;

  const withDrop = lowestWithShareDrop(milestones);

  return (
    <p className={isShort ? 'timeline-headline over' : 'timeline-headline'}>
      {isShort && <span aria-hidden="true">⚠ </span>}
      {text}
      {withDrop !== low.spare && (
        <span className="timeline-headline-note">
          {' '}
          If your shares are worth {formatPercentBps(SHARE_SWING_BPS)} less, the tightest is{' '}
          <span className={withDrop < 0 ? 'over' : undefined}>{formatDollars(withDrop)}</span>.
        </span>
      )}
    </p>
  );
}

/** The table view: every figure the chart draws, one row per date. */
function Ledger({ milestones, today, quotes }: { milestones: readonly Milestone[]; today: IsoDate; quotes: Record<string, Quote> }) {
  return (
    <div className="table-wrap">
      <table className="ledger">
        <thead>
          <tr>
            <th>Date</th>
            <th>Money in / out</th>
            <th className="right">Cash</th>
            <th className="right">Shares</th>
            <th className="right">Total</th>
            <th className="right">To spare</th>
          </tr>
        </thead>
        <tbody>
          {milestones.map((m) => (
            <tr key={m.key}>
              <td className="ledger-date">
                <span className="ledger-day">{m.isToday ? 'Today' : formatDate(m.date)}</span>
                <span className="ledger-when">{m.isToday ? formatDate(m.date) : describeDistance(today, m.date)}</span>
              </td>
              <td className="ledger-events">
                {m.arrivals.length + m.departures.length > 0 ? (
                  <EventList arrivals={m.arrivals} departures={m.departures} quotes={quotes} />
                ) : (
                  <span className="muted">Starting point</span>
                )}
              </td>
              <td className={m.cash < 0 ? 'numeric over' : 'numeric'} data-label="Cash">{formatDollars(m.cash)}</td>
              <td className="numeric" data-label="Shares">{formatDollars(m.shares)}</td>
              <td className="numeric" data-label="Total">{formatDollars(m.onHand)}</td>
              <td className={m.spare < 0 ? 'numeric over' : 'numeric'} data-label="To spare">
                {m.spare < 0 && <span aria-label="Short: ">⚠ </span>}
                {formatDollars(m.spare)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Timeline({ projection, floor, today, quotes }: Props) {
  const { milestones, unpricedTickers } = projection;
  // Held by date, not position, so editing the plan doesn't move the snapshot.
  const [selectedKey, setSelectedKey] = useState('today');
  const selected = Math.max(milestones.findIndex((m) => m.key === selectedKey), 0);
  const select = (index: number) => setSelectedKey(milestones[index]!.key);

  return (
    <div>
      {milestones.length > 1 ? (
        <>
          <Headline milestones={milestones} floor={floor} />
          <Legend milestones={milestones} floor={floor} />
          <TimelineChart projection={projection} quotes={quotes} selected={selected} onSelect={select} />
          <Snapshot milestones={milestones} floor={floor} selected={selected} onSelect={select} today={today} quotes={quotes} />
          <details className="all-dates">
            <summary>Every date in a table</summary>
            <Ledger milestones={milestones} today={today} quotes={quotes} />
          </details>
        </>
      ) : (
        <p className="timeline-hint">
          Give a deposit or a bucket a date and a chart appears here: what you’d have over time, rising
          as money comes in and dropping as each bucket is paid.
        </p>
      )}

      {unpricedTickers.length > 0 && (
        <p className="timeline-note warn">
          No price yet for {unpricedTickers.join(', ')} so those shares count as $0 for now.
          Refresh prices, or type one in.
        </p>
      )}
    </div>
  );
}
