import { useCallback } from 'react';
import type { Track } from '../../../core/types';
import { ArtistNames } from '../../artist';
import { Canvas } from '../../Canvas';
import { useStore } from '../../store';
import { drawStrip } from '../../wave';
import type { Point, Size } from './camera';
import { bpmText, m } from '../../words';

const WIDTH = 272;
const HEIGHT = 150;
const GAP = 18;

interface Props {
  track: Track;
  at: Point;
  /** Half of the size of the cover on the map, or 0 for a dot. */
  radius: number;
  room: Size;
  /** The pointer is on the card, so the card stays. */
  onEnter(): void;
  onLeave(): void;
}

/** The most important facts of the track under the pointer. It is beside the dot and never covers it. */
export function HoverCard({ track, at, radius, room, onEnter, onLeave }: Props) {
  const inSet = useStore((s) => s.session.state.set.some((item) => item.id === track.id));
  const draw = useCallback((canvas: HTMLCanvasElement) => drawStrip(canvas, track), [track]);
  const gap = GAP + radius;
  const right = at.x + gap;
  const fitsRight = right + WIDTH + 8 <= room.width;
  const top = Math.max(8, Math.min(room.height - HEIGHT - 8, at.y - HEIGHT / 2));
  return (
    <div
      className="hover-card"
      data-side={fitsRight ? 'right' : 'left'}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onWheel={onLeave}
      style={{ width: WIDTH, height: HEIGHT, left: Math.max(8, fitsRight ? right : at.x - gap - WIDTH), top, ['--dot' as string]: `${at.y - top}px` }}
    >
      <strong className="cut">{track.title}</strong>
      <span className="cut dim"><ArtistNames track={track} inList /></span>
      <Canvas className="hover-strip" draw={draw} aria-hidden="true" />
      <span className="hover-facts">
        <span>{m.deck_bpm({ bpm: bpmText(track) })}</span>
        <span>{track.key ?? m.core_unknown_key()}</span>
        <span>{track.energy == null ? m.core_unknown_energy() : m.deck_energy({ energy: track.energy })}</span>
        {inSet && <span className="is-in-set">{m.explore_in_set()}</span>}
      </span>
    </div>
  );
}
