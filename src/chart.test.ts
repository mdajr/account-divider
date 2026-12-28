import { describe, expect, it } from 'vitest';
import {
  buildChart,
  eventLabel,
  lowestPoint,
  lowestWithShareDrop,
  monthTicks,
  niceScale,
  placeLabels,
  shortfallRun,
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
  priority: 'must',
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

const quote = (priceCents: number): Quote => ({ priceCents, asOf: '2026-09-17T12:00:00.000Z', source: 'manual' });

const state = (over: Partial<AppState> = {}): AppState => ({
  version: 4,
  balance: 0,
  floor: 0,
  holdings: [],
  buckets: [],
  inflows: [],
  quotes: {},
  livePrices: false,
  ...over,
});

describe('buildChart', () => {
  const s = state({
    balance: 20_000,
    floor: 10_000,
    buckets: [bucket('Bathroom', 6_000, '2027-01-18'), bucket('Someday', 500), bucket('Spent', 500, '2026-01-01')],
    inflows: [cash('Refund', '2026-11-01', 2_000)],
  });
  const model = buildChart(projectTimeline(s, TODAY));

  it('lays steps end to end, one per milestone, with room after the last', () => {
    expect(model.steps.map((st) => [st.from, st.to, st.milestone.onHand])).toEqual([
      [TODAY, '2026-11-01', 19_500],
      ['2026-11-01', '2027-01-18', 21_500],
      ['2027-01-18', model.end, 15_500],
    ]);
    expect(model.end > '2027-01-18').toBe(true);
  });

  it('keeps the floor plus anything with no date', () => {
    expect(model.kept).toBe(10_500);
  });

  it('covers every value with round ticks, from zero', () => {
    expect(model.yMin).toBe(0);
    expect(model.yMax).toBeGreaterThanOrEqual(21_500);
    expect(model.yTicks[0]).toBe(0);
    expect(model.yTicks[model.yTicks.length - 1]).toBe(model.yMax);
  });

  it('dips below zero when the money does', () => {
    const negative = buildChart(projectTimeline(state({ balance: 1_000, buckets: [bucket('Big', 3_000, '2027-01-01')] }), TODAY));
    expect(negative.yMin).toBeLessThan(0);
    expect(negative.yTicks).toContain(0);
  });
});

describe('eventLabel', () => {
  it('names the biggest event of the day and nets the rest', () => {
    const { milestones } = projectTimeline(
      state({ buckets: [bucket('Car', 5_000, '2027-05-01')], inflows: [cash('Refund', '2027-05-01', 3_000)] }),
      TODAY,
    );
    expect(eventLabel(milestones[1]!)).toEqual({ name: 'Car +1', net: -2_000 });
  });
});

describe('placeLabels', () => {
  const bounds = { left: 0, right: 500, top: 0 };
  const flat = () => 200;

  it('lifts a label clear of a bigger neighbor', () => {
    const [big, small] = placeLabels(
      [{ index: 1, x: 100, width: 80, weight: 1 }, { index: 2, x: 140, width: 80, weight: 9 }],
      flat, bounds,
    );
    expect(big).toMatchObject({ index: 2, y1: 192 });
    expect(small!.index).toBe(1);
    expect(small!.y1).toBeLessThanOrEqual(big!.y0);
  });

  it('flips at the right edge and drops what has no room', () => {
    expect(placeLabels([{ index: 1, x: 480, width: 80, weight: 1 }], flat, bounds)[0]).toMatchObject({ x1: 480, flip: true });
    expect(placeLabels([{ index: 1, x: 100, width: 80, weight: 1 }], () => 20, bounds)).toEqual([]);
  });
});

describe('lowestPoint', () => {
  it("doesn't call today short for a bill that later money pays", () => {
    const { milestones } = projectTimeline(
      state({ balance: 1_000, buckets: [bucket('Car', 5_000, '2027-03-01')], inflows: [cash('Bonus', '2027-02-01', 4_500)] }),
      TODAY,
    );
    expect(lowestPoint(milestones)).toMatchObject({ date: '2027-03-01', spare: 500 });
  });

  it('prefers the earliest low on a tie', () => {
    const { milestones } = projectTimeline(state({ balance: 5_000, inflows: [cash('Nil', '2026-10-01', 0)] }), TODAY);
    expect(lowestPoint(milestones).isToday).toBe(true);
  });

  it('reports the low if the shares come in lower', () => {
    const { milestones } = projectTimeline(
      state({
        balance: 10_000,
        buckets: [bucket('House', 18_000, '2027-06-01')],
        inflows: [vest('Q1', '2027-02-15', 100)],
        quotes: { ACME: quote(10_000) }, // $100 × 100 = $10,000, nothing withheld
      }),
      TODAY,
    );
    expect(lowestPoint(milestones).spare).toBe(2_000);
    expect(lowestWithShareDrop(milestones)).toBe(0);
  });
});

describe('shortfallRun', () => {
  const short = (inflows: Inflow[]) => {
    const { milestones } = projectTimeline(
      state({ balance: 5_000, floor: 4_000, buckets: [bucket('Car', 3_000, '2026-12-01')], inflows }),
      TODAY,
    );
    return shortfallRun(milestones, lowestPoint(milestones));
  };

  it('runs from the first short date to the one it recovers on', () => {
    expect(short([cash('A', '2027-01-01', 1_000), cash('B', '2027-02-01', 3_000)])).toEqual({ from: '2026-12-01', until: '2027-02-01' });
  });

  it('says when it never recovers', () => {
    expect(short([cash('Gift', '2027-01-01', 100)]).until).toBeNull();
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
