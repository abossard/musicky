import { useLayoutEffect, useRef } from 'react';

/** Where the lists were when the person went to a different step. */
let last = [0, 0];

/**
 * The list stays at its place when the person goes to a different step and comes back. A new list starts at its first track.
 * `list` names the present list. On a small screen the full view scrolls, else only the panel.
 */
export function useListScroll(list: string) {
  const view = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const shown = useRef(list);

  useLayoutEffect(() => {
    const areas = [view.current, panel.current];
    areas.forEach((area, i) => area?.scrollTo({ top: last[i] }));
    return () => void (last = areas.map((area) => area?.scrollTop ?? 0));
  }, []);

  useLayoutEffect(() => {
    if (shown.current === list || !view.current || !panel.current) return;
    shown.current = list;
    panel.current.scrollTop = 0;
    view.current.scrollTop = Math.min(view.current.scrollTop, panel.current.offsetTop);
  }, [list]);

  return { view, panel };
}
