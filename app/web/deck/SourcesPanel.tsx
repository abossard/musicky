import { IconArrowDown, IconArrowUp, IconCheck, IconCopy, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { barTime } from '../../core/bars';
import { ANALYSIS, analysisOn, checkedIn, OWN, saysOf, sourceName, type Part } from '../../core/edits';
import { differenceWords } from '../../core/gridDifference';
import { orderFor } from '../../core/layers';
import { ALL_SONGS, COLOR, type Track } from '../../core/types';
import { sourceOf, useStore } from '../store';
import { changeSection, copySource, setOrder, sourcesOf } from './edit';
import { editing } from './editing';
import './SourcesPanel.css';
import { LABEL_NAMES } from '../wave/look';
import { m, textOf } from '../words';

/**
 * The rows above the picture: who says something about the beat grid and the sections of this song. The first one counts most.
 * The person puts them in order, for this song or for all songs, and copies the corrections of a different program.
 */
export function SourcesPanel({ track }: { track: Track }) {
  const orders = useStore((s) => s.person.orders);
  const edit = useStore((s) => s.person.edits[track.id]);
  const [forAll, setForAll] = useState(false);
  const source = sourceOf(track.id) ?? track;
  const order = orderFor(source, { orders: forAll ? { [ALL_SONGS]: orders[ALL_SONGS] } : orders });
  const place = forAll ? ALL_SONGS : track.id;
  const move = (name: string, by: number) => {
    const next = order.filter((other) => other !== name);
    next.splice(order.indexOf(name) + by, 0, name);
    setOrder(place, next);
  };
  const checked = checkedIn(track);
  const all = track.sections.length;
  const isOwn = track.sections.every((s) => s.by === OWN);

  return (
    <div className="sources" role="group" aria-label={m.deck_sources()}>
      <div className="sources-head">
        <strong>{m.deck_priority()}</strong>
        <div className="segments" role="group" aria-label={m.deck_apply_to()}>
          <button aria-pressed={!forAll} onClick={() => setForAll(false)}>{m.deck_this_track()}</button>
          <button aria-pressed={forAll} onClick={() => setForAll(true)}>{m.collect_all_tracks()}</button>
        </div>
        {orders[place] && <button className="quiet" onClick={() => setOrder(place, null)}>{forAll ? m.deck_default_priority() : m.deck_same_as_all()}</button>}
        {forAll && orders[track.id] && <small>{m.deck_own_priority()}</small>}
        <span className="push sources-checked" role="status">{checked === all ? m.deck_sections_all_confirmed() : m.deck_sections_confirmed({ checked, all })}</span>
        <button disabled={isOwn} title={m.deck_confirm_all_title()} onClick={() => changeSection(track, { type: 'confirm' })}>
          <IconCheck size={18} stroke={1.75} /> {checked ? m.deck_confirm_rest() : m.deck_confirm_all()}
        </button>
        <button className="quiet icon" aria-label={m.app_close()} title={m.deck_close_key()} onClick={editing.close}>
          <IconX size={18} stroke={1.75} />
        </button>
      </div>
      <ol>
        {order.map((name, i) => {
          const says = saysOf(source, edit, name);
          const counts = i <= order.indexOf(ANALYSIS);
          const parts = name === ANALYSIS ? partsOf(analysisOn(track.grid, source)) : (says?.sections ?? []);
          const isEmpty = name !== ANALYSIS && !says;
          const shownName = textOf(sourceName(name));
          return (
            <li key={name} data-counts={counts} aria-label={shownName}>
              <span className="segments">
                <button className="icon" aria-label={m.deck_raise({ source: shownName })} disabled={!i} onClick={() => move(name, -1)}><IconArrowUp size={16} stroke={1.75} /></button>
                <button className="icon" aria-label={m.deck_lower({ source: shownName })} disabled={i === order.length - 1} onClick={() => move(name, 1)}><IconArrowDown size={16} stroke={1.75} /></button>
              </span>
              <strong>{shownName}</strong>
              <Strip parts={parts} duration={track.duration} />
              <small className="cut">
                {isEmpty
                  ? m.deck_no_data()
                  : [
                      parts.length > 0 && m.deck_sections_count({ count: parts.length }),
                      name !== ANALYSIS && says?.grid && m.deck_source_grid({ difference: textOf(differenceWords(source.grid, says.grid, track.duration)) }),
                      !counts && m.deck_ignored(),
                    ].filter(Boolean).join(', ')}
              </small>
              {says && name !== OWN && (
                <button title={m.deck_copy_title()} onClick={() => copySource(track, name)} disabled={isCopied(track, name)}>
                  <IconCopy size={16} stroke={1.75} /> {m.deck_copy_to_musicky()}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const partsOf = ({ sections, grid }: Track): Part[] => sections.map(({ label, start, end }) => ({ label, start: start ? barTime(grid, start) : 0, end: barTime(grid, end) }));

/** Musicky has all of it already. */
function isCopied(track: Track, name: string): boolean {
  const { source, edit } = sourcesOf(track);
  const { grid, sections = [] } = saysOf(source, undefined, name) ?? {};
  const has = (part: Part) => edit.sections?.some((own) => own.label === part.label && own.start === part.start && own.end === part.end);
  return sections.every(has) && (!grid || (edit.grid?.period === grid.period && edit.grid.firstDownbeat === grid.firstDownbeat));
}

/** What a source says, along the full song. */
function Strip({ parts, duration }: { parts: Part[]; duration: number }) {
  return (
    <span className="sources-strip" aria-hidden="true">
      {parts.map(({ start, end, label }) => (
        <span key={start} style={{ left: `${(start / duration) * 100}%`, width: `${((Math.min(end, duration) - start) / duration) * 100}%`, background: COLOR[label] }}>{LABEL_NAMES[label]()}</span>
      ))}
    </span>
  );
}
