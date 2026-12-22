import { useId, useState, type ReactNode } from 'react';

interface Props {
  label: string;
  /** What the button shows. */
  face: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * A button that opens a small panel beside it. The first text field gets the focus.
 * The browser closes the panel on Escape and on a click outside. A click on an element with `data-close` closes it too.
 */
export function Menu({ label, face, className, children }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} popoverTarget={id} aria-label={label} title={label}>{face}</button>
      <div
        id={id}
        popover="auto"
        className="tool-menu"
        onBeforeToggle={(event) => setOpen(event.newState === 'open')}
        onToggle={(event) => event.newState === 'open' && event.currentTarget.querySelector('input')?.focus()}
        onClick={(event) => (event.target as Element).closest('[data-close]') && event.currentTarget.hidePopover()}
      >
        {open && children}
      </div>
    </>
  );
}
