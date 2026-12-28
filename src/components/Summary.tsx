import type { Milestone } from '../timeline';
import { formatDate, formatMonth } from '../dates';
import { formatDollars } from '../money';

type Props = {
  /** The tightest date in the plan when only must-pays are paid. */
  tightest: Milestone;
  have: number;
  comingIn: number;
  must: number;
  want: number;
  floor: number;
  /** The last date in the plan, with everything paid for. */
  end: Milestone;
};

/**
 * The bottom line, pinned so it's in view while any number below is edited.
 *
 * The big figure is what could be spent today without a must-pay or the floor
 * ever coming up short: the least there is to spare on any date, counting money
 * that arrives before it's needed. The sum beside it is where the whole plan,
 * nice-to-haves included, ends up.
 */
export function Summary({ tightest, have, comingIn, must, want, floor, end }: Props) {
  const short = tightest.spare < 0;
  const terms = [
    { sign: '+', label: 'Coming in', amount: comingIn },
    { sign: '−', label: 'Must pay', amount: must },
    { sign: '−', label: 'Nice to have', amount: want },
    { sign: '−', label: 'Cash floor', amount: floor },
  ].filter((term) => term.amount > 0);

  return (
    <div className="bottom-line">
      <div className="bottom-line-inner">
        <div className={short ? 'free over' : 'free'}>
          <span className="figure">{formatDollars(Math.abs(tightest.spare))}</span>
          <span className="figure-label">
            {short ? `short for must-pays ${tightest.isToday ? 'today' : `on ${formatDate(tightest.date)}`}` : 'free to spend today'}
            <small>
              {short ? 'counting what comes in by then' : 'after must-pays'}
              {floor > 0 && (short ? ', keeping your cash floor' : ' and your cash floor')}
            </small>
          </span>
        </div>
        <dl className="sums">
          <div>
            <dt>Have now</dt>
            <dd>{formatDollars(have)}</dd>
          </div>
          {terms.map(({ sign, label, amount }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {sign} {formatDollars(amount)}
              </dd>
            </div>
          ))}
          <div className="sum-total">
            <dt>{end.isToday ? 'Left over' : `Left by ${formatMonth(end.date)}`}</dt>
            <dd>= {formatDollars(end.spare)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
