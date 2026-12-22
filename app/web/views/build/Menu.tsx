import { useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import './Menu.css';

export interface MenuItem {
  label: string;
  icon?: ComponentType<{ size: number; stroke: number }>;
  disabled?: boolean;
  run: () => void;
}

const MARGIN = 8;

/** Returns the menu to put on the page, and the function that opens it at a button. */
export function useMenu() {
  const [open, setOpen] = useState<{ button: HTMLElement; items: MenuItem[] } | null>(null);
  const menu = open && <Menu key={open.items.map((i) => i.label).join()} {...open} onClose={() => setOpen(null)} />;
  return [menu, (button: HTMLElement, items: MenuItem[]) => setOpen({ button, items })] as const;
}

function Menu({ button, items, onClose }: { button: HTMLElement; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = ref.current!;
    menu.showPopover();
    const at = button.getBoundingClientRect();
    const below = at.bottom + 4;
    const fits = below + menu.offsetHeight + MARGIN <= innerHeight;
    menu.style.top = `${Math.max(MARGIN, fits ? below : at.top - 4 - menu.offsetHeight)}px`;
    menu.style.left = `${Math.max(MARGIN, at.right - menu.offsetWidth)}px`;
    menu.querySelector<HTMLElement>('button:enabled')?.focus();
  }, [button]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Tab') onClose();
    if (!step) return;
    event.preventDefault();
    const buttons = [...ref.current!.querySelectorAll<HTMLElement>('button:enabled')];
    buttons[(buttons.indexOf(document.activeElement as HTMLElement) + step + buttons.length) % buttons.length].focus();
  };

  return (
    <div ref={ref} popover="auto" role="menu" className="menu" onKeyDown={onKeyDown} onToggle={(event) => event.newState === 'closed' && onClose()}>
      {items.map(({ label, icon: Icon, disabled, run }) => (
        <button
          key={label}
          role="menuitem"
          disabled={disabled}
          onClick={() => {
            ref.current!.hidePopover();
            button.focus();
            run();
          }}
        >
          {Icon ? <Icon size={18} stroke={1.75} /> : <span className="menu-space" />}
          <span className="cut">{label}</span>
        </button>
      ))}
    </div>
  );
}
