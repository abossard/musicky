import { IconAlertTriangle, IconDots, IconGripVertical, IconHeadphones, IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerStop } from '@tabler/icons-react';
import { memo, useCallback } from 'react';
import { describeFit, fit } from '../../../core/fit';
import type { Track, TrackId } from '../../../core/types';
import { Canvas } from '../../Canvas';
import { Cover } from '../../Cover';
import { drawStrip } from '../../draw/strip';
import { player } from '../../player';
import { Numbers } from './Numbers';

interface SetRowProps {
  id: TrackId;
  track: Track | undefined;
  /** The track before it in the set. */
  before: Track | undefined;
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
export const SetRow = memo(function SetRow({ id, track, before, place, phase, chosen, active, cursor, dragged, playing, heard }: SetRowProps) {
  const title = track?.title ?? 'This track is not in the library';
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
      {track && before && <FitLine from={before} to={track} heard={heard} tab={tab} />}
      <span role="gridcell" className="set-place" data-handle="">
        <span>{place + 1}</span>
        <IconGripVertical size={18} stroke={1.75} aria-hidden />
      </span>
      <span role="gridcell" className="set-cover">
        {track && <Cover id={id} size={44} />}
        {playing ? <IconPlayerPauseFilled size={20} aria-label="Plays now" /> : <IconPlayerPlayFilled size={20} aria-hidden />}
      </span>
      <span role="gridcell" className="set-name" title={track && `${track.title}\n${track.artist}`}>
        <strong className="cut">{title}</strong>
        <small className="cut">{track?.missing ? 'The file is not at its place' : track?.artist}</small>
      </span>
      <span role="gridcell" className="set-numbers">
        {track && <Numbers track={track} />}
      </span>
      <span role="gridcell" className="set-strip">{track && <Strip track={track} />}</span>
      <span role="gridcell">
        <button className="quiet icon" data-do="menu" tabIndex={tab} aria-haspopup="menu" aria-label={`Move or remove ${title}`} title="Move or remove">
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

/** The change from the track before. A click plays it. */
function FitLine({ from, to, heard, tab }: { from: Track; to: Track; heard: boolean; tab: number }) {
  const how = fit(from, to);
  return (
    <span role="gridcell" className="fit-cell">
      <button className={how.good ? 'quiet fit' : 'quiet fit bad'} data-do="hear" tabIndex={tab} onPointerEnter={() => player.prepare(from, to)} onFocus={() => player.prepare(from, to)} aria-label={`${heard ? 'Stop' : 'Hear'} the change from ${from.title} to ${to.title}, ${describeFit(how)}`}>
        <span className="cut">
          {!how.good && (
            <>
              <IconAlertTriangle size={16} stroke={2} aria-hidden /> <span className="fit-word">Check this change: </span>
            </>
          )}
          {describeFit(how)}
        </span>
        <span className="fit-hear">
          {heard ? <IconPlayerStop size={16} stroke={1.75} /> : <IconHeadphones size={16} stroke={1.75} />} <span className="fit-word">{heard ? 'Stop' : 'Hear the change'}</span>
        </span>
      </button>
    </span>
  );
}
