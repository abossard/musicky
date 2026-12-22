/**
 * Touchpad, touch, pen and mouse as one simple stream: "move by this much, zoom by this factor around this point".
 *
 * - Touchpad: two fingers move, a pinch zooms. The system adds the momentum.
 * - Touch: one finger moves, two fingers move and zoom together. A flick goes on softly.
 * - Mouse: a drag moves, the wheel zooms.
 *
 * All events between two frames become one change, so the view draws at most once for each frame.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Change {
  dx: number;
  dy: number;
  /** 1 means no zoom. 2 means twice as large. */
  zoom: number;
  /** The point that stays under the fingers, in pixels of the element. */
  at: Point;
}

export interface GestureHandlers {
  onChange(change: Change): void;
  /** A press without a drag. */
  onTap?(at: Point, event: PointerEvent): void;
  /** Return false to keep a drag for something else, such as a selection. */
  mayDrag?(event: PointerEvent): boolean;
}

const TAP_DISTANCE = { mouse: 4, pen: 6, touch: 10 } as const;
const PINCH_SPEED = 0.01;
const WHEEL_SPEED = 0.0016;
const LINE = 16;
/** Share of the speed that is left after one second of gliding. */
const GLIDE_LEFT = 0.02;
const GLIDE_STOP = 0.02;
const SPEED_WINDOW = 80;

type WheelInput = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;

/** A mouse wheel sends whole, large steps in one direction. A touchpad sends small or two-way steps. */
export function isMouseWheel(e: WheelInput): boolean {
  if (e.deltaMode !== 0) return true;
  return e.deltaX === 0 && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY);
}

/** What one wheel event means. Browsers report a touchpad pinch as a wheel event with ctrlKey. */
export function readWheel(e: WheelInput): Omit<Change, 'at'> {
  const unit = e.deltaMode === 0 ? 1 : LINE;
  const [x, y] = [e.deltaX * unit, e.deltaY * unit];
  const pinch = e.ctrlKey || e.metaKey;
  if (pinch && !isMouseWheel(e)) return { dx: 0, dy: 0, zoom: Math.exp(-y * PINCH_SPEED) };
  if (pinch || (isMouseWheel(e) && !e.shiftKey)) return { dx: 0, dy: 0, zoom: Math.exp(-Math.max(-300, Math.min(300, y)) * WHEEL_SPEED) };
  return e.shiftKey && x === 0 ? { dx: -y, dy: 0, zoom: 1 } : { dx: -x, dy: -y, zoom: 1 };
}

const middle = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});

/** How fingers that moved from `before` to `after` change the view. */
export function readFingers(before: Point[], after: Point[]): Change {
  const [from, to] = [middle(before), middle(after)];
  const spread = (points: Point[]) => (points.length < 2 ? 0 : Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
  const [was, is] = [spread(before), spread(after)];
  return { dx: to.x - from.x, dy: to.y - from.y, zoom: was > 0 && is > 0 ? is / was : 1, at: to };
}

/** Follow all gestures on an element. Returns a function that stops it. */
export function watchGestures(element: HTMLElement, { onChange, onTap, mayDrag }: GestureHandlers): () => void {
  const fingers = new Map<number, Point>();
  let drawn: Point[] = [];
  let start: Point | null = null;
  let moved = false;
  let wheel: Change | null = null;
  let frame = 0;
  let trail: { time: number; at: Point }[] = [];
  let glide = 0;

  const place = (e: MouseEvent): Point => {
    const box = element.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const plan = () => (frame ||= requestAnimationFrame(flush));

  function flush() {
    frame = 0;
    if (wheel) onChange(wheel);
    wheel = null;
    const now = [...fingers.values()];
    if (moved && now.length && now.length === drawn.length) onChange(readFingers(drawn, now));
    drawn = now;
  }

  function addWheel(change: Omit<Change, 'at'>, at: Point) {
    stopGlide();
    wheel = wheel ? { dx: wheel.dx + change.dx, dy: wheel.dy + change.dy, zoom: wheel.zoom * change.zoom, at } : { ...change, at };
    plan();
  }

  const stopGlide = () => {
    cancelAnimationFrame(glide);
    glide = 0;
  };

  function startGlide(at: Point) {
    const first = trail.find((t) => t.time > performance.now() - SPEED_WINDOW);
    const last = trail[trail.length - 1];
    if (!first || !last || last.time - first.time < 10 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let vx = (last.at.x - first.at.x) / (last.time - first.time);
    let vy = (last.at.y - first.at.y) / (last.time - first.time);
    let before = performance.now();
    const step = (now: number) => {
      const passed = Math.min(50, now - before);
      before = now;
      onChange({ dx: vx * passed, dy: vy * passed, zoom: 1, at });
      const left = GLIDE_LEFT ** (passed / 1000);
      vx *= left;
      vy *= left;
      glide = Math.hypot(vx, vy) > GLIDE_STOP ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    addWheel(readWheel(e), place(e));
  };

  const onDown = (e: PointerEvent) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || mayDrag?.(e) === false) return;
    stopGlide();
    flush();
    if (!fingers.size) {
      start = place(e);
      moved = false;
      trail = [];
    }
    fingers.set(e.pointerId, place(e));
    drawn = [...fingers.values()];
    if (fingers.size > 1) moved = true;
    element.setPointerCapture(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    const at = place(e);
    fingers.set(e.pointerId, at);
    if (!moved && start && Math.hypot(at.x - start.x, at.y - start.y) > TAP_DISTANCE[e.pointerType as keyof typeof TAP_DISTANCE]) moved = true;
    if (!moved) return;
    if (fingers.size === 1) trail = [...trail.slice(-12), { time: performance.now(), at }];
    plan();
  };

  const onUp = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    flush();
    fingers.delete(e.pointerId);
    drawn = [...fingers.values()];
    // The finger that stays after a pinch must not flick the view.
    if (fingers.size) trail = [];
    else if (e.type === 'pointercancel') moved = false;
    else if (moved) startGlide(place(e));
    else onTap?.(place(e), e);
  };

  // Safari on the Mac reports a touchpad pinch with its own events.
  let scale = 1;
  const onSafariPinch = (e: Event) => {
    e.preventDefault();
    if (fingers.size) return;
    const now = (e as Event & { scale: number }).scale;
    if (e.type === 'gesturechange') addWheel({ dx: 0, dy: 0, zoom: now / scale }, place(e as MouseEvent));
    scale = e.type === 'gestureend' ? 1 : now;
  };

  const listeners: [string, EventListener][] = [
    ['wheel', onWheel as EventListener],
    ['pointerdown', onDown as EventListener],
    ['pointermove', onMove as EventListener],
    ['pointerup', onUp as EventListener],
    ['pointercancel', onUp as EventListener],
    ['gesturestart', onSafariPinch],
    ['gesturechange', onSafariPinch],
    ['gestureend', onSafariPinch],
  ];
  const touchAction = element.style.touchAction;
  element.style.touchAction = 'none';
  listeners.forEach(([type, f]) => element.addEventListener(type, f, { passive: false }));
  return () => {
    stopGlide();
    cancelAnimationFrame(frame);
    element.style.touchAction = touchAction;
    listeners.forEach(([type, f]) => element.removeEventListener(type, f));
  };
}
