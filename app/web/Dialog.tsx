import { IconX } from '@tabler/icons-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import './Dialog.css';
import { m } from './words';

interface DialogProps {
  title: string;
  /** Called for Escape, the close button, and a click outside. Remove the dialog from the page then. */
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}

/** A modal window. The first text field gets the focus. The focus goes back when the window closes. */
export function Dialog({ title, onClose, children, wide = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const dialog = ref.current!;
    const before = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input[type="text"], input[type="search"], textarea')?.focus();
    return () => {
      dialog.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={wide ? 'dialog wide' : 'dialog'}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="dialog-head">
        <h2 id={heading}>{title}</h2>
        <button className="quiet icon" aria-label={m.app_close()} onClick={onClose}>
          <IconX size={18} stroke={1.75} />
        </button>
      </div>
      <div className="dialog-body scroll">{children}</div>
    </dialog>
  );
}
