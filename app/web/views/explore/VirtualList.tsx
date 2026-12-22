import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props<T> {
  items: readonly T[];
  rowHeight: number;
  /** The element for one row. It must have a key, and `top` as its distance from the start of the list. */
  row(item: T, top: number): ReactNode;
  /** Scroll this part of the list into view when the value changes. */
  reveal: { top: number; height: number } | null;
}

const SPARE_ROWS = 4;

/** Shows only the rows that are on the screen. The scroll area can be any element around the list. */
export function VirtualList<T>({ items, rowHeight, row, reveal }: Props<T>) {
  const list = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ from: 0, to: 20 });

  useEffect(() => {
    const element = list.current!;
    const measure = () => {
      const { top } = element.getBoundingClientRect();
      const from = Math.max(0, Math.floor(-top / rowHeight) - SPARE_ROWS);
      const to = Math.max(0, Math.ceil((innerHeight - top) / rowHeight) + SPARE_ROWS);
      setRange((old) => (old.from === from && old.to === to ? old : { from, to }));
    };
    measure();
    // Scroll events do not bubble, but the window sees them all in the capture phase.
    addEventListener('scroll', measure, { capture: true, passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    observer.observe(element.parentElement!);
    return () => {
      removeEventListener('scroll', measure, { capture: true });
      observer.disconnect();
    };
  }, [rowHeight]);

  useEffect(() => {
    if (!reveal) return;
    const marker = document.createElement('i');
    marker.className = 'reveal';
    marker.style.cssText = `position:absolute;top:${reveal.top}px;height:${reveal.height}px`;
    list.current!.append(marker);
    marker.scrollIntoView({ block: 'nearest' });
    marker.remove();
  }, [reveal]);

  return (
    <div ref={list} role="presentation" style={{ position: 'relative', height: items.length * rowHeight }}>
      {items.slice(range.from, range.to).map((item, i) => row(item, (range.from + i) * rowHeight))}
    </div>
  );
}
