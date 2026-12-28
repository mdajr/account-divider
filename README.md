# account-divider

Split the money you have into named buckets, see which ones are really covered, and project it
forward through what you expect to come in and go out.

**Live:** https://mdajr.github.io/account-divider/

The bar pinned to the top holds the answer: what you could spend today with every must-pay still paid
on time, and what's left at the end of the plan once the nice-to-haves are paid for too. Under it, a
few sentences say whether the must-pays are safe, which nice-to-haves have to wait and until when, and
when you'd need to sell shares. The inputs come next in collapsible sections, then the projection.

- **What you have** is cash plus shares you own. Shares are spendable, but only after selling, so they
  are counted separately. The *cash floor* is the least cash to keep on hand, like an emergency fund.
- **What it's for** is buckets, each a *must-pay* or a *nice-to-have*, paid on its date. One with no
  date yet stays set aside.
- **What's coming in** is unvested RSUs and dated cash deposits.
- **How it plays out** charts what you'd have over time against the floor, with a snapshot of any date
  you pick, optionally without the nice-to-haves.

Whole dollars only. Everything is stored in the browser's localStorage; use **Export JSON** for a
backup or to move devices.

## How it decides

**Funding** (`src/plan.ts`). The cash floor comes off the top. Must-pays are funded first, then nice-to-haves from the top row down. A
dated bucket needs its money by its date, not today, so a March refund can pay for something in April.
A nice-to-have never takes money a later must-pay needs. One that can't fit yet shows the first date
it can; one that never fits steps aside for the smaller ones below it.

**Free to spend today** is the least there is to spare on any date in the plan, with only must-pays
paid. Money counts from the day it arrives, so a vest in May pays for a bill in July but not one in April.

**Selling.** Cash alone pays for dated buckets and holds the floor and any undated buckets. The first date it can't
is when shares need selling. Shares are valued at market, before any tax on gains.

**Dates that pass.** A vest, deposit or bucket whose date has arrived leaves its list and asks to be
settled. A vest asks how many shares were left after sell-to-cover, starting from an estimate (units
less the tax rate, rounded down). Until answered, the estimate still counts.

## Share prices

Fetched straight from the browser (`src/quotes.ts`), with no key, relay or backend. Most quote services
send no `Access-Control-Allow-Origin` header, so a browser can't read them. Two that do, checked in
Chrome from this site's origin in December 2026:

1. **CNBC**, one request for all tickers.
2. **TradingView**, for anything CNBC didn't price. It needs an exchange, so NASDAQ, NYSE and AMEX
   are tried in turn.

Neither is a documented API, so either may change without notice. A failure keeps the last price, and a
price can always be typed in; a typed price holds for a day before live ones resume. Those services see
which tickers are looked up, and the checkbox under the prices turns lookups off.

If both ever stop working, Finnhub and Twelve Data also allow browser requests, with a free key.

## Data

`AppState` is versioned and validated on every load and import (`src/storage.ts`). Older
versions upgrade in place: buckets from before priorities become must-pays, and an undated must-pay
with "emergency" in its name becomes the cash floor. The original is kept under `account-divider:before-upgrade` in localStorage.

Amounts are whole-dollar integers, and the two quantities that genuinely need finer precision are
scaled integers too: share prices in cents, withholding rates in basis points. Nothing in the totals
is a float.

## Development

```sh
npm install
npm run dev      # http://localhost:5173/account-divider/
npm test         # vitest
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build
```

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, which tests, builds, and publishes `dist/`
to GitHub Pages.

Two things this depends on:

- **Repo Settings → Pages → Source must be set to "GitHub Actions."** The workflow cannot set this
  itself; until it's set, the deploy job succeeds but nothing is published.
- **`vite.config.ts` sets `base: '/account-divider/'`** to match the repo name. If the repo is ever
  renamed, update it or every built asset 404s in production.
