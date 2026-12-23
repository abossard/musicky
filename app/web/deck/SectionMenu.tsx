import { IconArrowBackUp, IconArrowMerge, IconArrowsSplit2, IconCheck, IconX } from '@tabler/icons-react';
import { useEffect } from 'react';
import { barTime, clock } from '../../core/bars';
import { OWN, sourceName } from '../../core/edits';
import { count } from '../../core/session';
import { COLOR, LABELS, type Track } from '../../core/types';
import { sourceOf } from '../store';
import { differenceOf } from '../wave/compare';
import { confirm } from './check';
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
      <button aria-pressed={section.by === OWN} title="This section is right. Go to the next one" onClick={() => confirm(track, index)}>
        <IconCheck size={18} stroke={1.75} /> Right <kbd>Y</kbd>
      </button>
      <button title="A new section starts at the playhead" onClick={() => splitHere(track)}>
        <IconArrowsSplit2 size={18} stroke={1.75} /> <span>Split<span className="long"> at the playhead</span></span> <kbd>S</kbd>
      </button>
      <button disabled={!index} title="The section before takes its bars" onClick={() => join(track, index)}>
        <IconArrowMerge size={18} stroke={1.75} /> <span>Join<span className="long"> with the one before</span></span> <kbd>J</kbd>
      </button>
      <button disabled={section.by !== OWN} title="Musicky says nothing about this section any more" onClick={() => bringSectionBack(track, index)}>
        <IconArrowBackUp size={18} stroke={1.75} /> Original <kbd className="long">Backspace</kbd>
      </button>
      <small className="cut long">
        {clock(barTime(track.grid, section.start))}, bar {section.start + 1}, {count(section.end - section.start, 'bar')}, energy {section.energy}
        {section.by && section.by !== OWN ? `, from ${sourceName(section.by)}` : ''}
        {change ? wasWords(change) : section.by ? ', checked' : section.confidence != null && index ? `, start ${section.confidence}% sure` : ''}
      </small>
      <button className="quiet icon push" aria-label="Close" title="Close (Escape)" onClick={editing.close}>
        <IconX size={18} stroke={1.75} />
      </button>
    </div>
  );
}

function wasWords({ start, label }: { start: number | null; label: string | null }): string {
  if (start == null) return '. The analysis has no such section.';
  return `. The analysis says: ${[label, `bar ${start + 1}`].filter(Boolean).join(' at ')}.`;
}
