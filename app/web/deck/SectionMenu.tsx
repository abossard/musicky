import { IconArrowBackUp, IconArrowMerge, IconArrowsSplit2, IconCheck, IconX } from '@tabler/icons-react';
import { useEffect } from 'react';
import { barTime, clock } from '../../core/bars';
import { OWN, sourceName } from '../../core/edits';
import { COLOR, LABELS, type Label, type Track } from '../../core/types';
import { sourceOf } from '../store';
import { differenceOf } from '../wave/compare';
import { confirm } from './check';
import { bringSectionBack, changeSection } from './edit';
import { editing } from './editing';
import { join, splitHere } from './keys';
import { Rich } from '../Rich';
import { LABEL_NAMES } from '../wave/look';
import { m, textOf } from '../words';

/** The name of the key, as on the keyboard. */
const BACKSPACE = 'Backspace';
const LONG = { long: (inside: string) => <span className="long">{inside}</span> };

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
    <div className="deck-row" role="group" aria-label={m.deck_section()}>
      <div className="segments section-names" role="group" aria-label={m.deck_section_name()}>
        {LABELS.map((label, i) => (
          <button key={label} aria-pressed={label === section.label} aria-keyshortcuts={String(i + 1)} style={{ borderBottomColor: COLOR[label] }} onClick={() => changeSection(track, { type: 'name', index, label })}>
            {LABEL_NAMES[label]()} <kbd>{i + 1}</kbd>
          </button>
        ))}
      </div>
      <button aria-pressed={section.by === OWN} title={m.deck_confirm_title()} onClick={() => confirm(track, index)}>
        <IconCheck size={18} stroke={1.75} /> {m.deck_confirm()} <kbd>Y</kbd>
      </button>
      <button title={m.deck_split_title()} onClick={() => splitHere(track)}>
        <IconArrowsSplit2 size={18} stroke={1.75} /> <span><Rich text={m.deck_split()} parts={LONG} /></span> <kbd>S</kbd>
      </button>
      <button disabled={!index} title={m.deck_join_title()} onClick={() => join(track, index)}>
        <IconArrowMerge size={18} stroke={1.75} /> <span><Rich text={m.deck_join()} parts={LONG} /></span> <kbd>J</kbd>
      </button>
      <button disabled={section.by !== OWN} title={m.deck_restore_section_title()} onClick={() => bringSectionBack(track, index)}>
        <IconArrowBackUp size={18} stroke={1.75} /> {m.deck_original()} <kbd className="long">{BACKSPACE}</kbd>
      </button>
      <small className="cut long">
        {[
          m.deck_section_facts({ time: clock(barTime(track.grid, section.start)), bar: section.start + 1, count: section.end - section.start, energy: section.energy }),
          section.by && section.by !== OWN && m.deck_from({ source: textOf(sourceName(section.by)) }),
          change ? wasWords(change) : section.by ? m.deck_confirmed() : section.confidence != null && index ? m.deck_start_sure({ percent: section.confidence }) : null,
        ].filter(Boolean).join(' · ')}
      </small>
      <button className="quiet icon push" aria-label={m.app_close()} title={m.deck_close_key()} onClick={editing.close}>
        <IconX size={18} stroke={1.75} />
      </button>
    </div>
  );
}

function wasWords({ start, label }: { start: number | null; label: Label | null }): string {
  if (start == null) return m.deck_was_none();
  return label ? m.deck_was_label_bar({ label: LABEL_NAMES[label](), bar: start + 1 }) : m.deck_was_bar({ bar: start + 1 });
}
