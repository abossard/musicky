/**
 * Touchpad, touch, pen and mouse as one simple stream: "move by this much, zoom by this factor around this point".
 *
 * - Touchpad: two fingers move, a pinch zooms. The system adds the momentum.
 * - Touch: one finger moves, two fingers move and zoom together. A flick goes on softly.
 * - Mouse: a drag moves, the wheel zooms.
 * - A drag of something in the view goes to that thing: with a mouse at once, with a finger after a long press.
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

/** Something in the view that the person holds. The view does not move with this pointer. */
export interface Grabbed {
  /** A finger also drags it at once, without a long press. For a thing in a place where the view does not move. */
  atOnce?: boolean;
  /** At the start of the drag, and then at most once for each frame. */
  move(at: Point): void;
  /** The person lets it go. Null: the drag did not come to its end. */
  drop(at: Point | null): void;
}

export interface GestureHandlers {
  onChange(change: Change): void;
  /** A press without a drag. */
  onTap?(at: Point): void;
  /** The second of two fast taps at one place. The first one is a tap. */
  onDoubleTap?(at: Point): void;
  /** Return false to keep a drag for something else, such as a selection. */
  mayDrag?(event: PointerEvent): boolean;
  /** What a drag from this point moves, or null for the view. The first `move` tells that the drag starts: a finger holds the thing, or a mouse pulls it. */
  grab?(at: Point, event: PointerEvent): Grabbed | null;
}

const TAP_DISTANCE = { mouse: 4, pen: 6, touch: 10 } as const;
const DOUBLE_TAP = { time: 300, distance: 24 };
/** A finger that rests for this time holds the thing under it, in milliseconds. */
const HOLD = 280;
const PINCH_SPEED = 0.01;
const WHEEL_SPEED = 0.0016;
const LINE = 16;
/** Share of the speed that is left after one second of gliding. */
const GLIDE_LEFT = 0.02;
const GLIDE_STOP = 0.02;
const SPEED_WINDOW = 80;

type WheelInput = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;

/** The smallest step of a mouse wheel on a Mac: a tenth of 40, in binary parts. */
const MAC_STEP = 4 + 1 / 4096;

/** A mouse wheel sends 100, 120, or steps of a Mac. A touchpad starts with small whole steps, or moves to the side too. */
export function isMouseWheel(e: WheelInput): boolean {
  if (e.deltaMode !== 0) return true;
  if (e.deltaX !== 0 || e.deltaY === 0) return false;
  return Number.isInteger(e.deltaY) ? Math.abs(e.deltaY) >= 100 : Number.isInteger(e.deltaY / MAC_STEP);
}

/** What one wheel event means. Browsers report a touchpad pinch as a wheel event with ctrlKey. */
export function readWheel(e: WheelInput, mouse = isMouseWheel(e)): Omit<Change, 'at'> {
  const unit = e.deltaMode === 0 ? 1 : LINE;
  const [x, y] = [e.deltaX * unit, e.deltaY * unit];
  const pinch = e.ctrlKey || e.metaKey;
  if (pinch && !mouse) return { dx: 0, dy: 0, zoom: Math.exp(-y * PINCH_SPEED) };
  if (pinch || (mouse && !e.shiftKey)) return { dx: 0, dy: 0, zoom: Math.exp(-Math.max(-300, Math.min(300, y)) * WHEEL_SPEED) };
  return e.shiftKey && x === 0 ? { dx: -y, dy: 0, zoom: 1 } : { dx: -x, dy: -y, zoom: 1 };
}

/** After this time without a wheel event, in milliseconds, a new gesture starts. */
const WHEEL_PAUSE = 200;

