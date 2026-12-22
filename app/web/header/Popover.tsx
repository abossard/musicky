import { useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type ToggleEvent } from 'react';
import './Popover.css';

interface PopoverProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** The accessible name of the panel. */
  label: string;
  /** What the button shows. */
  trigger: ReactNode;
  /** The content of the panel. It starts new each time the panel opens. */
  children: (close: () => void) => ReactNode;
}

/** A button with a panel below it. Escape and a click outside close the panel, and the focus goes back to the button. */
export function Popover({ label, trigger, children, ...rest }: PopoverProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const close = () => {
    button.current!.focus();
    panel.current!.hidePopover();
  };

  const moveFocus = ({ newState }: ToggleEvent) => {
    if (newState === 'open') panel.current!.querySelector<HTMLElement>('input, button')?.focus();
    // A click on a different control keeps the focus there.
    else if (document.activeElement === document.body) button.current!.focus();
  };

  return (
    <>
      <button ref={button} popoverTarget={id} aria-expanded={open} aria-haspopup="dialog" {...rest}>
        {trigger}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        className="popover scroll"
        onBeforeToggle={({ newState }) => setOpen(newState === 'open')}
        onToggle={moveFocus}
      >
        {open && children(close)}
      </div>
    </>
  );
}
