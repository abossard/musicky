import type { TrackId } from '../../../core/types';
import { watchGestures } from '../../gestures';
import { panBy, zoomAt, type Point } from './camera';
import { watchLongPress } from './longPress';
import type { Hit, Stage } from './stage';

export interface MapHandlers {
  /** The track under the pointer changed. */
  onHover(id: TrackId | null): void;
  onTap(hit: Hit): void;
  /** The person wants this track in the choice, or out of it. */
  onChoose(id: TrackId): void;
  /** The person drew a line around these tracks. `add`: they go to the present choice. */
  onLasso(ids: TrackId[], add: boolean): void;
  /** Does each drag draw a line now? With Shift, a drag always does. */
  drawsLasso(): boolean;
}

const DOUBLE_TAP = { time: 300, distance: 24, zoom: 2.5 };

/** Connects the pointer with the map. The map moves at once, without React. Returns a function that stops it. */
export function watchMap(stage: Stage, paper: HTMLElement, on: MapHandlers): () => void {
  const stop = new AbortController();
  let under: TrackId | null = null;
  let line: Point[] | null = null;
  let lastTap = { time: 0, at: { x: 0, y: 0 } };

  const place = (event: MouseEvent): Point => ({ x: event.offsetX, y: event.offsetY });
  const listen = (name: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'pointerleave', handler: (event: PointerEvent) => void) =>
    paper.addEventListener(name, handler, { signal: stop.signal });
  const startsLasso = (event: PointerEvent) => event.button === 0 && (event.shiftKey || on.drawsLasso());

  function point(hit: Hit) {
    paper.style.cursor = on.drawsLasso() ? 'crosshair' : hit ? 'pointer' : stage.camera().zoom > 1 ? 'grab' : 'default';
    const id = hit?.kind === 'track' ? hit.id : null;
    if (id === under) return;
    under = id;
    on.onHover(id);
  }

  listen('pointermove', (event) => {
    if (line) {
      line = [...line, place(event)];
      stage.show({ lasso: line });
    } else if (event.pointerType !== 'touch' && !event.buttons) point(stage.hit(place(event)));
  });
  listen('pointerleave', () => point(null));

  listen('pointerdown', (event) => {
    if (!startsLasso(event)) return;
    point(null);
    line = [place(event)];
    paper.setPointerCapture(event.pointerId);
  });
  const finish = (event: PointerEvent) => {
    if (!line) return;
    const drawn = line;
    line = null;
    stage.show({ lasso: [] });
    if (event.type === 'pointercancel') return;
    const hit = stage.hit(drawn[0]);
    if (drawn.length > 3) on.onLasso(stage.tracksInside(drawn), event.shiftKey);
    else if (hit?.kind === 'track') on.onChoose(hit.id);
  };
  listen('pointerup', finish);
  listen('pointercancel', finish);

  const press = watchLongPress(paper, (event) => {
    const hit = stage.hit(place(event));
    if (hit?.kind === 'track' && !line) on.onChoose(hit.id);
  });

  const stopGestures = watchGestures(paper, {
    mayDrag: (event) => !startsLasso(event),
    onChange({ dx, dy, zoom, at }) {
      point(null);
      stage.look(zoomAt(panBy(stage.camera(), stage.size(), dx, dy), stage.size(), at, zoom));
    },
    onTap(at) {
      if (press.isLong()) return;
      const time = performance.now();
      const again = time - lastTap.time < DOUBLE_TAP.time && Math.hypot(at.x - lastTap.at.x, at.y - lastTap.at.y) < DOUBLE_TAP.distance;
      lastTap = { time: again ? 0 : time, at };
      if (!again) return on.onTap(stage.hit(at));
      point(null);
      stage.look(zoomAt(stage.camera(), stage.size(), at, DOUBLE_TAP.zoom), true);
    },
  });

  return () => {
    stop.abort();
    press.stop();
    stopGestures();
  };
}
