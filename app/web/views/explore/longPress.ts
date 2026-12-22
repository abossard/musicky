import type { Point } from './camera';

const REST = 480;
const MAX_MOVE = 10;

/** Calls `onPress` when a finger rests on the element. The click that can follow does not arrive. */
export function watchLongPress(element: HTMLElement, onPress: (event: PointerEvent) => void) {
  const stop = new AbortController();
  let timer = 0;
  let long = false;
  let start: Point = { x: 0, y: 0 };
  const listen = <K extends keyof HTMLElementEventMap>(name: K, handler: (event: HTMLElementEventMap[K]) => void, capture = false) =>
    element.addEventListener(name, handler, { signal: stop.signal, capture });
  const cancel = () => clearTimeout(timer);

  listen('pointerdown', (event) => {
    long = false;
    cancel();
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    start = { x: event.clientX, y: event.clientY };
    timer = window.setTimeout(() => {
      long = true;
      onPress(event);
    }, REST);
  });
  listen('pointermove', (event) => Math.hypot(event.clientX - start.x, event.clientY - start.y) > MAX_MOVE && cancel());
  listen('pointerup', cancel);
  listen('pointercancel', cancel);
  listen('contextmenu', (event) => long && event.preventDefault());
  listen('click', (event) => long && event.stopPropagation(), true);

  return {
    /** Was the last press a long press? */
    isLong: () => long,
    stop() {
      cancel();
      stop.abort();
    },
  };
}
