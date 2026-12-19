import { Fragment, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Bucket, Priority } from '../types';
import type { Funding } from '../plan';
import type { IsoDate } from '../dates';
import { formatDollars, parseDollars, parseErrorMessage } from '../money';
import { useColorMode } from '../hooks';
import { AddButton } from './AddButton';
import { BucketRow } from './BucketRow';
import { DateField } from './DateField';

type Props = {
  buckets: Bucket[];
  funding: Map<string, Funding>;
  onChange: (id: string, patch: Partial<Bucket>) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  onAdd: (name: string, amount: number, date: IsoDate | null, priority: Priority) => void;
};

const GROUPS = [
  { priority: 'must', title: 'Must pay' },
  { priority: 'want', title: 'Nice to have' },
] as const;

export function BucketTable({ buckets, funding, onChange, onMove, onRemove, onAdd }: Props) {
  const mode = useColorMode();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState<IsoDate | null>(null);
  const [priority, setPriority] = useState<Priority>('must');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the bucket a name');
      return;
    }
    // An empty amount is a legitimate placeholder bucket: name it now, fund it later.
    const parsed = amount.trim() === '' ? ({ ok: true, value: 0 } as const) : parseDollars(amount);
    if (!parsed.ok) {
      setError(parseErrorMessage(parsed.reason));
      return;
    }
    onAdd(trimmed, parsed.value, date, priority);
    setName('');
    setAmount('');
    setDate(null);
    setError(null);
  };

  const onEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <>
    <div className="table-wrap">
      <table className="stack bucket-table">
        <thead>
          <tr>
            <th>
              <span className="visually-hidden">Color</span>
            </th>
            <th>Bucket</th>
            <th className="right">Amount</th>
            <th>Spend on</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Note</th>
            <th>
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {buckets.length === 0 && (
            <tr>
              <td className="empty-row" colSpan={8}>
                Nothing set aside yet. Add a bucket for each thing this money is for.
              </td>
            </tr>
          )}

          {GROUPS.map((group) => {
            const rows = buckets.filter((b) => b.priority === group.priority);
            if (rows.length === 0) return null;
            return (
              <Fragment key={group.priority}>
                <tr className="group-row">
                  <th colSpan={8} scope="colgroup">
                    {group.title} <strong title={group.priority === 'want' ? 'Funded from what’s left, top row first' : 'Funded first'}>{formatDollars(rows.reduce((sum, b) => sum + b.amount, 0))}</strong>
                  </th>
                </tr>
                {rows.map((bucket, index) => (
                  <BucketRow
                    key={bucket.id}
                    bucket={bucket}
                    isFirst={index === 0}
                    isLast={index === rows.length - 1}
                    funding={funding.get(bucket.id)}
                    mode={mode}
                    onChange={onChange}
                    onMove={onMove}
                    onRemove={onRemove}
                  />
                ))}
              </Fragment>
            );
          })}

          {adding && (
          <tr className="add-row">
            <td />
            <td className="col-name">
              <label className="visually-hidden" htmlFor="new-bucket-name">
                New bucket name
              </label>
              <input
                id="new-bucket-name"
                type="text"
                value={name}
                placeholder="Name"
                autoFocus
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                onKeyDown={onEnter}
              />
            </td>
            <td className="col-amount">
              <label className="visually-hidden" htmlFor="new-bucket-amount">
                New bucket amount
              </label>
              <input
                id="new-bucket-amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className="numeric"
                value={amount}
                placeholder="$0"
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                }}
                onKeyDown={onEnter}
              />
            </td>
            <td className="col-date">
              <DateField
                id="new-bucket-date"
                label="New bucket spend date"
                value={date}
                title="Optional. Leave empty to hold this money indefinitely"
                onChange={setDate}
              />
            </td>
            <td />
            <td className="col-priority">
              <select
                aria-label="New bucket priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                <option value="must">Must pay</option>
                <option value="want">Nice to have</option>
              </select>
            </td>
            <td />
            <td>
              <div className="row-actions">
                <button type="button" className="primary" onClick={submit}>
                  Add
                </button>
              </div>
            </td>
          </tr>
          )}

          {error && (
            <tr>
              <td colSpan={8}>
                <p className="field-error" role="alert">
                  {error}
                </p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
    <AddButton open={adding} onToggle={() => setAdding(!adding)}>
      Add a bucket
    </AddButton>
    </>
  );
}
