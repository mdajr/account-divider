import type { Bucket, Quote } from '../types';
import type { ValuedInflow } from '../timeline';
import { formatDollars, formatPercentBps, formatPriceCents, formatUnits } from '../money';

type Props = {
  arrivals: readonly ValuedInflow[];
  departures: readonly Bucket[];
  quotes: Record<string, Quote>;
};

function arrivalDetail({ inflow }: ValuedInflow, quotes: Record<string, Quote>): string | null {
  if (inflow.kind !== 'rsu') return null;
  const quote = quotes[inflow.ticker];
  const price = quote ? formatPriceCents(quote.priceCents) : 'no price yet';
  return `${formatUnits(inflow.units)} ${inflow.ticker} @ ${price} · ${formatPercentBps(inflow.taxRateBps)} withheld`;
}

/** Money in and out on one day. The sign carries direction; figures stay in ink. */
export function EventList({ arrivals, departures, quotes }: Props) {
  if (arrivals.length === 0 && departures.length === 0) return null;

  return (
    <ul className="event-list">
      {arrivals.map((valued) => {
        const { inflow, value } = valued;
        const detail = arrivalDetail(valued, quotes);
        return (
          <li key={inflow.id} className="event in">
            <span className="event-amount">{value === null ? '+ ?' : `+ ${formatDollars(value)}`}</span>
            <span className="event-name">{inflow.name.trim() || 'Unnamed deposit'}</span>
            {detail && <span className="event-detail">{detail}</span>}
          </li>
        );
      })}
      {departures.map((bucket) => (
        <li key={bucket.id} className="event out">
          <span className="event-amount">− {formatDollars(bucket.amount)}</span>
          <span className="event-name">{bucket.name.trim() || 'Untitled'}</span>
        </li>
      ))}
    </ul>
  );
}
