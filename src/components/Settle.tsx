import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Bucket, CashInflow, RsuInflow } from '../types';
import { formatDate, type IsoDate } from '../dates';
import { formatDollars, formatPercentBps, formatUnits, parseUnits } from '../money';
import { sharesAfterTax } from '../state';
import { DateField } from './DateField';
import { ValueField } from './ValueField';

/**
 * Entries whose date has passed. Each is still counted as an estimate, and
 * asks to be settled: folded into a real balance, or dropped because it's
 * already in there. Leaving them would double-count once the balance is updated.
 */

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="settle">
      <p className="settle-title">{title}</p>
      {children}
    </li>
  );
}

const unitsDisplay = (units: number) => (units === 0 ? '' : formatUnits(units));

export function VestToCheck({
  vest,
  onConfirm,
  onDismiss,
  onReschedule,
}: {
  vest: RsuInflow;
  onConfirm: (units: number) => void;
  onDismiss: () => void;
  onReschedule: (date: IsoDate) => void;
}) {
  const estimate = sharesAfterTax(vest);
  const [units, setUnits] = useState(estimate);
  const name = vest.name.trim() || 'Vest';

  return (
    <Card title={`${name} vested ${formatDate(vest.date)}. How many shares did you keep?`}>
      <p className="settle-note">
        {formatUnits(vest.units)} {vest.ticker} vested. At {formatPercentBps(vest.taxRateBps)} tax, about{' '}
        {formatUnits(estimate)} should be left after sell-to-cover. Check your brokerage for the exact number.
      </p>
      <div className="settle-actions">
        <ValueField
          id={`settle-units-${vest.id}`}
          label={`Shares kept from ${name}`}
          className="settle-units"
          value={units}
          parse={parseUnits}
          format={unitsDisplay}
          kind="units"
          onChange={setUnits}
        />
        <button type="button" className="primary" disabled={units <= 0} onClick={() => onConfirm(units)}>
          Add to my shares
        </button>
        <button type="button" onClick={onDismiss}>
          Already counted or sold
        </button>
        <span className="settle-date">
          <span aria-hidden="true">Wrong date?</span>
          <DateField
            id={`settle-date-${vest.id}`}
            label={`Vest date for ${name}`}
            value={vest.date}
            onChange={(date) => date && onReschedule(date)}
          />
        </span>
      </div>
    </Card>
  );
}

export function DepositToCheck({
  deposit,
  onConfirm,
  onDismiss,
}: {
  deposit: CashInflow;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  return (
    <Card title={`${deposit.name.trim() || 'A deposit'} was due ${formatDate(deposit.date)}. Is it in your balance?`}>
      <div className="settle-actions">
        <button type="button" className="primary" onClick={onConfirm}>
          Add {formatDollars(deposit.amount)} to cash
        </button>
        <button type="button" onClick={onDismiss}>
          Already in my balance
        </button>
      </div>
    </Card>
  );
}

export function BucketToCheck({
  bucket,
  cash,
  onConfirm,
  onDismiss,
  onKeep,
}: {
  bucket: Bucket & { date: IsoDate };
  cash: number;
  onConfirm: () => void;
  onDismiss: () => void;
  onKeep: () => void;
}) {
  // The balance can't go below zero, so deducting more than it holds would lie.
  const tooMuch = bucket.amount > cash;
  return (
    <Card title={`${bucket.name.trim() || 'A bucket'} was due ${formatDate(bucket.date)}. Did you pay it?`}>
      {tooMuch && (
        <p className="settle-note">
          It's more than the {formatDollars(cash)} cash listed. Update your cash first, then choose “Already deducted”.
        </p>
      )}
      <div className="settle-actions">
        <button type="button" className="primary" disabled={tooMuch} onClick={onConfirm}>
          Take {formatDollars(bucket.amount)} from cash
        </button>
        <button type="button" onClick={onDismiss}>
          Already deducted
        </button>
        <button type="button" onClick={onKeep}>
          Not yet, clear the date
        </button>
      </div>
    </Card>
  );
}
