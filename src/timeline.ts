import type { AppState, Bucket, Holding, Inflow, Quote } from './types';
import type { IsoDate } from './dates';
import { tickersIn } from './state';
import { rsuNetDollars } from './money';

/**
 * Projects what you have forward through a set of dated events.
 *
 * Two pots, because they behave differently: cash, and shares that have to be
 * sold first. Vests land in the shares pot; buckets are paid out of cash.
 *
 * The model is the app's existing one, run once per future date:
 *
 *   cash           = today's cash + everything deposited on or before D
 *                                 − every dated bucket spent on or before D
 *   shares         = shares owned + every vest on or before D, at today's price
 *   on hand        = cash + shares
 *   kept           = the cash floor + undated buckets
 *   spare          = on hand − kept
 *
 * A dated bucket shows up as a drop on its date, and only there: money that
 * arrives before a bill is due can pay for it, so holding the bill against
 * today's balance would report a shortfall that never happens.
 */

/** An inflow with its dollar value resolved; null when an RSU has no price. */
export type ValuedInflow = { inflow: Inflow; value: number | null };

export type Milestone = {
  /** Stable React key — the date, or `today`. */
  key: string;
  date: IsoDate;
  isToday: boolean;
  /** Money arriving on this date. On the Today row, anything back-dated. */
  arrivals: ValuedInflow[];
  /** Buckets spent on this date. On the Today row, anything back-dated. */
  departures: Bucket[];
  /** Cash plus shares at the end of this day. */
  onHand: number;
  /** Cash alone. Negative means shares have to be sold to pay for something. */
  cash: number;
  /** Shares at today's price, so the part of `onHand` that is an estimate. */
  shares: number;
  /** Buckets still held after this day, in the user's own row order. */
  pending: Bucket[];
  /** Never spent on this plan: the cash floor plus buckets with no date. */
  kept: number;
  /** `onHand` above `kept`. Negative is a real shortfall on this date. */
  spare: number;
};

export type Projection = {
  milestones: Milestone[];
  /** Tickers held or vesting but with no price yet — counted as $0. */
  unpricedTickers: string[];
};

/** Post-tax dollars for an inflow, or null when the price is still unknown. */
export function valueInflow(inflow: Inflow, quotes: Record<string, Quote>): number | null {
  if (inflow.kind === 'cash') return inflow.amount;
  const quote = quotes[inflow.ticker];
  if (!quote) return null;
  return rsuNetDollars(inflow.units, quote.priceCents, inflow.taxRateBps);
}

/** Market value of shares already owned, or null with no price. */
export function valueHolding(holding: Holding, quotes: Record<string, Quote>): number | null {
  const quote = quotes[holding.ticker];
  return quote ? rsuNetDollars(holding.units, quote.priceCents, 0) : null;
}

export function projectTimeline(state: AppState, today: IsoDate): Projection {
  const valued: ValuedInflow[] = state.inflows.map((inflow) => ({
    inflow,
    value: valueInflow(inflow, state.quotes),
  }));

  const dated = state.buckets.filter((b): b is Bucket & { date: IsoDate } => b.date !== null);

  const held = state.holdings.reduce((sum, h) => sum + (valueHolding(h, state.quotes) ?? 0), 0);

  // Every future date that changes the picture, plus today as the baseline.
  const futureDates = new Set<IsoDate>();
  for (const { inflow } of valued) if (inflow.date > today) futureDates.add(inflow.date);
  for (const bucket of dated) if (bucket.date > today) futureDates.add(bucket.date);

  const dates: IsoDate[] = [today, ...[...futureDates].sort()];

  const milestones = dates.map((date, index) => {
    const isToday = index === 0;
    // The Today row absorbs anything back-dated: money that has already moved is
    // already in the balance the user typed, so it can't also sit in the future.
    const landedHere = (eventDate: IsoDate) => (isToday ? eventDate <= date : eventDate === date);

    const received = valued
      .filter(({ inflow }) => inflow.kind === 'cash' && inflow.date <= date)
      .reduce((sum, { value }) => sum + (value ?? 0), 0);
    const spent = dated
      .filter((bucket) => bucket.date <= date)
      .reduce((sum, bucket) => sum + bucket.amount, 0);

    const vested = valued
      .filter(({ inflow }) => inflow.kind === 'rsu' && inflow.date <= date)
      .reduce((sum, { value }) => sum + (value ?? 0), 0);

    const cash = state.balance + received - spent;
    const shares = held + vested;
    const onHand = cash + shares;
    const kept = state.floor + state.buckets.reduce((sum, b) => sum + (b.date === null ? b.amount : 0), 0);
    const pending = state.buckets.filter((bucket) => bucket.date === null || bucket.date > date);

    return {
      key: isToday ? 'today' : date,
      date,
      isToday,
      arrivals: valued.filter(({ inflow }) => landedHere(inflow.date)),
      departures: dated.filter((bucket) => landedHere(bucket.date)),
      onHand,
      cash,
      shares,
      pending,
      kept,
      spare: onHand - kept,
    } satisfies Milestone;
  });

  const unpricedTickers = tickersIn(state.inflows, state.holdings).filter((t) => !state.quotes[t]);

  return { milestones, unpricedTickers };
}
