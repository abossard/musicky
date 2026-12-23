import { IconAlertTriangle, IconDots, IconGripVertical, IconHeadphones, IconLink, IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerStop } from '@tabler/icons-react';
import { memo, useCallback } from 'react';
import type { Link } from '../../../core/graph';
import { reasonsFor } from '../../../core/reasons';
import type { Track, TrackId } from '../../../core/types';
import { Canvas } from '../../Canvas';
import { Cover } from '../../Cover';
import { player } from '../../player';
import { drawStrip } from '../../wave';
import { Numbers } from './Numbers';
import { listOf, m, textOf } from '../../words';

interface SetRowProps {
  id: TrackId;
  track: Track | undefined;
  /** The track before it in the set. */
  before: Track | undefined;
  /** The link from the track before. */
  link: Link | undefined;
  place: number;
  phase: string;
  chosen: boolean;
  /** The one row that the Tab key reaches. */
  active: boolean;
  cursor: boolean;
  dragged: boolean;
  playing: boolean;
  /** The person hears the change into this track now. */
  heard: boolean;
}

/** One track of the set, with a line that says how it follows the track before. The list handles the clicks: see `data-do`. */
export const SetRow = memo(function SetRow({ id, track, before, link, place, phase, chosen, active, cursor, dragged, playing, heard }: SetRowProps) {
  const title = track?.title ?? m.build_track_not_in_library();
  const tab = active ? 0 : -1;
  return (
    <div
      role="row"
      className="set-row"
      aria-selected={chosen}
      tabIndex={tab}
      data-block="track"
      data-id={id}
      data-phase={phase}
      data-place={place}
      data-cursor={cursor || undefined}
      data-dragged={dragged || undefined}
      data-playing={playing || undefined}
    >
      {track && before && <FitLine from={before} to={track} link={link} heard={heard} tab={tab} />}
      <span role="gridcell" className="set-place" data-handle="">
        <span>{place + 1}</span>
        <IconGripVertical size={18} stroke={1.75} aria-hidden />
      </span>
      <span role="gridcell" className="set-cover">
        {track && <Cover id={id} size={44} />}
        {playing ? <IconPlayerPauseFilled size={20} aria-label={m.build_playing()} /> : <IconPlayerPlayFilled size={20} aria-hidden />}
      </span>
      <span role="gridcell" className="set-name" title={track && `${track.title}\n${track.artist}`}>
        <strong className="cut">{title}</strong>
        <small className="cut">{track?.missing ? m.build_file_missing() : track?.artist}</small>
      </span>
      <span role="gridcell" className="set-numbers">
        {track && <Numbers track={track} />}
      </span>
      <span role="gridcell" className="set-strip">{track && <Strip track={track} />}</span>
      <span role="gridcell">
        <button className="quiet icon" data-do="menu" tabIndex={tab} aria-haspopup="menu" aria-label={m.build_row_menu_named({ title })} title={m.build_row_menu()}>
          <IconDots size={18} stroke={1.75} />
        </button>
      </span>
    </div>
  );
});

function Strip({ track }: { track: Track }) {
  const draw = useCallback((canvas: HTMLCanvasElement) => drawStrip(canvas, track), [track]);
  return <Canvas draw={draw} aria-hidden />;
}

/** The change from the track before. A click plays it and shows it. A full line is a link of the person. A line of points is a change that nobody heard yet. */
function FitLine({ from, to, link, heard, tab }: { from: Track; to: Track; link: Link | undefined; heard: boolean; tab: number }) {
  const reasons = reasonsFor(from, to, link);
  const isWeak = !link && reasons.some((r) => r.grade === 'weak' && r.of !== 'energy');
  // The energy is in the picture of the evening. Voices are only important when both sing.
  const why = reasons.filter((r) => r.of !== 'energy' && (r.of !== 'voices' || r.grade !== 'good')).map((r) => r.text);
  const whyText = listOf(why.map(textOf));
  const label = m.build_fit_label({ action: heard ? 'stop' : 'preview', from: from.title, to: to.title, linked: link ? 'yes' : 'no', reasons: whyText });
  return (
    <span role="gridcell" className="fit-cell">
      <button className="quiet fit" data-link={link ? '' : undefined} data-weak={isWeak || undefined} data-do="hear" tabIndex={tab} onPointerEnter={() => player.prepare(from, to, link)} onFocus={() => player.prepare(from, to, link)} aria-label={label}>
        <span className="cut">
          {isWeak && <><IconAlertTriangle size={16} stroke={2} aria-hidden /> <span className="fit-word">{m.build_review_transition()} </span></>}
          {link && <><IconLink size={16} stroke={1.75} aria-hidden /> {link.note || whyText}</>}
          {!link && whyText}
        </span>
        <span className="fit-hear">
          {heard ? <IconPlayerStop size={16} stroke={1.75} /> : <IconHeadphones size={16} stroke={1.75} />} <span className="fit-word">{heard ? m.deck_stop() : m.build_preview_transition()}</span>
        </span>
      </button>
    </span>
  );
}
