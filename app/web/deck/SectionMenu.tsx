import { IconArrowBackUp, IconArrowMerge, IconArrowsSplit2, IconX } from '@tabler/icons-react';
import { useEffect } from 'react';
import { barTime, clock } from '../../core/bars';
import { count } from '../../core/session';
import { COLOR, LABELS, type Track } from '../../core/types';
import { sourceOf } from '../store';
import { differenceOf } from '../wave/compare';
import { bringSectionBack, changeSection } from './edit';
import { editing } from './editing';
import { join, splitHere } from './keys';

/** The row above the picture while a section has the frame: its name, split, join, and back to the original. */
export function SectionMenu({ track, section: index }: { track: Track; section: number }) {
  const section = track.sections[index];
  const isGone = !section;
  useEffect(() => {
    if (isGone) editing.close();
  }, [isGone]);
  if (isGone) return null;
  const source = sourceOf(track.id) ?? track;
  const change = source === track ? null : differenceOf(track, source).sections[index];
  return (
    <div className="deck-row" role="group" aria-label="Section">
      <div className="segments section-names" role="group" aria-label="Name of the section">
        {LABELS.map((label, i) => (
          <button key={label} aria-pressed={label === section.label} aria-keyshortcuts={String(i + 1)} style={{ borderBottomColor: COLOR[label] }} onClick={() => changeSection(track, { type: 'name', index, label })}>
            {label} <kbd>{i + 1}</kbd>
          </button>
        ))}
      </div>
      <button onClick={() => splitHere(track)}>
        <IconArrowsSplit2 size={18} stroke={1.75} /> Split at the playhead <kbd>S</kbd>
      </button>
      <button disabled={!index} onClick={() => join(track, index)}>
        <IconArrowMerge size={18} stroke={1.75} /> Join with the one before <kbd>J</kbd>
      </button>
      <button disabled={source === track} onClick={() => bringSectionBack(track, index)}>
        <IconArrowBackUp size={18} stroke={1.75} /> Original <kbd>Backspace</kbd>
      </button>
      <small className="cut">
        {clock(barTime(track.grid, section.start))}, bar {section.start + 1}, {count(section.end - section.start, 'bar')}, energy {section.energy}
        {change ? wasWords(change) : section.confidence != null && index ? `, start ${section.confidence}% sure` : ''}
      </small>
      <button className="quiet icon push" aria-label="Close" title="Close (Escape)" onClick={editing.close}>
        <IconX size={18} stroke={1.75} />
      </button>
    </div>
  );
}

function wasWords({ start, label }: { start: number | null; label: string | null }): string {
  if (start == null) return '. You made this section.';
  return `. The analysis says: ${[label, `bar ${start + 1}`].filter(Boolean).join(' at ')}.`;
}
