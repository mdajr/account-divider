import { describe, expect, it } from 'vitest';
import {
  buildChart,
  lowestPoint,
  lowestWithVestDrop,
  monthTicks,
  niceScale,
  shortfallRun,
  stackOrder,
} from './chart';
import { projectTimeline } from './timeline';
import type { AppState, Bucket, Inflow, Quote } from './types';
import type { IsoDate } from './dates';

const TODAY: IsoDate = '2026-09-17';

const bucket = (name: string, amount: number, date: IsoDate | null = null): Bucket => ({
  id: name,
  name,
  amount,
  note: '',
  date,
  colorSlot: 0,
  colorOverride: null,
});

const cash = (name: string, date: IsoDate, amount: number): Inflow => ({ kind: 'cash', id: name, name, date, amount });

const vest = (name: string, date: IsoDate, units: number): Inflow => ({
  kind: 'rsu',
  id: name,
  name,
  date,
  ticker: 'ACME',
  units,
  taxRateBps: 0,
});

const quote = (priceCents: number): Quote => ({ priceCents, asOf: '2026-09-17T12:00:00.000Z', source: 'manual', via: null });

const state = (over: Partial<AppState> = {}): AppState => ({
  version: 2,
  balance: 0,
  buckets: [],
  inflows: [],
  quotes: {},
  useRelay: false,
  ...over,
});

describe('stackOrder', () => {
  it('puts open-ended reserves at the bottom and the next spend on top', () => {
    const order = stackOrder([
      bucket('Trip', 1, '2027-03-01'),
      bucket('Emergency', 1),
      bucket('Car', 1, '2027-09-01'),
      bucket('Roof', 1, '2027-01-01'),
      bucket('Buffer', 1),
    ]).map((b) => b.name);
    expect(order).toEqual(['Emergency', 'Buffer', 'Car', 'Trip', 'Roof']);
  });

  it('keeps row order between buckets spent on the same day', () => {
    const order = stackOrder([bucket('A', 1, '2027-01-01'), bucket('B', 1, '2027-01-01')]).map((b) => b.name);
    expect(order).toEqual(['A', 'B']);
  });
});

describe('buildChart', () => {
  const s = state({
    balance: 20_000,
    buckets: [bucket('Emergency', 10_000), bucket('Bathroom', 6_000, '2027-01-18'), bucket('Spent', 500, '2026-01-01')],
    inflows: [cash('Refund', '2026-11-01', 2_000)],
  });
  const model = buildChart(projectTimeline(s, TODAY));

  it('runs each band from today to its spend date, stacked without overlap', () => {
    expect(model.bands.map((b) => [b.bucket.name, b.base, b.top, b.from, b.to])).toEqual([
      ['Emergency', 0, 10_000, TODAY, model.end],
      ['Bathroom', 10_000, 16_000, TODAY, '2027-01-18'],
    ]);
  });

  it('leaves room after the last event', () => {
    expect(model.end > '2027-01-18').toBe(true);
  });

  it('lays steps end to end, one per milestone', () => {
    expect(model.steps.map((st) => [st.from, st.to, st.cash, st.reserved])).toEqual([
      [TODAY, '2026-11-01', 19_500, 16_000],
      ['2026-11-01', '2027-01-18', 21_500, 16_000],
      ['2027-01-18', model.end, 15_500, 10_000],
    ]);
  });

  it('covers every value with round ticks, from zero', () => {
    expect(model.yMin).toBe(0);
    expect(model.yMax).toBeGreaterThanOrEqual(21_500);
    expect(model.yTicks[0]).toBe(0);
    expect(model.yTicks[model.yTicks.length - 1]).toBe(model.yMax);
  });

  it('flags nothing it does not have', () => {
    expect(model.hasVests).toBe(false);
    expect(model.hasShortfall).toBe(false);
  });

  it('dips below zero when cash does', () => {
    const negative = buildChart(projectTimeline(state({ balance: 1_000, buckets: [bucket('Big', 3_000, '2027-01-01')] }), TODAY));
    expect(negative.yMin).toBeLessThan(0);
    expect(negative.yTicks).toContain(0);
    expect(negative.hasShortfall).toBe(true);
  });
});

