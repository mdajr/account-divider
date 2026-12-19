import type { Bucket, Quote } from '../types';
import type { Milestone, Projection } from '../timeline';
import { lowestPoint, lowestWithShareDrop, shortfallRun, SHARE_SWING_BPS } from '../chart';
import { describeDistance, formatDate, type IsoDate } from '../dates';
import { formatDollars, formatPercentBps } from '../money';
import { slotColor } from '../palette';
import { useColorMode } from '../hooks';
import { AllocationBar } from './AllocationBar';
import { EventList } from './EventList';
import { TimelineChart } from './TimelineChart';

type Props = {
  projection: Projection;
  today: IsoDate;
  quotes: Record<string, Quote>;
};

/**
 * Identity is carried by swatch+name pairs here and in the bucket table, so a
 * band or segment is never identified by color alone. The chart's own
 * encodings — the cash line, free cash, a shortfall, the vest range — are keyed
 * alongside, and only when they appear.
 */
function Legend({ buckets, chartKeys }: { buckets: readonly Bucket[]; chartKeys: ChartKeys | null }) {
  const mode = useColorMode();
  const funded = buckets.filter((bucket) => bucket.amount > 0);
  if (funded.length === 0 && !chartKeys) return null;

  return (
    <ul className="legend">
      {funded.map((bucket) => (
        <li key={bucket.id}>
          <span
            className="legend-swatch"
            style={{ background: bucket.colorOverride ?? slotColor(bucket.colorSlot, mode) }}
            aria-hidden="true"
          />
          {bucket.name.trim() || 'Untitled'}
          {bucket.date && <span className="legend-date">→ {formatDate(bucket.date)}</span>}
        </li>
      ))}
      <li>
        <span className="legend-swatch unallocated" aria-hidden="true" />
        Free
      </li>
      {chartKeys && (
        <>
          <li>
            <span className="legend-line" aria-hidden="true" />
            Cash and shares
          </li>
          {chartKeys.shares && (
            <li>
              <span className="legend-line thin" aria-hidden="true" />
              Cash alone
            </li>
          )}
          {chartKeys.shortfall && (
            <li>
              <span className="legend-swatch short" aria-hidden="true" />
              Not covered
            </li>
          )}
          {chartKeys.shares && (
            <li>
              <span className="legend-swatch swing" aria-hidden="true" />
              Share price ±{formatPercentBps(SHARE_SWING_BPS)}
            </li>
          )}
        </>
      )}
    </ul>
  );
}

type ChartKeys = { shortfall: boolean; shares: boolean };

/** The one sentence the chart is there to support: how low does it get, and when? */
function Headline({ milestones }: { milestones: readonly Milestone[] }) {
  const low = lowestPoint(milestones);
  const { unallocated, isOverAllocated } = low.derived;
  const when = low.isToday ? 'today' : formatDate(low.date);

  let text: string;
  if (isOverAllocated) {
    const run = shortfallRun(milestones, low);
    const from = milestones[0]!.date === run.from ? 'today' : formatDate(run.from);
    const until = run.until ? `until ${formatDate(run.until)}` : 'for the rest of the plan';
    text = `Short by up to ${formatDollars(Math.abs(unallocated))} (${when}). You've set aside more than you have from ${from} ${until}.`;
  } else if (low.isToday) {
    text = `You never have less free than today's ${formatDollars(unallocated)}.`;
  } else {
    text = `Free money bottoms out at ${formatDollars(unallocated)} on ${when}.`;
  }

  const hasShares = milestones.some((m) => m.shares > 0);
  const withDrop = hasShares ? lowestWithShareDrop(milestones) : unallocated;

  return (
    <p className={isOverAllocated ? 'timeline-headline over' : 'timeline-headline'}>
      {isOverAllocated && <span aria-hidden="true">⚠ </span>}
      {text}
      {withDrop !== unallocated && (
        <span className="timeline-headline-note">
          {' '}
          If your shares are worth {formatPercentBps(SHARE_SWING_BPS)} less, the low is{' '}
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
            <th className="right">Set aside</th>
            <th className="right">Free</th>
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
              <td className="numeric" data-label="Set aside">{formatDollars(m.derived.allocated)}</td>
              <td className={m.derived.isOverAllocated ? 'numeric over' : 'numeric'} data-label="Free">
                {m.derived.isOverAllocated && <span aria-label="Short: ">⚠ </span>}
                {formatDollars(m.derived.unallocated)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Timeline({ projection, today, quotes }: Props) {
  const { milestones, unpricedTickers } = projection;
  const now = milestones[0]!;
  const ahead = milestones.length > 1;

  return (
    <div>
      <Legend
        buckets={now.pending}
        chartKeys={
          ahead
            ? { shortfall: milestones.some((m) => m.derived.isOverAllocated), shares: milestones.some((m) => m.shares > 0) }
            : null
        }
      />

      <div className="timeline-block">
        <h3 className="timeline-subhead">
          Today <span>{formatDate(now.date)}</span>
        </h3>
        <AllocationBar
          balance={now.onHand}
          cash={now.cash}
          buckets={now.pending}
          derived={now.derived}
          emptyMessage="Enter a balance or add a bucket to see the split."
        />
      </div>

      {ahead ? (
        <div className="timeline-block">
          <h3 className="timeline-subhead">Ahead</h3>
          <Headline milestones={milestones} />
          <TimelineChart projection={projection} today={today} quotes={quotes} />
          <Ledger milestones={milestones} today={today} quotes={quotes} />
        </div>
      ) : (
        <p className="timeline-hint">
          Give a deposit or a bucket a date and a chart appears here: what you have over time, with
          each bucket held until the day it's spent.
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
