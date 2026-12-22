import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { focusIsFree } from '../../focus';

/**
 * Focus and scroll after a render. When the element with the focus disappears, the focus goes to `home`,
 * so that the keys always continue to work.
 */
export function useReach(list: RefObject<HTMLElement | null>, home: string) {
  const wanted = useRef<{ selector: string; focus: boolean; block: ScrollLogicalPosition } | null>(null);
  const inside = useRef(false);
  const [, again] = useState(0);

  useEffect(() => {
    const box = list.current!;
    if (focusIsFree()) box.querySelector<HTMLElement>('[role=row][tabindex="0"]')?.focus({ preventScroll: true });
    const enter = () => void (inside.current = true);
    const leave = (event: FocusEvent) => void (inside.current = !(event.target as HTMLElement).isConnected || box.contains(event.relatedTarget as Node));
    inside.current = box.contains(document.activeElement);
    box.addEventListener('focusin', enter);
    box.addEventListener('focusout', leave);
    return () => {
      box.removeEventListener('focusin', enter);
      box.removeEventListener('focusout', leave);
    };
  }, [list]);

  useLayoutEffect(() => {
    const lost = inside.current && document.activeElement === document.body;
    const { selector, focus, block } = wanted.current ?? { selector: home, focus: lost, block: 'nearest' as const };
    if (!wanted.current && !lost) return;
    wanted.current = null;
    const element = list.current?.querySelector<HTMLElement>(selector);
    if (focus) element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block });
  });

  return (selector: string, focus = true, block: ScrollLogicalPosition = 'nearest') => {
    wanted.current = { selector, focus, block };
    again((n) => n + 1);
  };
}
