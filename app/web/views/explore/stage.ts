import type { GroupId, TrackId } from '../../../core/types';
import { createDotMap, dotRadius } from '../../draw/map';
import { isNear, limit, placeMap, toMap, toScreen, towards, type Camera, type Point, type Size } from './camera';
import { placeCovers, spaceAround, type PlacedCover } from './covers';
import { createPainter, stillness, type PlacedName, type Scene, type TrackDot } from './painter';
import { indexPlaces, isInside } from './places';

export type Hit = { kind: 'track'; id: TrackId } | { kind: 'group'; id: GroupId } | null;

export interface Stage {
  show(change: Partial<Scene>): void;
  camera(): Camera;
  size(): Size;
  /** Move the view, at once or softly. */
  look(camera: Camera, softly?: boolean): void;
  /** Bring a point into view. */
  visit(point: Point): void;
  /** Put a point in the middle and come nearer. Null: go back to the view from before, if the person did not move it. */
  follow(point: Point | null): void;
  hit(at: Point): Hit;
  /** Half of the size of this track on the screen, when it shows its cover. Else 0. */
  radiusOf(id: TrackId): number;
  tracksInside(lasso: readonly Point[]): TrackId[];
  dispose(): void;
}

const FOLLOW_ZOOM = 2;

/** The sound map on the screen: dots on `canvas`, all other marks on `paper` above it. Null when the browser cannot draw it. */
export function createStage(canvas: HTMLCanvasElement, paper: HTMLCanvasElement, start: Camera): Stage | null {
  const dotMap = createDotMap(canvas);
  if (!dotMap) return null;

  let scene: Scene = { dots: [], names: [], set: [], loaded: null, pointed: null, beat: null, lasso: [] };
  let camera = start;
  let goal: Camera | null = null;
  /** The view from before the map followed the sound. */
  let home: Camera | null = null;
  let size: Size = { width: paper.clientWidth, height: paper.clientHeight };
  let places = indexPlaces<TrackDot>([]);
  let brightest: TrackDot[] = [];
  let names: PlacedName[] = [];
  /** The space for a cover around each of the `brightest`, for this size of the map. Null: it changed. */
  let spaces: Float32Array | null = null;
  let covers: PlacedCover<TrackDot>[] = [];
  let frame = 0;
  let before = 0;

  const refresh = () => void (frame ||= requestAnimationFrame(paint));
  const painter = createPainter(paper, refresh);
  const screen = (point: Point) => toScreen(camera, size, point);

  /** Many dots need small dots. A near view needs larger dots. */
  function dotSize() {
    const space = Math.sqrt((size.width * size.height) / Math.max(1, scene.dots.length));
    return Math.min(1.1, Math.max(0.42, space / 25)) * camera.zoom ** 0.35;
  }

  function paint(now: number) {
    frame = 0;
    if (goal) {
      const share = 1 - Math.exp(-Math.min(50, now - before) / 130);
      camera = towards(camera, goal, share);
      if (isNear(camera, goal)) [camera, goal] = [goal, null];
    }
    before = now;
    if (size.width && size.height) {
      dotMap!.draw({ ...size, ...placeMap(camera, size), dotSize: dotSize() });
      const { origin, scale } = placeMap(camera, size);
      spaces ??= spaceAround(brightest, { width: scale.x / camera.zoom, height: scale.y / camera.zoom });
      covers = placeCovers(brightest, spaces, camera.zoom, { origin, scale }, size);
      names = painter.paint(scene, { camera, size, dotSize: dotSize(), brightest, covers });
    }
    if (goal || (scene.beat && scene.loaded && !stillness.matches)) refresh();
  }

  function look(next: Camera, softly = false) {
    goal = softly && !stillness.matches ? limit(next) : null;
    if (!goal) camera = limit(next);
    refresh();
  }

  const observer = new ResizeObserver(() => {
    size = { width: paper.clientWidth, height: paper.clientHeight };
    spaces = null;
    refresh();
  });
  observer.observe(paper);
  // The page sends "resize" also when the window goes to a screen with a different pixel density.
  addEventListener('resize', refresh);

  return {
    show(change) {
      scene = { ...scene, ...change };
      if (change.dots) {
        dotMap.load(change.dots);
        const clear = change.dots.filter((dot) => dot.look !== 'faint');
        places = indexPlaces(clear);
        brightest = clear.sort((a, b) => b.tone - a.tone);
        spaces = null;
      }
      refresh();
    },
    camera: () => camera,
    size: () => size,
    look(next, softly) {
      home = null;
      look(next, softly);
    },
    visit(point) {
      const { x, y } = screen(point);
      const inView = x > 40 && y > 70 && x < size.width - 40 && y < size.height - 40;
      if (!inView) look({ ...point, zoom: (goal ?? camera).zoom }, true);
    },
    follow(point) {
      const { zoom } = goal ?? camera;
      if (point) {
        home ??= goal ?? camera;
        look({ ...point, zoom: Math.max(FOLLOW_ZOOM, zoom) }, true);
      } else if (home) {
        look(home, true);
        home = null;
      }
    },
    hit(at) {
      const name = names.find(({ box }) => at.x >= box.x && at.y >= box.y && at.x <= box.x + box.width && at.y <= box.y + box.height);
      if (name) return { kind: 'group', id: name.id };
      const cover = covers.find(({ box, alpha }) => alpha === 1 && at.x >= box.x && at.y >= box.y && at.x <= box.x + box.width && at.y <= box.y + box.height);
      if (cover) return { kind: 'track', id: cover.dot.id };
      const { scale } = placeMap(camera, size);
      const reach = Math.max(14, dotRadius(1, dotSize()) + 4);
      const dot = places.near(toMap(camera, size, at), reach / scale.x, reach / scale.y);
      return dot && { kind: 'track', id: dot.id };
    },
    radiusOf: (id) => (covers.find(({ dot }) => dot.id === id)?.box.width ?? 0) / 2,
    tracksInside: (lasso) => brightest.filter((dot) => isInside(lasso, screen(dot))).map((dot) => dot.id),
    dispose() {
      cancelAnimationFrame(frame);
      // No later event, such as a loaded font, can start a new frame.
      frame = -1;
      observer.disconnect();
      removeEventListener('resize', refresh);
      dotMap.dispose();
      painter.dispose();
    },
  };
}
