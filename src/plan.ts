import type { Bucket } from './types';
import type { Milestone } from './timeline';
import type { IsoDate } from './dates';

/**
 * Answers "can I actually afford this, and when?" for every bucket.
 *
 * The cash floor comes off the top, then must-pays are funded, then
 * nice-to-haves in row order. A dated bucket only needs its money by its date: a
 * refund landing in March can pay for something in April.
 */

export type Funding =
  | { kind: 'covered' }
  /** Not affordable on its date (or today, if undated), but from this one on. */
  | { kind: 'wait'; until: IsoDate }
  /** Never affordable within the plan; `by` is the gap at the very end. */
  | { kind: 'short'; by: number };

export function fundBuckets(
  milestones: readonly Milestone[],
  buckets: readonly Bucket[],
): Map<string, Funding> {
  const today = milestones[0]!.date;
  // Anything dated today or earlier is already out of the Today figure.
  const open = buckets.filter((b) => b.date === null || b.date > today);

  // Undated buckets are funded below, so only the floor is taken off here.
  const floor = milestones[0]!.kept - open.reduce((sum, b) => sum + (b.date === null ? b.amount : 0), 0);

  // Everything that will have come in by each date, before paying for anything.
  const pool = milestones.map(
    (m) => m.onHand - floor + open.reduce((sum, b) => sum + (b.date !== null && b.date <= m.date ? b.amount : 0), 0),
  );
  const roomFrom = (index: number) => Math.min(...pool.slice(index));
  const takeFrom = (index: number, amount: number) => {
    for (let i = index; i < pool.length; i += 1) pool[i]! -= amount;
  };

  const result = new Map<string, Funding>();
  const ranked = [...open.filter((b) => b.priority === 'must'), ...open.filter((b) => b.priority === 'want')];

  for (const bucket of ranked) {
    const due = bucket.date === null ? 0 : milestones.findIndex((m) => m.date >= bucket.date!);
    let funded = due;
    while (funded < pool.length && roomFrom(funded) < bucket.amount) funded += 1;

    if (funded === due || bucket.amount === 0) result.set(bucket.id, { kind: 'covered' });
    else if (funded < pool.length) result.set(bucket.id, { kind: 'wait', until: milestones[funded]!.date });
    else result.set(bucket.id, { kind: 'short', by: bucket.amount - Math.max(pool[pool.length - 1]!, 0) });

    // A must-pay comes out on its date regardless. A nice-to-have waits, and one
    // that never fits steps aside rather than blocking the smaller ones below it.
    if (bucket.priority === 'must') takeFrom(due, bucket.amount);
    else if (funded < pool.length) takeFrom(funded, bucket.amount);
  }
  return result;
}

export type SellPoint = { date: IsoDate; isToday: boolean; amount: number };

/**
 * When cash alone stops being enough: the first date it can't pay what's due
 * while keeping the floor and undated buckets in cash, and the date that gap peaks.
 * Null when shares never need selling, or when there are none to sell.
 */
export function sellToCover(milestones: readonly Milestone[]): { first: SellPoint; peak: SellPoint } | null {
  const gaps = milestones
    // Can't sell more than there is; any gap beyond that shows up as short.
    .map((m) => ({ date: m.date, isToday: m.isToday, amount: Math.min(m.kept - m.cash, m.shares) }))
    .filter((gap) => gap.amount > 0);
  if (gaps.length === 0) return null;
  return { first: gaps[0]!, peak: gaps.reduce((a, b) => (b.amount > a.amount ? b : a)) };
}