describe('vest range', () => {
  const s = state({
    balance: 10_000,
    buckets: [bucket('House', 18_000, '2027-06-01')],
    inflows: [vest('Q1', '2027-02-15', 100)],
    quotes: { ACME: quote(10_000) }, // $100 × 100 = $10,000, nothing withheld
  });
  const projection = projectTimeline(s, TODAY);
  const model = buildChart(projection);

  it('widens the cash line by the swing on vested money only', () => {
    const afterVest = model.steps[1]!;
    expect(afterVest.cash).toBe(20_000);
    expect([afterVest.low, afterVest.high]).toEqual([18_000, 22_000]);
    expect([model.steps[0]!.low, model.steps[0]!.high]).toEqual([10_000, 10_000]);
    expect(model.hasVests).toBe(true);
  });

  it('reports the low if the shares come in lower', () => {
    // Today: 10,000 − 18,000 = −8,000. After the vest: 20,000 − 18,000 = 2,000, or 0 at −20%.
    expect(lowestPoint(projection.milestones).derived.unallocated).toBe(-8_000);
    expect(lowestWithVestDrop(projection.milestones.slice(1))).toBe(0);
  });
});

describe('lowestPoint and shortfallRun', () => {
  const s = state({
    balance: 5_000,
    buckets: [bucket('Trip', 4_000, '2027-05-01')],
    inflows: [cash('Bill', '2026-10-01', 0)],
  });

  it('finds the run of short dates around the low and when it recovers', () => {
    const shortish = state({
      balance: 1_000,
      buckets: [bucket('Car', 5_000, '2027-03-01')],
      inflows: [cash('Bonus', '2026-12-01', 2_000), cash('Refund', '2027-02-01', 3_000)],
    });
    const { milestones } = projectTimeline(shortish, TODAY);
    const low = lowestPoint(milestones);
    expect(low.isToday).toBe(true);
    expect(low.derived.unallocated).toBe(-4_000);
    expect(shortfallRun(milestones, low)).toEqual({ from: TODAY, until: '2027-02-01' });
  });

  it('says when a shortfall never recovers', () => {
    const never = state({ balance: 1_000, buckets: [bucket('Emergency', 5_000)], inflows: [cash('Gift', '2027-01-01', 100)] });
    const { milestones } = projectTimeline(never, TODAY);
    expect(shortfallRun(milestones, lowestPoint(milestones)).until).toBeNull();
  });

  it('prefers the earliest low on a tie', () => {
    const { milestones } = projectTimeline(s, TODAY);
    expect(lowestPoint(milestones).isToday).toBe(true);
  });
});

describe('niceScale', () => {
  it('rounds out to clean steps', () => {
    expect(niceScale(0, 21_500)).toEqual({ min: 0, max: 25_000, ticks: [0, 5_000, 10_000, 15_000, 20_000, 25_000] });
    expect(niceScale(-3_000, 9_000).ticks).toEqual([-5_000, -2_500, 0, 2_500, 5_000, 7_500, 10_000]);
  });

  it('survives a flat range', () => {
    expect(niceScale(0, 0).ticks.length).toBeGreaterThanOrEqual(1);
  });
});

describe('monthTicks', () => {
  it('prints the year on the first tick and when it changes', () => {
    expect(monthTicks('2026-09-17', '2027-03-20', 12).map((t) => t.label)).toEqual([
      'Oct 2026',
      'Nov',
      'Dec',
      'Jan 2027',
      'Feb',
      'Mar',
    ]);
  });

  it('steps on round months when space is short', () => {
    expect(monthTicks('2026-09-17', '2027-09-20', 5).map((t) => t.date)).toEqual([
      '2026-10-01',
      '2027-01-01',
      '2027-04-01',
      '2027-07-01',
    ]);
  });

  it('falls back to years over a long range', () => {
    expect(monthTicks('2026-09-17', '2031-02-01', 6).map((t) => t.label)).toEqual(['2027', '2028', '2029', '2030', '2031']);
  });
});

describe('monthTicks with a filter', () => {
  it('moves the year onto the first tick that survives', () => {
    expect(
      monthTicks('2026-11-05', '2027-04-20', 12, (d) => d >= '2027-01-01').map((t) => t.label),
    ).toEqual(['Jan 2027', 'Feb', 'Mar', 'Apr']);
    expect(
      monthTicks('2026-09-05', '2027-04-20', 12, (d) => d >= '2026-11-01').map((t) => t.label),
    ).toEqual(['Nov 2026', 'Dec', 'Jan 2027', 'Feb', 'Mar', 'Apr']);
  });
});
