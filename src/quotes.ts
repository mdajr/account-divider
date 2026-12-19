import type { Quote } from './types';

/**
 * Share prices, asked for directly from the browser. No key, relay or backend.
 *
 * Most quote services either need a key or send no `Access-Control-Allow-Origin`
 * header, which leaves a browser unable to read the reply. These two were
 * checked from this site's own origin and do allow it. Neither is a documented
 * API, so "no price" is an ordinary outcome: the second covers for the first,
 * a failure leaves the last price standing, and typing one in always works.
 */

/** Refetch anything older than this when the app opens. */
export const STALE_MS = 15 * 60 * 1000;
/** A price typed by hand holds for a day, then live prices take over again. */
export const MANUAL_HOLD_MS = 24 * 60 * 60 * 1000;

const TIMEOUT_MS = 8_000;

type Prices = Record<string, number>;

/** External data, so rounding to cents is right here. */
function toCents(raw: unknown): number | null {
  const value = typeof raw === 'string' ? Number(raw.replace(/,/g, '')) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

/** CNBC answers for many tickers at once; unknown ones come back without a price. */
export function parseCnbc(body: unknown): Prices {
  const rows = (body as { FormattedQuoteResult?: { FormattedQuote?: unknown } } | null)?.FormattedQuoteResult
    ?.FormattedQuote;
  if (!Array.isArray(rows)) return {};
  const prices: Prices = {};
  for (const row of rows as { symbol?: unknown; last?: unknown }[]) {
    const cents = toCents(row?.last);
    if (typeof row?.symbol === 'string' && cents !== null) prices[row.symbol.toUpperCase()] = cents;
  }
  return prices;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fromCnbc(tickers: readonly string[]): Promise<Prices> {
  const symbols = encodeURIComponent(tickers.join('|'));
  return parseCnbc(
    await getJson(
      `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${symbols}&requestMethod=itv&noform=1&output=json`,
    ),
  );
}

/** TradingView wants the exchange named, and answers `null` for a wrong one. */
const EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX'];

async function fromTradingView(ticker: string): Promise<number | null> {
  for (const exchange of EXCHANGES) {
    const body = await getJson(
      `https://scanner.tradingview.com/symbol?symbol=${exchange}:${encodeURIComponent(ticker)}&fields=close&no_404=true`,
    );
    const cents = toCents((body as { close?: unknown } | null)?.close);
    if (cents !== null) return cents;
  }
  return null;
}

/** Cents by ticker. Anything neither source could price is simply absent. */
export async function fetchPrices(tickers: readonly string[]): Promise<Prices> {
  const prices = await fromCnbc(tickers).catch((): Prices => ({}));
  await Promise.all(
    tickers
      .filter((ticker) => prices[ticker] === undefined)
      .map(async (ticker) => {
        const cents = await fromTradingView(ticker).catch(() => null);
        if (cents !== null) prices[ticker] = cents;
      }),
  );
  return prices;
}

export function needsRefresh(quote: Quote | undefined, now: number): boolean {
  if (!quote) return true;
  return now - Date.parse(quote.asOf) >= (quote.source === 'manual' ? MANUAL_HOLD_MS : STALE_MS);
}

export type RefreshOutcome = { quotes: Record<string, Quote>; failed: string[] };

/**
 * New quotes for whichever tickers are due, or for all of them with `force`.
 * Returns only what changed, so a slow reply can't undo an edit made meanwhile.
 */
export async function refreshQuotes(
  tickers: readonly string[],
  existing: Record<string, Quote>,
  { force = false, now = Date.now() }: { force?: boolean; now?: number } = {},
): Promise<RefreshOutcome> {
  const wanted = tickers.filter((ticker) => force || needsRefresh(existing[ticker], now));
  if (wanted.length === 0) return { quotes: {}, failed: [] };

  const prices = await fetchPrices(wanted);
  const quotes: Record<string, Quote> = {};
  const failed: string[] = [];
  for (const ticker of wanted) {
    const priceCents = prices[ticker];
    if (priceCents === undefined) failed.push(ticker);
    else quotes[ticker] = { priceCents, asOf: new Date(now).toISOString(), source: 'fetched' };
  }
  return { quotes, failed };
}
