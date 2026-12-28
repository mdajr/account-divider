import { describe, expect, it } from 'vitest';
import { fundBuckets, sellToCover } from './plan';
import { projectTimeline } from './timeline';
import { emptyState, type AppState, type Bucket, type Inflow, type Priority } from './types';

const TODAY = '2026-12-19';

const bucket = (id: string, amount: number, date: string | null = null, priority: Priority = 'must'): Bucket => ({
  id, name: id, amount, note: '', date, priority, colorSlot: 0, colorOverride: null,
});
const deposit = (date: string, amount: number): Inflow => ({ kind: 'cash', id: date, name: date, date, amount });

function plan(over: Partial<AppState>) {
  const state = { ...emptyState(), ...over };
  const { milestones } = projectTimeline(state, TODAY);
  return { funding: Object.fromEntries(fundBuckets(milestones, state.buckets)), sell: sellToCover(milestones) };
}

const amzn = { id: 'h', ticker: 'AMZN', units: 100, account: '' };
const quotes = { AMZN: { priceCents: 10_000, asOf: '2026-12-19T00:00:00.000Z', source: 'fetched' as const } };

describe('fundBuckets', () => {
  it('funds must-pays before nice-to-haves, whatever the row order', () => {
    const { funding } = plan({ balance: 1000, buckets: [bucket('trip', 600, null, 'want'), bucket('rent', 800)] });
    expect(funding).toEqual({ rent: { kind: 'covered' }, trip: { kind: 'short', by: 400 } });
  });

  it('says when a nice-to-have becomes affordable', () => {
    const { funding } = plan({
      balance: 1000,
      buckets: [bucket('rent', 800), bucket('trip', 600, '2027-01-10', 'want')],
      inflows: [deposit('2027-03-01', 500)],
    });
    expect(funding.trip).toEqual({ kind: 'wait', until: '2027-03-01' });
  });

  it('lets money that arrives before the spend date pay for it', () => {
    const { funding } = plan({
      balance: 0,
      buckets: [bucket('roof', 500, '2027-04-01')],
      inflows: [deposit('2027-03-01', 500)],
    });
    expect(funding.roof).toEqual({ kind: 'covered' });
  });

  it("won't let a nice-to-have now eat money a later must-pay needs", () => {
    const { funding } = plan({
      balance: 1000,
      buckets: [bucket('trip', 600, '2027-01-10', 'want'), bucket('tax', 900, '2027-04-15')],
    });
    expect(funding).toEqual({ tax: { kind: 'covered' }, trip: { kind: 'short', by: 500 } });
  });

  it('skips a nice-to-have that never fits so a smaller one still can', () => {
    const { funding } = plan({
      balance: 500,
      buckets: [bucket('boat', 9000, null, 'want'), bucket('chair', 400, null, 'want')],
    });
    expect(funding.chair).toEqual({ kind: 'covered' });
  });

  it('never spends the cash floor', () => {
    const { funding } = plan({
      balance: 1000, floor: 700,
      buckets: [bucket('trip', 400, '2027-02-01', 'want')],
      inflows: [deposit('2027-03-01', 100)],
    });
    expect(funding).toEqual({ trip: { kind: 'wait', until: '2027-03-01' } });
  });

  it('leaves out buckets already past their date', () => {
    expect(plan({ balance: 500, buckets: [bucket('old', 100, '2026-12-01')] }).funding).toEqual({});
  });
});

describe('sellToCover', () => {
  it('finds the date cash alone runs out, keeping reserves in cash', () => {
    const { funding, sell } = plan({
      balance: 5000, holdings: [amzn], quotes,
      floor: 2000, buckets: [bucket('roof', 4000, '2027-02-01'), bucket('car', 3000, '2027-05-01')],
    });
    expect(funding.car).toEqual({ kind: 'covered' });
    expect(sell).toEqual({
      first: { date: '2027-02-01', isToday: false, amount: 1000 },
      peak: { date: '2027-05-01', isToday: false, amount: 4000 },
    });
  });

  it('is null when cash is enough, or when there are no shares', () => {
    expect(plan({ balance: 5000, holdings: [amzn], quotes, buckets: [bucket('a', 1000)] }).sell).toBeNull();
    expect(plan({ balance: 0, buckets: [bucket('a', 1000)] }).sell).toBeNull();
  });
});