/** Reads all wheel events of one element. The start of a gesture shows the device, because a fast swipe later has steps as large as a mouse wheel. */
export function createWheelReader(): (e: WheelInput & Pick<Event, 'timeStamp'>) => Omit<Change, 'at'> {
  let mouse = false;
  let last = -Infinity;
  return (e) => {
    if (e.timeStamp - last > WHEEL_PAUSE) mouse = isMouseWheel(e);
    last = e.timeStamp;
    return readWheel(e, mouse);
  };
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
export function watchGestures(element: HTMLElement, { onChange, onTap, onDoubleTap, mayDrag, grab }: GestureHandlers): () => void {
  const fingers = new Map<number, Point>();
  let drawn: Point[] = [];
  let start: Point | null = null;
  /** This press moves the view, or it only stops a view that glides. So it is not a tap. */
  let moved = false;
  let lastTap = { time: -Infinity, at: { x: 0, y: 0 } };
  const readOne = createWheelReader();
  let wheel: Change | null = null;
  let frame = 0;
  let trail: { time: number; at: Point }[] = [];
  let glide = 0;
  /** The thing under the first pointer. It is `held` when the drag of it started. */
  let thing: { is: Grabbed; id: number; held: boolean } | null = null;
  let hold = 0;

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
    if (thing?.held) {
      if (now[0] && now[0] !== drawn[0]) thing.is.move(now[0]);
      drawn = now;
      return;
    }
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
    addWheel(readOne(e), place(e));
  };

  function tap(at: Point) {
    const time = performance.now();
    const again = time - lastTap.time < DOUBLE_TAP.time && Math.hypot(at.x - lastTap.at.x, at.y - lastTap.at.y) < DOUBLE_TAP.distance;
    lastTap = { time: again ? -Infinity : time, at };
    if (again) onDoubleTap?.(at);
    else onTap?.(at);
  }

  function startHold() {
    clearTimeout(hold);
    if (!thing || thing.held) return;
    thing.held = true;
    drawn = [...fingers.values()];
    thing.is.move(drawn[0]);
  }

  /** Forget the thing. It hears about the end only when the drag of it started. */
  function release(at: Point | null) {
    clearTimeout(hold);
    const { is, held } = thing!;
    thing = null;
    if (held) is.drop(at);
  }

  const onDown = (e: PointerEvent) => {
    // One hand holds a thing. A second finger does not disturb it.
    if (thing?.held) return;
    // On a Mac, Ctrl and a click open the menu of the system.
    if ((e.pointerType === 'mouse' && (e.button !== 0 || e.ctrlKey)) || mayDrag?.(e) === false) return;
    const glided = glide !== 0;
    stopGlide();
    flush();
    if (!fingers.size) {
      start = place(e);
      moved = glided;
      trail = [];
    }
    fingers.set(e.pointerId, place(e));
    drawn = [...fingers.values()];
    if (fingers.size > 1) moved = true;
    element.setPointerCapture(e.pointerId);
    if (thing) release(null);
    const under = fingers.size === 1 && !glided && grab?.(place(e), e);
    if (!under) return;
    thing = { is: under, id: e.pointerId, held: false };
    if (e.pointerType === 'touch' && !under.atOnce) hold = window.setTimeout(startHold, HOLD);
  };

  const onMove = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    // The release of the button did not arrive, for example because a menu of the system took it.
    if (e.pointerType === 'mouse' && !e.buttons) return cancel(e.pointerId);
    const at = place(e);
    fingers.set(e.pointerId, at);
    if (!moved && start && Math.hypot(at.x - start.x, at.y - start.y) > TAP_DISTANCE[e.pointerType as keyof typeof TAP_DISTANCE]) {
      moved = true;
      // A finger that moves at once moves the view.
      if (thing && e.pointerType === 'touch' && !thing.held && !thing.is.atOnce) release(null);
      else startHold();
    }
    if (!moved && !thing?.held) return;
    if (fingers.size === 1) trail = [...trail.slice(-12), { time: performance.now(), at }];
    plan();
  };

  function cancel(id: number) {
    leave(id);
    if (thing?.id === id) release(null);
  }

  function leave(id: number) {
    fingers.delete(id);
    drawn = [...fingers.values()];
    // The finger that stays after a pinch must not flick the view.
    if (fingers.size) trail = [];
  }

  const onUp = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    flush();
    leave(e.pointerId);
    if (thing?.held) return release(place(e));
    if (thing) release(null);
    if (fingers.size) return;
    if (moved) startGlide(place(e));
    else tap(place(e));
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
    ['pointercancel', ((e: PointerEvent) => cancel(e.pointerId)) as EventListener],
    // A finger that holds a thing does not open the menu of the browser.
    ['contextmenu', (e) => thing?.held && e.preventDefault()],
    ['gesturestart', onSafariPinch],
    ['gesturechange', onSafariPinch],
    ['gestureend', onSafariPinch],
  ];
  const touchAction = element.style.touchAction;
  element.style.touchAction = 'none';
  listeners.forEach(([type, f]) => element.addEventListener(type, f, { passive: false }));
  return () => {
    if (thing) release(null);
    stopGlide();
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    element.style.touchAction = touchAction;
    listeners.forEach(([type, f]) => element.removeEventListener(type, f));
  };
}

/** The browser never zooms the page itself. styles.css stops the other gestures of the browser. */
export function guardPage() {
  addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
  for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
