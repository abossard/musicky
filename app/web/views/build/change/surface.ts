import { barLength } from '../../../../core/bars';
import type { Change } from '../../../../core/change';
import type { Track } from '../../../../core/types';
import { watchGestures } from '../../../gestures';
import { player } from '../../../player';
import { aroundChange, createChangeWave, type ChangePart } from '../../../wave';
import { inFirstSong, moved, PHRASE } from './move';

export interface ShownSong {
  track: Track;
  source: Track;
  curve: ArrayBuffer | null;
}

export interface ChangeContent {
  from: ShownSong;
  to: ShownSong;
  change: Change;
}

/** The picture of a change with its gestures. React hears about a drag at its end. */
export interface Surface {
  show(content: ChangeContent): void;
  dispose(): void;
}

const CURSOR: Record<ChangePart, string> = { start: 'ew-resize', end: 'ew-resize', from: 'grab', to: 'grab' };

/** `onShape` runs for each step of a drag, for the words beside the picture. `onDone` gets the change at the end. */
export function createSurface(canvas: HTMLCanvasElement, { onShape, onDone }: { onShape(change: Change): void; onDone(change: Change): void }): Surface {
  const wave = createChangeWave(canvas);
  let content: ChangeContent | null = null;
  let span: [number, number] = [0, 1];
  let touch: ChangePart | null = null;
  let frame = 0;
  /** The person moved or zoomed the picture, so it stays where it is. */
  let isMoved = false;

  function playhead(): number | null {
    const { playing, mode, id } = player.state();
    if (!content || !playing || (mode !== 'transition' && mode !== 'live') || (id !== content.from.track.id && id !== content.to.track.id)) return null;
    return inFirstSong(content.from.track, content.to.track, content.change, id, player.time());
  }
  const look = () => content && wave.look({ from: span[0], to: span[1], playhead: playhead(), touch });
  function follow() {
    cancelAnimationFrame(frame);
    look();
    if (playhead() != null) frame = requestAnimationFrame(follow);
  }
  function put(next: ChangeContent) {
    content = next;
    wave.show(next);
  }

  const stops = [
    player.subscribe(follow),
    watchGestures(canvas, {
      onChange(gesture) {
        if (!content) return;
        isMoved = true;
        span = [...wave.move(span, gesture)] as [number, number];
        look();
      },
      onDoubleTap() {
        if (!content) return;
        isMoved = false;
        span = [...aroundChange(content.from.track, content.change)] as [number, number];
        look();
      },
      grab(at, event) {
        if (!content) return null;
        const { part } = wave.at(at, event.pointerType === 'touch' ? 24 : 10);
        const isEdge = part === 'start' || part === 'end';
        const first = content;
        const start = span;
        const bar = barLength(first.from.track.grid);
        const isFine = event.shiftKey;
        const isSame = () => content!.from.track.id === first.from.track.id && content!.to.track.id === first.to.track.id;
        return {
          atOnce: isEdge,
          move(now) {
            if (!isSame()) return;
            touch = part;
            const by = ((now.x - at.x) / canvas.clientWidth) * ((start[1] - start[0]) / bar);
            const change = moved(first.from.track, first.to.track, first.change, part, by, isFine ? 1 : PHRASE);
            // The first song moves under the change, so the picture moves with it.
            if (part === 'from') span = [start[0] + (change.out - first.change.out) * bar, start[1] + (change.out - first.change.out) * bar];
            if (change !== content!.change) {
              put({ ...first, change });
              onShape(change);
            }
            look();
          },
          drop(end) {
            touch = null;
            if (!isSame()) return;
            const { change } = content!;
            if (!end || change === first.change) {
              span = start;
              put(first);
              onShape(first.change);
            } else {
              // The place that the person chose stays where they put it.
              isMoved = true;
              onDone(change);
            }
            look();
          },
        };
      },
    }),
  ];
  const onMove = (event: PointerEvent) => {
    if (!content || event.buttons || event.pointerType !== 'mouse') return;
    const { part } = wave.at({ x: event.offsetX, y: event.offsetY });
    canvas.style.cursor = CURSOR[part];
    if (part === touch) return;
    touch = part;
    look();
  };
  const onLeave = () => {
    touch = null;
    look();
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);

  return {
    show(next) {
      const isSame = content?.from.track.id === next.from.track.id && content.to.track.id === next.to.track.id;
      if (!isSame) isMoved = false;
      if (!isMoved) span = [...aroundChange(next.from.track, next.change)] as [number, number];
      put(next);
      follow();
    },
    dispose() {
      stops.forEach((stop) => stop());
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      wave.dispose();
    },
  };
}
