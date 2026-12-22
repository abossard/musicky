import type { Point } from './camera';

export interface Gestures {
  /** The pointer moves without a button. Null: it left the map. */
  onPoint(at: Point | null): void;
  onClick(at: Point): void;
  onDoubleClick(at: Point): void;
  onPan(dx: number, dy: number): void;
  onZoom(at: Point, factor: number): void;
  /** Is this press the start of a lasso, not of a pan? */
  startsLasso(event: PointerEvent): boolean;
  /** The line so far. `add`: the person holds Shift, so the tracks go to the present choice. */
  onLasso(line: Point[], state: 'draws' | 'ready' | 'cancelled', add: boolean): void;
}

const CLICK_LIMIT = 5;

/** Turns mouse, touch and trackpad events into the actions of a map. Returns a function that stops it. */
export function listenToGestures(element: HTMLElement, on: Gestures): () => void {
  const stop = new AbortController();
  const pressed = new Map<number, Point>();
  let start: Point = { x: 0, y: 0 };
  let moved = false;
  let lasso: Point[] | null = null;

  const place = (event: MouseEvent): Point => {
    const box = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const listen = <K extends keyof HTMLElementEventMap>(name: K, handler: (event: HTMLElementEventMap[K]) => void) =>
    element.addEventListener(name, handler, { signal: stop.signal, passive: false });

  listen('pointerdown', (event) => {
    if (event.button !== 0) return;
    const at = place(event);
    pressed.set(event.pointerId, at);
    if (pressed.size > 1) {
      if (lasso) on.onLasso(lasso, 'cancelled', false);
      lasso = null;
      moved = true;
      return;
    }
    start = at;
    moved = false;
    lasso = on.startsLasso(event) ? [at] : null;
  });

  listen('pointermove', (event) => {
    const at = place(event);
    const last = pressed.get(event.pointerId);
    if (!last) {
      if (event.pointerType !== 'touch') on.onPoint(at);
      return;
    }
    if (!moved && Math.hypot(at.x - start.x, at.y - start.y) < CLICK_LIMIT) return;
    if (!moved || !element.hasPointerCapture(event.pointerId)) element.setPointerCapture(event.pointerId);
    moved = true;
    pressed.set(event.pointerId, at);
    if (lasso) {
      lasso = [...lasso, at];
      on.onLasso(lasso, 'draws', event.shiftKey);
    } else if (pressed.size === 1) {
      on.onPan(at.x - last.x, at.y - last.y);
    } else {
      const other = [...pressed].find(([id]) => id !== event.pointerId)![1];
      const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
      on.onPan((at.x - last.x) / 2, (at.y - last.y) / 2);
      on.onZoom(middle, Math.hypot(at.x - other.x, at.y - other.y) / Math.max(1, Math.hypot(last.x - other.x, last.y - other.y)));
    }
  });

  const release = (event: PointerEvent) => {
    if (!pressed.delete(event.pointerId) || !lasso) return;
    if (moved) on.onLasso(lasso, event.type === 'pointerup' ? 'ready' : 'cancelled', event.shiftKey);
    lasso = null;
  };
  listen('pointerup', release);
  listen('pointercancel', release);
  listen('pointerleave', (event) => !pressed.has(event.pointerId) && on.onPoint(null));

  // The second click of a double click is not one more click.
  listen('click', (event) => !moved && event.detail < 2 && on.onClick(place(event)));
  listen('dblclick', (event) => on.onDoubleClick(place(event)));

  listen('wheel', (event) => {
    event.preventDefault();
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    // A pinch on a trackpad arrives as a wheel event with Control, and with small steps.
    const speed = event.ctrlKey ? 0.01 : 0.0018;
    on.onZoom(place(event), Math.exp(-Math.max(-300, Math.min(300, event.deltaY * lines)) * speed));
  });

  return () => stop.abort();
}
