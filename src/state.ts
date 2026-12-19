import type { Bucket, CashInflow, Holding, Inflow, Priority, RsuInflow } from './types';
import type { IsoDate } from './dates';
import { nextFreeSlot } from './palette';

export type Derived = {
  allocated: number;
  unallocated: number;
  isOverAllocated: boolean;
  /** Denominator for the bar: the bar always fills 100% of its track. */
  denominator: number;
};

/**
 * The split of a balance across buckets. Takes the two numbers rather than the
 * whole state so the timeline can run it on a *projected* balance and a subset
 * of buckets — the arithmetic is identical, only the inputs move.
 */
export function derive(balance: number, buckets: readonly Bucket[]): Derived {
  const allocated = buckets.reduce((sum, b) => sum + b.amount, 0);
  const unallocated = balance - allocated;
  return {
    allocated,
    unallocated,
    isOverAllocated: unallocated < 0,
    denominator: Math.max(balance, allocated),
  };
}

/** Share of `denominator` as a 0-100 number. Guards the empty/zero case. */
export function percentOf(amount: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return (amount / denominator) * 100;
}

export function createBucket(
  existing: readonly Bucket[],
  name: string,
  amount: number,
  date: IsoDate | null = null,
  priority: Priority = 'must',
): Bucket {
  return {
    id: crypto.randomUUID(),
    name,
    amount,
    note: '',
    date,
    priority,
    colorSlot: nextFreeSlot(existing.map((b) => b.colorSlot)),
    colorOverride: null,
  };
}

export function createCashInflow(name: string, date: IsoDate, amount: number): CashInflow {
  return { kind: 'cash', id: crypto.randomUUID(), name, date, amount };
}

export function createRsuInflow(
  name: string,
  date: IsoDate,
  ticker: string,
  units: number,
  taxRateBps: number,
): RsuInflow {
  return { kind: 'rsu', id: crypto.randomUUID(), name, date, ticker: normalizeTicker(ticker), units, taxRateBps };
}

/** Tickers are matched case-insensitively against the quote cache. */
export function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase();
}

export function createHolding(ticker: string, units: number, account: string): Holding {
  return { id: crypto.randomUUID(), ticker: normalizeTicker(ticker), units, account };
}

/** Add shares to the existing position in that ticker, or open one. */
export function addShares(holdings: readonly Holding[], ticker: string, units: number): Holding[] {
  const index = holdings.findIndex((h) => h.ticker === ticker);
  if (index === -1) return [...holdings, createHolding(ticker, units, '')];
  // Share counts carry four decimals; rounding stops 0.1 + 0.2 reaching storage.
  return holdings.map((h, i) =>
    i === index ? { ...h, units: Math.round((h.units + units) * 10_000) / 10_000 } : h,
  );
}

/**
 * Best guess at the shares left after sell-to-cover. Rounded down because
 * brokers sell whole shares; the real number comes from the brokerage.
 */
export function sharesAfterTax(vest: RsuInflow): number {
  return Math.floor((vest.units * (10_000 - vest.taxRateBps)) / 10_000);
}

/** Every distinct ticker held or vesting, in first-seen order. */
export function tickersIn(inflows: readonly Inflow[], holdings: readonly Holding[] = []): string[] {
  const seen: string[] = [];
  for (const { ticker } of holdings) if (ticker !== '' && !seen.includes(ticker)) seen.push(ticker);
  for (const inflow of inflows) {
    if (inflow.kind !== 'rsu' || inflow.ticker === '') continue;
    if (!seen.includes(inflow.ticker)) seen.push(inflow.ticker);
  }
  return seen;
}

/** Swap a bucket with its neighbor in the same priority group. Order is rank. */
export function moveBucket(buckets: readonly Bucket[], id: string, delta: -1 | 1): Bucket[] {
  const next = [...buckets];
  const from = next.findIndex((b) => b.id === id);
  if (from === -1) return next;
  let to = from + delta;
  while (next[to] && next[to]!.priority !== next[from]!.priority) to += delta;
  if (!next[to]) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}
