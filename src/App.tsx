import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, Bucket, CashInflow, Holding, Priority, RsuInflow } from './types';
import type { IsoDate } from './dates';
import { todayIso } from './dates';
import { load, save } from './storage';
import {
  addShares,
  createBucket,
  createCashInflow,
  createHolding,
  createRsuInflow,
  moveBucket,
  tickersIn,
} from './state';
import { formatDollars } from './money';
import { lowestPoint } from './chart';
import { fundBuckets, sellToCover } from './plan';
import { projectTimeline } from './timeline';
import { refreshQuotes } from './quotes';
import { AmountInput } from './components/AmountInput';
import { BucketTable } from './components/BucketTable';
import { DataTransfer } from './components/DataTransfer';
import { CashSection, RsuSection } from './components/InflowTable';
import { Section } from './components/Section';
import { BucketToCheck, DepositToCheck, VestToCheck } from './components/Settle';
import { Prices, SharesTable } from './components/Shares';
import { Summary } from './components/Summary';
import { Timeline } from './components/Timeline';
import { Verdict } from './components/Verdict';

const sum = (amounts: readonly number[]) => amounts.reduce((total, n) => total + n, 0);

export function App() {
  const [state, setState] = useState<AppState>(load);
  const [refreshing, setRefreshing] = useState(false);
  const [failedTickers, setFailedTickers] = useState<string[]>([]);
  const [withWants, setWithWants] = useState(true);

  // Read once per mount. A session left open across midnight keeps yesterday's
  // baseline until reload, which is harmless — every figure is a projection.
  const today = useMemo<IsoDate>(() => todayIso(), []);

  useEffect(() => {
    save(state);
  }, [state]);

  const projection = useMemo(() => projectTimeline(state, today), [state, today]);
  const now = projection.milestones[0]!;
  const tickers = useMemo(() => tickersIn(state.inflows, state.holdings), [state.inflows, state.holdings]);
  const funding = useMemo(() => fundBuckets(projection.milestones, state.buckets), [projection, state.buckets]);
  // Only sell for what the plan can actually do: a nice-to-have that has to wait
  // shouldn't have you selling stock for it.
  const sell = useMemo(() => {
    const buckets = state.buckets.filter(
      (b) => b.priority === 'must' || (funding.get(b.id)?.kind ?? 'covered') === 'covered',
    );
    return sellToCover(projectTimeline({ ...state, buckets }, today).milestones);
  }, [funding, state, today]);

  const mustProjection = useMemo(
    () => projectTimeline({ ...state, buckets: state.buckets.filter((b) => b.priority === 'must') }, today),
    [state, today],
  );

  // Once a date passes, the entry leaves its list and asks to be settled.
  const isPast = (entry: { date: IsoDate | null }) => entry.date !== null && entry.date <= today;
  const deposits = state.inflows.filter((i): i is CashInflow => i.kind === 'cash');
  const vests = state.inflows.filter((i): i is RsuInflow => i.kind === 'rsu');
  const pastDeposits = deposits.filter(isPast);
  const pastVests = vests.filter(isPast);
  const pastBuckets = state.buckets.filter((b): b is Bucket & { date: IsoDate } => isPast(b));
  const openBuckets = state.buckets.filter((b) => !isPast(b));
  const total = (priority: Priority) =>
    sum(openBuckets.filter((b) => b.priority === priority).map((b) => b.amount));
  const expected = projection.milestones.slice(1).flatMap((m) => m.arrivals);

  /* ---------- balance & buckets ---------- */

  const setFloor = useCallback((floor: number) => {
    setState((current) => ({ ...current, floor }));
  }, []);

  const setBalance = useCallback((balance: number) => {
    setState((current) => ({ ...current, balance }));
  }, []);

  const updateBucket = useCallback((id: string, patch: Partial<Bucket>) => {
    setState((current) => ({
      ...current,
      buckets: current.buckets.map((bucket) => (bucket.id === id ? { ...bucket, ...patch } : bucket)),
    }));
  }, []);

  const addBucket = useCallback((name: string, amount: number, date: IsoDate | null, priority: Priority) => {
    setState((current) => ({
      ...current,
      buckets: [...current.buckets, createBucket(current.buckets, name, amount, date, priority)],
    }));
  }, []);

  const removeBucket = useCallback((id: string) => {
    setState((current) => ({
      ...current,
      buckets: current.buckets.filter((bucket) => bucket.id !== id),
    }));
  }, []);

  const reorderBucket = useCallback((id: string, delta: -1 | 1) => {
    setState((current) => ({ ...current, buckets: moveBucket(current.buckets, id, delta) }));
  }, []);

  /* ---------- prices ---------- */

  // The fetch is async, so it needs the quotes as of when it *finishes*, not the
  // ones captured in the closure when the button was clicked.
  const quotesRef = useRef(state.quotes);
  useEffect(() => {
    quotesRef.current = state.quotes;
  }, [state.quotes]);

  // Every outbound request in the app funnels through here, so the opt-out is
  // enforced in exactly one place.
  const liveRef = useRef(state.livePrices);
  useEffect(() => {
    liveRef.current = state.livePrices;
  }, [state.livePrices]);

  const runRefresh = useCallback(async (wanted: readonly string[], force: boolean) => {
    if (wanted.length === 0 || !liveRef.current) return;
    setRefreshing(true);
    try {
      const outcome = await refreshQuotes(wanted, quotesRef.current, { force });
      setState((current) => ({ ...current, quotes: { ...current.quotes, ...outcome.quotes } }));
      setFailedTickers(outcome.failed);
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Refresh what's already saved, once, when the app opens — the whole point of
  // a live price is that it is different every time you look. The ref guards
  // StrictMode's double-invoke in development.
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    void runRefresh(tickersIn(state.inflows, state.holdings), false);
    // Mount only: `state` here is deliberately the state loaded from storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runRefresh]);

  const setLivePrices = useCallback((livePrices: boolean) => {
    setState((current) => ({ ...current, livePrices }));
    setFailedTickers([]);
  }, []);

  const setPrice = useCallback((ticker: string, priceCents: number) => {
    setState((current) => {
      const quotes = { ...current.quotes };
      // Clearing the field drops the price rather than pinning it at $0, which
      // would silently value the vest at nothing.
      if (priceCents <= 0) delete quotes[ticker];
      else quotes[ticker] = { priceCents, asOf: new Date().toISOString(), source: 'manual' };
      return { ...current, quotes };
    });
    setFailedTickers((failed) => failed.filter((t) => t !== ticker));
  }, []);

  /* ---------- inflows ---------- */

  const updateCashInflow = useCallback((id: string, patch: Partial<CashInflow>) => {
    setState((current) => ({
      ...current,
      inflows: current.inflows.map((inflow) =>
        inflow.id === id && inflow.kind === 'cash' ? { ...inflow, ...patch, kind: 'cash' } : inflow,
      ),
    }));
  }, []);

  const updateRsuInflow = useCallback((id: string, patch: Partial<RsuInflow>) => {
    setState((current) => ({
      ...current,
      inflows: current.inflows.map((inflow) =>
        inflow.id === id && inflow.kind === 'rsu' ? { ...inflow, ...patch, kind: 'rsu' } : inflow,
      ),
    }));
  }, []);

  const removeInflow = useCallback((id: string) => {
    setState((current) => ({ ...current, inflows: current.inflows.filter((inflow) => inflow.id !== id) }));
  }, []);

  const addCashInflow = useCallback((name: string, date: IsoDate, amount: number) => {
    setState((current) => ({ ...current, inflows: [...current.inflows, createCashInflow(name, date, amount)] }));
  }, []);

  const addRsuInflow = useCallback(
    (name: string, date: IsoDate, ticker: string, units: number, taxRateBps: number) => {
      const inflow = createRsuInflow(name, date, ticker, units, taxRateBps);
      setState((current) => ({ ...current, inflows: [...current.inflows, inflow] }));
      // Adding a row is a deliberate commit, unlike typing in the ticker cell,
      // so it's the right moment to go and get a price.
      void runRefresh([inflow.ticker], false);
    },
    [runRefresh],
  );

  /* ---------- shares ---------- */

  const updateHolding = useCallback((id: string, patch: Partial<Holding>) => {
    setState((current) => ({
      ...current,
      holdings: current.holdings.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }));
  }, []);

  const removeHolding = useCallback((id: string) => {
    setState((current) => ({ ...current, holdings: current.holdings.filter((h) => h.id !== id) }));
  }, []);

  const addHolding = useCallback(
    (ticker: string, units: number, account: string) => {
      setState((current) => ({ ...current, holdings: [...current.holdings, createHolding(ticker, units, account)] }));
      void runRefresh([ticker], false);
    },
    [runRefresh],
  );

  /* ---------- settling what's past its date ---------- */

  const settleVest = (vest: RsuInflow, units: number) =>
    setState((current) => ({
      ...current,
      holdings: addShares(current.holdings, vest.ticker, units),
      inflows: current.inflows.filter((i) => i.id !== vest.id),
    }));

  const settleDeposit = (deposit: CashInflow) =>
    setState((current) => ({
      ...current,
      balance: current.balance + deposit.amount,
      inflows: current.inflows.filter((i) => i.id !== deposit.id),
    }));

  const settleBucket = (bucket: Bucket) =>
    setState((current) => ({
      ...current,
      balance: current.balance - bucket.amount,
      buckets: current.buckets.filter((b) => b.id !== bucket.id),
    }));

  return (
    <>
      <Summary
        tightest={lowestPoint(mustProjection.milestones)}
        have={now.onHand}
        comingIn={sum(expected.map((e) => e.value ?? 0))}
        must={total('must')}
        want={total('want')}
        floor={state.floor}
        end={projection.milestones[projection.milestones.length - 1]!}
      />
      <main className="page">
        <h1 className="visually-hidden">Account Divider</h1>
        <Verdict buckets={openBuckets} funding={funding} sell={sell} tickers={tickers} quotes={state.quotes} />

        <Section
          id="have"
          title="What you have"
          toCheck={pastVests.length}
          gist={formatDollars(now.onHand)}
        >
          {pastVests.length > 0 && (
            <ul className="settle-list">
              {pastVests.map((vest) => (
                <VestToCheck
                  key={vest.id}
                  vest={vest}
                  onConfirm={(units) => settleVest(vest, units)}
                  onDismiss={() => removeInflow(vest.id)}
                  onReschedule={(date) => updateRsuInflow(vest.id, { date })}
                />
              ))}
            </ul>
          )}
          <div className="have">
          <div className="subsection">
            <h3 className="subsection-title">Cash</h3>
            <p className="subsection-note">
              Spendable without selling stock.
            </p>
            <AmountInput
              id="account-balance"
              className="balance-field"
              label="Cash balance"
              value={state.balance}
              onChange={setBalance}
            />
            <h3 className="subsection-title floor-title">Cash floor</h3>
            <p className="subsection-note">
              The least cash to keep on hand, like an emergency fund. Never spent.
            </p>
            <AmountInput
              id="cash-floor"
              className="balance-field"
              label="Cash floor"
              value={state.floor}
              onChange={setFloor}
            />
          </div>

          <div className="subsection">
            <h3 className="subsection-title">Shares you own</h3>
            <p className="subsection-note">
              At today's price, before any tax on gains.
            </p>
            <SharesTable
              holdings={state.holdings}
              quotes={state.quotes}
              onChange={updateHolding}
              onRemove={removeHolding}
              onAdd={addHolding}
            />
            <Prices
              tickers={tickers}
              quotes={state.quotes}
              refreshing={refreshing}
              failed={failedTickers}
              live={state.livePrices}
              onSetLive={setLivePrices}
              onSetPrice={setPrice}
              onRefresh={() => void runRefresh(tickers, true)}
            />
          </div>
          </div>
        </Section>

        <Section
          id="buckets"
          title="What it's for"
          toCheck={pastBuckets.length}
          gist={`${formatDollars(sum(openBuckets.map((b) => b.amount)))} planned`}
        >
          {pastBuckets.length > 0 && (
            <ul className="settle-list">
              {pastBuckets.map((bucket) => (
                <BucketToCheck
                  key={bucket.id}
                  bucket={bucket}
                  cash={state.balance}
                  onConfirm={() => settleBucket(bucket)}
                  onDismiss={() => removeBucket(bucket.id)}
                  onKeep={() => updateBucket(bucket.id, { date: null })}
                />
              ))}
            </ul>
          )}
          <BucketTable
            buckets={openBuckets}
            funding={funding}
            onChange={updateBucket}
            onMove={reorderBucket}
            onRemove={removeBucket}
            onAdd={addBucket}
          />
        </Section>

        <Section
          id="coming"
          title="What's coming in"
          toCheck={pastDeposits.length}
          gist={expected.length > 0 ? `about ${formatDollars(sum(expected.map((e) => e.value ?? 0)))}` : 'nothing yet'}
        >
          {pastDeposits.length > 0 && (
            <ul className="settle-list">
              {pastDeposits.map((deposit) => (
                <DepositToCheck
                  key={deposit.id}
                  deposit={deposit}
                  onConfirm={() => settleDeposit(deposit)}
                  onDismiss={() => removeInflow(deposit.id)}
                />
              ))}
            </ul>
          )}
          <RsuSection
            rows={vests.filter((v) => !isPast(v))}
            quotes={state.quotes}
            onChange={updateRsuInflow}
            onRemove={removeInflow}
            onAdd={addRsuInflow}
          />
          <CashSection
            rows={deposits.filter((d) => !isPast(d))}
            onChange={updateCashInflow}
            onRemove={removeInflow}
            onAdd={addCashInflow}
          />
        </Section>

        <Section id="timeline" title="How it plays out">
          {total('want') > 0 && (
            <label className="check">
              <input type="checkbox" checked={withWants} onChange={(e) => setWithWants(e.target.checked)} />
              <span>Include nice-to-haves</span>
            </label>
          )}
          <Timeline projection={withWants ? projection : mustProjection} floor={state.floor} today={today} quotes={state.quotes} />
        </Section>

        <Section id="backup" title="Backup" defaultOpen={false}>
          <DataTransfer state={state} onImport={setState} />
        </Section>
      </main>
    </>
  );
}
