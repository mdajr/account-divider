import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPrices, MANUAL_HOLD_MS, needsRefresh, parseCnbc, refreshQuotes, STALE_MS } from './quotes';
import type { Quote } from './types';

const NOW = Date.parse('2026-12-19T15:00:00.000Z');
const quote = (ageMs: number, source: Quote['source'] = 'fetched'): Quote => ({
  priceCents: 20_000,
  asOf: new Date(NOW - ageMs).toISOString(),
  source,
});

const cnbc = (rows: unknown[]) => ({ FormattedQuoteResult: { FormattedQuote: rows } });

/** Route by URL; a handler returning undefined behaves like a blocked request. */
function stubFetch(handler: (url: string) => unknown) {
  const mock = vi.fn(async (url: string) => {
    const body = handler(url);
    if (body === undefined) throw new TypeError('Failed to fetch');
    return { ok: true, json: async () => body };
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());

describe('parseCnbc', () => {
  it('reads prices, including thousands separators, and skips unknown tickers', () => {
    const body = cnbc([
      { symbol: 'AMZN', last: '264.38' },
      { symbol: 'NVR', last: '7,512.10' },
      { symbol: 'NOPE', code: 1 },
    ]);
    expect(parseCnbc(body)).toEqual({ AMZN: 26_438, NVR: 751_210 });
  });

  it('treats an unexpected shape as no prices', () => {
    expect(parseCnbc(null)).toEqual({});
    expect(parseCnbc({ error: 'x' })).toEqual({});
  });
});

describe('fetchPrices', () => {
  it('asks CNBC once for everything', async () => {
    const mock = stubFetch(() => cnbc([{ symbol: 'AMZN', last: '1' }, { symbol: 'AAPL', last: '2' }]));
    expect(await fetchPrices(['AMZN', 'AAPL'])).toEqual({ AMZN: 100, AAPL: 200 });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('falls back to TradingView, trying each exchange', async () => {
    stubFetch((url) => {
      if (url.includes('cnbc')) return undefined;
      return url.includes('NYSE:IBM') ? { close: 300.5 } : null;
    });
    expect(await fetchPrices(['IBM'])).toEqual({ IBM: 30_050 });
  });

  it('leaves out what nobody can price', async () => {
    stubFetch(() => undefined);
    expect(await fetchPrices(['AMZN'])).toEqual({});
  });
});

describe('refreshQuotes', () => {
  it('holds a typed price for a day, then lets live prices take over', () => {
    expect(needsRefresh(quote(STALE_MS, 'manual'), NOW)).toBe(false);
    expect(needsRefresh(quote(MANUAL_HOLD_MS, 'manual'), NOW)).toBe(true);
    expect(needsRefresh(quote(STALE_MS - 1), NOW)).toBe(false);
    expect(needsRefresh(quote(STALE_MS), NOW)).toBe(true);
    expect(needsRefresh(undefined, NOW)).toBe(true);
  });

  it('makes no request when everything is current, unless forced', async () => {
    const mock = stubFetch(() => cnbc([{ symbol: 'AMZN', last: '5' }]));
    const existing = { AMZN: quote(0, 'manual') };
    expect(await refreshQuotes(['AMZN'], existing, { now: NOW })).toEqual({ quotes: {}, failed: [] });
    expect(mock).not.toHaveBeenCalled();
    const forced = await refreshQuotes(['AMZN'], existing, { now: NOW, force: true });
    expect(forced.quotes.AMZN).toMatchObject({ priceCents: 500, source: 'fetched' });
  });

  it('reports a failure without returning anything that would blank the old price', async () => {
    stubFetch(() => undefined);
    expect(await refreshQuotes(['AMZN'], { AMZN: quote(STALE_MS) }, { now: NOW })).toEqual({
      quotes: {},
      failed: ['AMZN'],
    });
  });
});
