import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Holding, Quote } from '../types';
import { formatDollars, formatUnits, parseErrorMessage, parsePriceCents, parseUnits } from '../money';
import { normalizeTicker } from '../state';
import { valueHolding } from '../timeline';
import { AddButton } from './AddButton';
import { ValueField } from './ValueField';

const unitsDisplay = (units: number) => (units === 0 ? '' : formatUnits(units));
const priceDisplay = (cents: number) => (cents === 0 ? '' : (cents / 100).toFixed(2));

type Props = {
  holdings: Holding[];
  quotes: Record<string, Quote>;
  onChange: (id: string, patch: Partial<Holding>) => void;
  onRemove: (id: string) => void;
  onAdd: (ticker: string, units: number, account: string) => void;
};

export function SharesTable({ holdings, quotes, onChange, onRemove, onAdd }: Props) {
  const [ticker, setTicker] = useState('');
  const [units, setUnits] = useState('');
  const [account, setAccount] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const symbol = normalizeTicker(ticker);
    if (!symbol) return setError('Enter a ticker');
    const parsed = parseUnits(units);
    if (!parsed.ok) return setError(parseErrorMessage(parsed.reason, 'units'));
    onAdd(symbol, parsed.value, account.trim());
    setTicker('');
    setUnits('');
    setAccount('');
    setError(null);
  };
  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  };

  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ticker</th>
              <th className="right">Shares</th>
              <th className="right">Worth</th>
              <th>Held at</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {holdings.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={5}>
                  No shares yet.
                </td>
              </tr>
            )}
            {holdings.map((holding) => {
              const value = valueHolding(holding, quotes);
              const name = holding.ticker || 'shares';
              return (
                <tr key={holding.id}>
                  <td className="col-ticker">
                    <input
                      type="text"
                      aria-label="Ticker"
                      value={holding.ticker}
                      onChange={(e) => onChange(holding.id, { ticker: normalizeTicker(e.target.value) })}
                    />
                  </td>
                  <td className="col-units">
                    <ValueField
                      id={`held-units-${holding.id}`}
                      label={`Shares of ${name}`}
                      value={holding.units}
                      parse={parseUnits}
                      format={unitsDisplay}
                      kind="units"
                      onChange={(next) => onChange(holding.id, { units: next })}
                    />
                  </td>
                  <td className="numeric">
                    {value === null ? <span className="muted">no price</span> : formatDollars(value)}
                  </td>
                  <td className="col-note">
                    <input
                      type="text"
                      aria-label={`Where ${name} is held`}
                      value={holding.account}
                      placeholder="Brokerage"
                      onChange={(e) => onChange(holding.id, { account: e.target.value })}
                    />
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon danger"
                        onClick={() => onRemove(holding.id)}
                        aria-label={`Delete ${name}`}
                        title="Delete shares"
                      >
                        ✕
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {adding && (
            <tr className="add-row">
              <td className="col-ticker">
                <input
                  type="text"
                  aria-label="New ticker"
                  autoFocus
                  value={ticker}
                  placeholder="AMZN"
                  onKeyDown={onEnter}
                  onChange={(e) => setTicker(e.target.value.toUpperCase())}
                />
              </td>
              <td className="col-units">
                <input
                  type="text"
                  inputMode="decimal"
                  className="numeric"
                  aria-label="New share count"
                  value={units}
                  placeholder="0"
                  onKeyDown={onEnter}
                  onChange={(e) => setUnits(e.target.value)}
                />
              </td>
              <td />
              <td className="col-note">
                <input
                  type="text"
                  aria-label="Where the new shares are held"
                  value={account}
                  placeholder="Brokerage"
                  onKeyDown={onEnter}
                  onChange={(e) => setAccount(e.target.value)}
                />
              </td>
              <td>
                <div className="row-actions">
                  <button type="button" className="primary" onClick={submit}>
                    Add
                  </button>
                </div>
              </td>
            </tr>
            )}
          </tbody>
        </table>
      </div>
      <AddButton open={adding} onToggle={() => setAdding(!adding)}>
        Add shares
      </AddButton>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

type PricesProps = {
  tickers: string[];
  quotes: Record<string, Quote>;
  refreshing: boolean;
  failed: string[];
  live: boolean;
  onSetLive: (live: boolean) => void;
  onSetPrice: (ticker: string, priceCents: number) => void;
  onRefresh: () => void;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function Prices({ tickers, quotes, refreshing, failed, live, onSetLive, onSetPrice, onRefresh }: PricesProps) {
  if (tickers.length === 0) return null;
  return (
    <div className="prices">
      <div className="price-row">
        {tickers.map((ticker) => {
          const quote = quotes[ticker];
          return (
            <div key={ticker} className="price">
              <span className="price-ticker">{ticker}</span>
              <ValueField
                id={`price-${ticker}`}
                label={`Share price for ${ticker}`}
                value={quote?.priceCents ?? 0}
                parse={parsePriceCents}
                format={priceDisplay}
                kind="price"
                placeholder="0.00"
                onChange={(cents) => onSetPrice(ticker, cents)}
              />
              <span className="muted">
                {!quote ? 'no price yet' : `${quote.source === 'manual' ? 'typed' : 'fetched'} ${when(quote.asOf)}`}
              </span>
            </div>
          );
        })}
        <button type="button" className="quiet" onClick={onRefresh} disabled={refreshing || !live}>
          {refreshing ? 'Getting prices…' : 'Refresh prices'}
        </button>
      </div>
      {failed.length > 0 && (
        <p className="field-error" role="status">
          Couldn't get a price for {failed.join(', ')}. Check the ticker, or type the price in.
        </p>
      )}
      <details className="about-prices">
        <summary>About these prices</summary>
        <label className="check">
          <input type="checkbox" checked={live} onChange={(e) => onSetLive(e.target.checked)} />
          <span>
            Get prices automatically. CNBC, or TradingView if that fails, sees which tickers you look up, never how many
            shares you have. A price you type holds for a day.
          </span>
        </label>
      </details>
    </div>
  );
}
