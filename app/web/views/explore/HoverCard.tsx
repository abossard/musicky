import { useCallback } from 'react';
import { bpmText } from '../../../core/bars';
import type { Track } from '../../../core/types';
import { Canvas } from '../../Canvas';
import { drawStrip } from '../../draw/strip';
import { useStore } from '../../store';
import type { Point, Size } from './camera';

const WIDTH = 272;
const HEIGHT = 150;
const GAP = 18;

/** The most important facts of the track under the pointer. It is beside the dot and never covers it. */
export function HoverCard({ track, at, room }: { track: Track; at: Point; room: Size }) {
  const inSet = useStore((s) => s.session.state.set.some((item) => item.id === track.id));
  const draw = useCallback((canvas: HTMLCanvasElement) => drawStrip(canvas, track), [track]);
  const right = at.x + GAP;
  const fitsRight = right + WIDTH + 8 <= room.width;
  return (
    <div
      className="hover-card"
      style={{ width: WIDTH, height: HEIGHT, left: Math.max(8, fitsRight ? right : at.x - GAP - WIDTH), top: Math.max(8, Math.min(room.height - HEIGHT - 8, at.y - HEIGHT / 2)) }}
    >
      <strong className="cut">{track.title}</strong>
      <span className="cut dim">{track.artist || 'Artist unknown'}</span>
      <Canvas className="hover-strip" draw={draw} aria-hidden="true" />
      <span className="hover-facts">
        <span>{bpmText(track)} BPM</span>
        <span>{track.key ?? 'key unknown'}</span>
        <span>{track.energy == null ? 'energy unknown' : `energy ${track.energy}`}</span>
        {inSet && <span className="is-in-set">in the set</span>}
      </span>
    </div>
  );
}
