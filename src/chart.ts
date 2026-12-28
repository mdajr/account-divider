import type { Milestone, Projection } from './timeline';
import { addDays, daysBetween, formatMonthShort, monthStarts, type IsoDate } from './dates';

/**
 * The projection chart's model, in dollars and dates, plus the label layout, so
 * everything that can be wrong about the picture is testable here.
 *
 * One line: what you'd have on each date. A payment is a drop on its date and
 * nowhere else, and the only thing to compare the line with is what you keep.
 */

/** How far share prices are assumed to swing either way, in basis points. */
export const SHARE_SWING_BPS = 2000;

/** The state between one milestone and the next. Money is flat across it. */
export type Step = { milestone: Milestone; index: number; from: IsoDate; to: IsoDate };

export type ChartModel = {
  start: IsoDate;
  end: IsoDate;
  steps: Step[];
  /** The line to stay above. The same on every date. */
  kept: number;
  yMin: number;
  yMax: number;
  yTicks: number[];
};

export function shareSwing(shares: number): number {
  return Math.round((shares * SHARE_SWING_BPS) / 10_000);
}

/** Room after the last event so its step is visible rather than a sliver at the edge. */
function endPadding(spanDays: number): number {
  return Math.max(14, Math.round(spanDays * 0.08));
}

export function buildChart({ milestones }: Projection): ChartModel {
  const start = milestones[0]!.date;
  const last = milestones[milestones.length - 1]!.date;
  const end = addDays(last, endPadding(daysBetween(start, last)));
  const kept = milestones[0]!.kept;

  const steps = milestones.map((milestone, index) => ({
    milestone,
    index,
    from: milestone.date,
    to: milestones[index + 1]?.date ?? end,
  }));

  const lowest = Math.min(0, ...milestones.map((m) => m.onHand));
  const highest = Math.max(kept, ...milestones.map((m) => m.onHand));
  const { min: yMin, max: yMax, ticks: yTicks } = niceScale(lowest, highest > lowest ? highest : lowest + 1000, 4);

  return { start, end, steps, kept, yMin, yMax, yTicks };
}

/** What a date's label says: its biggest event by name, and the day's net. */
export function eventLabel(milestone: Milestone): { name: string; net: number } {
  const events = [
    ...milestone.arrivals.map(({ inflow, value }) => ({ name: inflow.name.trim() || 'Deposit', amount: value ?? 0 })),
    ...milestone.departures.map((b) => ({ name: b.name.trim() || 'Untitled', amount: -b.amount })),
  ].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const first = events[0]?.name ?? '';
  const short = first.length > 20 ? `${first.slice(0, 19).trimEnd()}…` : first;
  return {
    name: events.length > 1 ? `${short} +${events.length - 1}` : short,
    net: events.reduce((sum, e) => sum + e.amount, 0),
  };
}

export type LabelBox = { index: number; x0: number; x1: number; y0: number; y1: number; flip: boolean };

/**
 * Places event labels above the line without any two touching, biggest event
 * first. One with no room is left out: it still has its dot, and the snapshot
 * and the table below name it. Pixels in, pixels out; y grows downward.
 */
export function placeLabels(
  wanted: readonly { index: number; x: number; width: number; weight: number }[],
  /** The highest point of the line across a span. */
  lineTop: (x0: number, x1: number) => number,
  bounds: { left: number; right: number; top: number },
  height = 28,
): LabelBox[] {
  const placed: (LabelBox & { x: number })[] = [];
  for (const { index, x, width } of [...wanted].sort((a, b) => b.weight - a.weight)) {
    const flip = x + width > bounds.right;
    const x0 = flip ? x - width : x;
    const x1 = x0 + width;
    if (x0 < bounds.left) continue;
    const rest = lineTop(x0, x1) - 8;
    for (let lift = 0; lift < 4; lift += 1) {
      const y1 = rest - lift * (height + 4);
      const y0 = y1 - height;
      if (y0 < bounds.top) break;
      const clear = placed.every((p) => {
        const boxes = x0 < p.x1 + 8 && p.x0 < x1 + 8 && y0 < p.y1 && p.y0 < y1;
        // Each label hangs a leader down to its dot; neither may cross the other's text.
        const myLeader = x > p.x0 - 4 && x < p.x1 + 4 && p.y0 > y0;
        const theirLeader = p.x > x0 - 4 && p.x < x1 + 4 && y0 > p.y0;
        return !boxes && !myLeader && !theirLeader;
      });
      if (clear) {
        placed.push({ index, x, x0, x1, y0, y1, flip });
        break;
      }
    }
  }
  return placed.map(({ x: _x, ...box }) => box);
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

/** The date with the least to spare: the earliest, on a tie. */
export function lowestPoint(milestones: readonly Milestone[]): Milestone {
  return milestones.reduce((low, m) => (m.spare < low.spare ? m : low));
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
  while (i > 0 && milestones[i - 1]!.spare < 0) i -= 1;
  let j = milestones.indexOf(at);
  while (j < milestones.length && milestones[j]!.spare < 0) j += 1;
  return { from: milestones[i]!.date, until: milestones[j]?.date ?? null };
}

/** The least to spare if shares were worth `SHARE_SWING_BPS` less. */
export function lowestWithShareDrop(milestones: readonly Milestone[]): number {
  return Math.min(...milestones.map((m) => m.spare - shareSwing(m.shares)));
}
