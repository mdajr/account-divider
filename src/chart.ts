import type { Bucket } from './types';
import type { Milestone, Projection } from './timeline';
import { addDays, daysBetween, formatMonthShort, monthStarts, type IsoDate } from './dates';

/**
 * The projection chart's model, in dollars and dates — no pixels. The component
 * only maps these onto a scale, so everything that can be wrong about the
 * picture is testable here.
 *
 * The chart is the allocation bar stood on its end and laid along a date axis:
 * reserved buckets stack up from zero, the cash-on-hand line runs above them,
 * and the gap between the two is unallocated.
 */

/** How far a vest's share price is assumed to swing either way, in basis points. */
export const VEST_SWING_BPS = 2000;

/** One bucket's reservation: a flat band from today until the day it's spent. */
export type Band = {
  bucket: Bucket;
  base: number;
  top: number;
  from: IsoDate;
  /** The spend date, or the chart's end for an open-ended reserve. */
  to: IsoDate;
};

/** The state between one milestone and the next. Cash is flat across it. */
export type Step = {
  milestone: Milestone;
  index: number;
  from: IsoDate;
  to: IsoDate;
  cash: number;
  reserved: number;
  /** Cash if every vest so far came in `VEST_SWING_BPS` lower / higher. */
  low: number;
  high: number;
};

export type ChartModel = {
  start: IsoDate;
  end: IsoDate;
  bands: Band[];
  steps: Step[];
  yMin: number;
  yMax: number;
  yTicks: number[];
  hasVests: boolean;
  hasShortfall: boolean;
};

export function vestSwing(vested: number): number {
  return Math.round((vested * VEST_SWING_BPS) / 10_000);
}

/**
 * Bottom-to-top stacking order: open-ended reserves first, then dated buckets
 * with the latest spend date lowest. The next thing to be spent is always on
 * top, so paying it out removes the top band and nothing beneath ever moves.
 */
export function stackOrder(buckets: readonly Bucket[]): Bucket[] {
  const undated = buckets.filter((b) => b.date === null);
  const dated = buckets
    .map((bucket, index) => ({ bucket, index }))
    .filter(({ bucket }) => bucket.date !== null)
    .sort((a, b) => (a.bucket.date! < b.bucket.date! ? 1 : a.bucket.date! > b.bucket.date! ? -1 : a.index - b.index))
    .map(({ bucket }) => bucket);
  return [...undated, ...dated];
}

/** Room after the last event so its step is visible rather than a sliver at the edge. */
function endPadding(spanDays: number): number {
  return Math.max(14, Math.round(spanDays * 0.08));
}

export function buildChart(projection: Projection): ChartModel {
  const { milestones } = projection;
  const first = milestones[0]!;
  const last = milestones[milestones.length - 1]!;
  const start = first.date;
  const end = addDays(last.date, endPadding(daysBetween(start, last.date)));

  let base = 0;
  const bands: Band[] = stackOrder(first.pending.filter((b) => b.amount > 0)).map((bucket) => {
    const band = { bucket, base, top: base + bucket.amount, from: start, to: bucket.date ?? end };
    base += bucket.amount;
    return band;
  });

  const steps: Step[] = milestones.map((milestone, index) => {
    const swing = vestSwing(milestone.vested);
    return {
      milestone,
      index,
      from: milestone.date,
      to: milestones[index + 1]?.date ?? end,
      cash: milestone.cash,
      reserved: milestone.derived.allocated,
      low: milestone.cash - swing,
      high: milestone.cash + swing,
    };
  });

  const lowest = Math.min(0, ...steps.map((s) => s.low));
  const highest = Math.max(...steps.map((s) => Math.max(s.high, s.reserved)));
  const { min: yMin, max: yMax, ticks: yTicks } = niceScale(lowest, highest > lowest ? highest : lowest + 1000);

  return {
    start,
    end,
    bands,
    steps,
    yMin,
    yMax,
    yTicks,
    hasVests: milestones.some((m) => m.vested > 0),
    hasShortfall: milestones.some((m) => m.derived.isOverAllocated),
  };
}

/** Round-number ticks covering [min, max], about `target` intervals of them. */
export function niceScale(min: number, max: number, target = 5): { min: number; max: number; ticks: number[] } {
  const rough = Math.max((max - min) / target, 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let i = 0; lo + i * step <= hi + step / 1000; i += 1) ticks.push(Math.round(lo + i * step));
  return { min: Math.round(lo), max: Math.round(hi), ticks };
}

export type XTick = { date: IsoDate; label: string };

/**
 * Month ticks that fit `maxTicks`, on round months (every 1, 2, 3, 6 or 12).
 * The year is printed on the first tick and wherever it changes, so a long
 * range reads `Oct 2026 · Jan 2027 · Apr` without repeating itself.
 */
export function monthTicks(
  start: IsoDate,
  end: IsoDate,
  maxTicks: number,
  /** Drops ticks the caller has no room for, before the year is assigned. */
  keep: (date: IsoDate) => boolean = () => true,
): XTick[] {
  const months = daysBetween(start, end) / 30.44;
  const step = [1, 2, 3, 6, 12].find((s) => months / s <= maxTicks) ?? 12;
  let dates = monthStarts(start, end, step);
  if (dates.length > maxTicks) {
    const every = Math.ceil(dates.length / Math.max(maxTicks, 1));
    dates = dates.filter((_, i) => i % every === 0);
  }
  dates = dates.filter(keep);

  let lastYear = '';
  return dates.map((date) => {
    const year = date.slice(0, 4);
    const label =
      step === 12 ? year : year !== lastYear ? `${formatMonthShort(date)} ${year}` : formatMonthShort(date);
    lastYear = year;
    return { date, label };
  });
}

/** The milestone where unallocated bottoms out — the earliest, on a tie. */
export function lowestPoint(milestones: readonly Milestone[]): Milestone {
  return milestones.reduce((low, m) => (m.derived.unallocated < low.derived.unallocated ? m : low));
}

/**
 * The run of consecutive short milestones around `at`: from the first short
 * date to the date it recovers, or null when it never does within the plan.
 */
export function shortfallRun(
  milestones: readonly Milestone[],
  at: Milestone,
): { from: IsoDate; until: IsoDate | null } {
  let i = milestones.indexOf(at);
  while (i > 0 && milestones[i - 1]!.derived.isOverAllocated) i -= 1;
  let j = milestones.indexOf(at);
  while (j < milestones.length && milestones[j]!.derived.isOverAllocated) j += 1;
  return { from: milestones[i]!.date, until: milestones[j]?.date ?? null };
}

/** Unallocated at its lowest if every vest came in `VEST_SWING_BPS` lower. */
export function lowestWithVestDrop(milestones: readonly Milestone[]): number {
  return Math.min(...milestones.map((m) => m.derived.unallocated - vestSwing(m.vested)));
}
