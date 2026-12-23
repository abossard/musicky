import { useLayoutEffect, useRef } from 'react';
import { inPadOrder } from '../../../core/tags';
import type { PadRow } from '../../../core/types';
import { listOf } from '../../words';

const GAP = 4;

/** The words of a song on one line, in the order of the pad. As many as fit, and "+2" for the rest. */
export function Chips({ words, pad }: { words: string[]; pad: PadRow[] }) {
  const line = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const element = line.current;
    if (!element) return;
    const fit = () => {
      const chips = [...element.children] as HTMLElement[];
      const more = chips.pop()!;
      for (const chip of chips) chip.hidden = false;
      more.hidden = false;
      more.textContent = `+${chips.length}`;
      const room = element.clientWidth;
      const widths = chips.map((chip) => chip.offsetWidth + GAP);
      let used = widths.reduce((sum, width) => sum + width, -GAP);
      let shown = chips.length;
      if (used > room) used += more.offsetWidth + GAP;
      while (shown && used > room) used -= widths[--shown];
      chips.forEach((chip, i) => (chip.hidden = i >= shown));
      more.hidden = shown === chips.length;
      more.textContent = `+${chips.length - shown}`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [words, pad]);

  if (!words.length) return null;
  const sorted = inPadOrder(words, pad);
  return (
    <i ref={line} className="chips" title={listOf(sorted)}>
      {sorted.map((word) => <b key={word}>{word}</b>)}
      <b />
    </i>
  );
}
