import { useEffect, useState } from 'react';
import { isIsoDate, type IsoDate } from '../dates';

type Props = {
  id: string;
  label: string;
  value: IsoDate | null;
  onChange: (value: IsoDate | null) => void;
  showLabel?: boolean;
  className?: string;
  /** Rendered in the field when empty — browsers ignore `placeholder` here. */
  title?: string;
  /** Shown over an empty field in place of the browser's mm/dd/yyyy. */
  emptyLabel?: string;
};

/**
 * A native date picker. Clearing it is meaningful, not an error: an empty date
 * means "held indefinitely", which is the right default for a reserve that never
 * gets spent. Typing a year passes through `0002`, `0020` and `0202`, all real
 * dates, so those stay in the field and only a plausible year is committed.
 */
export function DateField({ id, label, value, onChange, showLabel = false, className, title, emptyLabel }: Props) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);

  return (
    <div className={`date-field ${className ?? ''}`} data-empty={draft === '' ? emptyLabel : undefined}>
      <label htmlFor={id} className={showLabel ? undefined : 'visually-hidden'}>
        {label}
      </label>
      <input
        id={id}
        type="date"
        className="date-input"
        value={draft}
        title={title}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          if (next === '') onChange(null);
          else if (isIsoDate(next) && next >= '2000') onChange(next);
        }}
        onBlur={() => setDraft(value ?? '')}
      />
    </div>
  );
}
