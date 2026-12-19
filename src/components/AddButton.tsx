/** Opens a table's blank row, so an empty form isn't on show until it's wanted. */
export function AddButton({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: string }) {
  return (
    <button type="button" className="quiet add" aria-expanded={open} onClick={onToggle}>
      {open ? 'Done adding' : `+ ${children}`}
    </button>
  );
}
