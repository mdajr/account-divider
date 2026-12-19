import type { Derived } from '../state';
import { formatDollars } from '../money';

type Props = { cash: number; shares: number; must: number; want: number; derived: Derived };

/** The bottom line, pinned so it's in view while any number below is edited. */
export function Summary({ cash, shares, must, want, derived }: Props) {
  const { unallocated, isOverAllocated } = derived;
  return (
    <div className="bottom-line">
      <div className="bottom-line-inner">
        <div className={isOverAllocated ? 'free over' : 'free'}>
          <span className="figure">{formatDollars(Math.abs(unallocated))}</span>
          <span className="figure-label">{isOverAllocated ? 'over what you have' : 'free to use'}</span>
        </div>
        <dl className="sums">
          <div>
            <dt>Cash</dt>
            <dd>{formatDollars(cash)}</dd>
          </div>
          <div>
            <dt>Shares</dt>
            <dd>{formatDollars(shares)}</dd>
          </div>
          <div>
            <dt>Must pay</dt>
            <dd>{formatDollars(must)}</dd>
          </div>
          <div>
            <dt>Nice to have</dt>
            <dd>{formatDollars(want)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
