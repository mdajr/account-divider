import type { Bucket, Priority } from '../types';
import type { IsoDate } from '../dates';
import type { Funding } from '../plan';
import { formatDate } from '../dates';
import { formatDollars } from '../money';
import { slotColor } from '../palette';
import type { ColorMode } from '../palette';
import { AmountInput } from './AmountInput';
import { DateField } from './DateField';

type Props = {
  bucket: Bucket;
  isFirst: boolean;
  isLast: boolean;
  funding: Funding | undefined;
  mode: ColorMode;
  onChange: (id: string, patch: Partial<Bucket>) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
};

function FundingText({ funding }: { funding: Funding | undefined }) {
  if (!funding || funding.kind === 'covered') return <span className="funded">Covered</span>;
  if (funding.kind === 'wait') return <span className="waits">From {formatDate(funding.until)}</span>;
  return <span className="shorts">Short {formatDollars(funding.by)}</span>;
}

export function BucketRow({ bucket, isFirst, isLast, funding, mode, onChange, onMove, onRemove }: Props) {
  const color = bucket.colorOverride ?? slotColor(bucket.colorSlot, mode);
  const name = bucket.name.trim() || 'Untitled';

  return (
    <tr>
      <td className="swatch-cell">
        <input
          type="color"
          value={color}
          onChange={(e) => onChange(bucket.id, { colorOverride: e.target.value })}
          onDoubleClick={() => onChange(bucket.id, { colorOverride: null })}
          aria-label={`Color for ${name}${bucket.colorOverride ? ' (double-click to reset)' : ''}`}
          title={bucket.colorOverride ? 'Double-click to reset to the default color' : 'Pick a color'}
        />
      </td>

      <td className="col-name">
        <label className="visually-hidden" htmlFor={`name-${bucket.id}`}>
          Bucket name
        </label>
        <input
          id={`name-${bucket.id}`}
          type="text"
          value={bucket.name}
          placeholder="Bucket name"
          onChange={(e) => onChange(bucket.id, { name: e.target.value })}
        />
      </td>

      <td className="col-amount">
        <AmountInput
          id={`amount-${bucket.id}`}
          label={`Amount for ${name}`}
          value={bucket.amount}
          onChange={(amount) => onChange(bucket.id, { amount })}
        />
      </td>

      <td className="col-date">
        <DateField
          id={`date-${bucket.id}`}
          label={`Spend date for ${name}`}
          value={bucket.date}
          emptyLabel="No date"
          title={
            bucket.date
              ? 'Money leaves on this day'
              : 'No date, so held indefinitely. Pick a day to spend it.'
          }
          onChange={(date: IsoDate | null) => onChange(bucket.id, { date })}
        />
      </td>

      <td className="col-status">
        <FundingText funding={bucket.amount > 0 ? funding : undefined} />
      </td>

      <td className="col-priority">
        <select
          aria-label={`Priority for ${name}`}
          value={bucket.priority}
          onChange={(e) => onChange(bucket.id, { priority: e.target.value as Priority })}
        >
          <option value="must">Must pay</option>
          <option value="want">Nice to have</option>
        </select>
      </td>

      <td className="col-note">
        <label className="visually-hidden" htmlFor={`note-${bucket.id}`}>
          Note for {name}
        </label>
        <input
          id={`note-${bucket.id}`}
          type="text"
          value={bucket.note}
          placeholder="Add a note"
          onChange={(e) => onChange(bucket.id, { note: e.target.value })}
        />
      </td>

      <td>
        <div className="row-actions">
          <button
            type="button"
            className="icon"
            onClick={() => onMove(bucket.id, -1)}
            disabled={isFirst}
            aria-label={`Move ${name} up`}
            title="Move up"
          >
            ↑
          </button>
          <button
            type="button"
            className="icon"
            onClick={() => onMove(bucket.id, 1)}
            disabled={isLast}
            aria-label={`Move ${name} down`}
            title="Move down"
          >
            ↓
          </button>
          <button
            type="button"
            className="icon danger"
            onClick={() => onRemove(bucket.id)}
            aria-label={`Delete ${name} (${formatDollars(bucket.amount)})`}
            title="Delete bucket"
          >
            ✕
          </button>
        </div>
      </td>
    </tr>
  );
}
