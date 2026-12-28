import type { IsoDate } from './dates';

/** A bill you can't skip, or something that waits until there's room for it. */
export type Priority = 'must' | 'want';

export type Bucket = {
  id: string;
  name: string;
  /** Whole dollars. Always a non-negative integer — never fractional. */
  amount: number;
  note: string;
  /**
   * The day the money actually leaves the account, or null when that isn't
   * decided yet, in which case it stays set aside throughout. Money that is
   * never meant to be spent is `AppState.floor`, not a bucket.
   */
  date: IsoDate | null;
  priority: Priority;
  /** 0-7 index into the categorical palette. Assigned at creation and never
   *  recomputed, so reordering or deleting never repaints the survivors. */
  colorSlot: number;
  /** Hex from the color picker; null means "use the palette slot". */
  colorOverride: string | null;
};

/** A fixed sum landing on a known day — a deposit refund, a tax refund. */
export type CashInflow = {
  kind: 'cash';
  id: string;
  name: string;
  date: IsoDate;
  /** Whole dollars, non-negative integer. */
  amount: number;
};

/**
 * A vest, valued at the latest price rather than stored as a dollar figure —
 * the whole point is that it is worth something different every time you look.
 */
export type RsuInflow = {
  kind: 'rsu';
  id: string;
  name: string;
  date: IsoDate;
  /** Uppercase, e.g. `AAPL`. */
  ticker: string;
  /** Shares vesting. Fractional allowed — brokers do hand out partial shares. */
  units: number;
  /** Withholding, in basis points (2500 = 25%). Integer, 0-10000. */
  taxRateBps: number;
};

export type Inflow = CashInflow | RsuInflow;

/** Last known share price for a ticker. Cents, so no float drift in the cache. */
export type Quote = {
  priceCents: number;
  /** ISO timestamp of when this price was captured. */
  asOf: string;
  /** A `manual` price holds for a day before live prices resume. */
  source: 'fetched' | 'manual';
};

/** Shares already owned: spendable, but only after selling them. */
export type Holding = {
  id: string;
  /** Uppercase, e.g. `AAPL`. */
  ticker: string;
  units: number;
  /** Where they're held. Free text, purely a reminder. */
  account: string;
};

export type AppState = {
  version: 4;
  /** Cash, excluding shares. Whole dollars, non-negative integer. */
  balance: number;
  /** The least cash to keep on hand at all times, e.g. an emergency fund. */
  floor: number;
  holdings: Holding[];
  buckets: Bucket[];
  inflows: Inflow[];
  /** Keyed by uppercase ticker. A cache, not user data — safe to lose. */
  quotes: Record<string, Quote>;
  /** Off means the app makes no outbound requests and prices are typed in. */
  livePrices: boolean;
};

export const emptyState = (): AppState => ({
  version: 4,
  balance: 0,
  floor: 0,
  holdings: [],
  buckets: [],
  inflows: [],
  quotes: {},
  livePrices: true,
});
