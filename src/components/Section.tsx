import { useState } from 'react';
import type { ReactNode } from 'react';

const KEY = 'account-divider:sections';

function readOpen(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

type Props = {
  id: string;
  title: string;
  /** What's inside, in a few words, so a closed section still says something. */
  gist?: ReactNode;
  /** Entries waiting on an answer; shown on the header even when closed. */
  toCheck?: number;
  defaultOpen?: boolean;
  children: ReactNode;
};

/** A collapsible section that remembers whether it was left open. */
export function Section({ id, title, gist, toCheck = 0, defaultOpen = true, children }: Props) {
  const [open, setOpen] = useState(() => readOpen()[id] ?? defaultOpen);

  return (
    <details
      className="section"
      id={id}
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (next === open) return;
        setOpen(next);
        try {
          localStorage.setItem(KEY, JSON.stringify({ ...readOpen(), [id]: next }));
        } catch {
          /* storage unavailable — it still opens and closes */
        }
      }}
    >
      <summary>
        <h2>{title}</h2>
        {toCheck > 0 && <span className="badge">{toCheck} to check</span>}
        {gist && <span className="gist">{gist}</span>}
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}
