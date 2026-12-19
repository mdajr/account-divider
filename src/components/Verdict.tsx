import type { Bucket, Quote } from '../types';
import type { Funding, SellPoint, sellToCover } from '../plan';
import { formatDate } from '../dates';
import { formatDollars } from '../money';

type Props = {
  buckets: readonly Bucket[];
  funding: Map<string, Funding>;
  sell: ReturnType<typeof sellToCover>;
  tickers: readonly string[];
  quotes: Record<string, Quote>;
};

const nameOf = (bucket: Bucket) => bucket.name.trim() || 'Untitled';

function problem(bucket: Bucket, funding: Funding): string {
  return funding.kind === 'wait'
    ? `${nameOf(bucket)} isn't covered until ${formatDate(funding.until)}`
    : `${nameOf(bucket)} is short ${formatDollars(funding.kind === 'short' ? funding.by : 0)}`;
}

/** The plan in words: are the bills safe, what can wait, and when to sell. */
export function Verdict({ buckets, funding, sell, tickers, quotes }: Props) {
  const rows = buckets.flatMap((bucket) => {
    const result = funding.get(bucket.id);
    return result && bucket.amount > 0 ? [{ bucket, result }] : [];
  });
  if (rows.length === 0) return null;

  const musts = rows.filter((r) => r.bucket.priority === 'must');
  const wants = rows.filter((r) => r.bucket.priority === 'want');
  const badMusts = musts.filter((r) => r.result.kind !== 'covered');
  const waiting = wants.filter((r) => r.result.kind !== 'covered');

  // A share count only means something when there's one stock it could be.
  const price = tickers.length === 1 ? quotes[tickers[0]!]?.priceCents : undefined;
  const stock = ({ amount }: SellPoint) =>
    price ? `${Math.ceil((amount * 100) / price)} ${tickers[0]} (${formatDollars(amount)})` : `${formatDollars(amount)} of shares`;

  return (
    <ul className="verdict">
      {musts.length > 0 && (
        <li className={badMusts.length > 0 ? 'bad' : 'good'}>
          {badMusts.length === 0
            ? 'Every must-pay is covered.'
            : `${badMusts.map((r) => problem(r.bucket, r.result)).join('. ')}.`}
        </li>
      )}
      {wants.length > 0 && (
        <li className={waiting.length > 0 ? 'wait' : 'good'}>
          {waiting.length === 0
            ? 'Every nice-to-have fits too.'
            : `${wants.length - waiting.length} of ${wants.length} nice-to-haves fit. ${waiting
                .map((r) => problem(r.bucket, r.result))
                .join('. ')}.`}
        </li>
      )}
      {sell && (
        <li className="wait">
          {sell.first.isToday ? 'Your cash alone doesn’t cover this today. ' : `Cash alone lasts until ${formatDate(sell.first.date)}. `}
          To cover the rest, sell about {stock(sell.first)}
          {sell.first.isToday ? '' : ' by then'}
          {sell.peak.amount > sell.first.amount
            ? `, rising to ${stock(sell.peak)} in total by ${formatDate(sell.peak.date)}`
            : ''}
          .
        </li>
      )}
    </ul>
  );
}
