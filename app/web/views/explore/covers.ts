import type { TrackId } from '../../../core/types';
import { coverUrl } from '../../api';
import type { Point, Size } from './camera';
import type { Box } from './labels';

/* Dots become small covers when there is enough space around them. */

/** A dot that has a picture. */
export interface CoverDot extends Point {
  id: TrackId;
  cover?: string;
}

/** The longest side of a cover on the map, in CSS pixels. A picture of 96 pixels is sharp there on a screen with double density. */
const LARGEST = 48;
/** The side where a cover starts to show, and the side where it is fully there. */
const FADE = { from: 13, to: 22 };
/** The mean distance between the dots, in pixels: from the first covers to covers of full size. In a dense map, single covers are only noise. */
const MEAN_SPACE = { from: 34, to: 62 };
/** A thin space between two covers. */
const SHARE = 0.94;
/** Dots in the view, and a little outside of it, get their picture. */
const MARGIN = LARGEST;

/**
 * The space around each dot at zoom 1, in pixels: the distance to the nearest other dot, along the axis where it is larger.
 * Squares of this side never cover each other. With more zoom, the space grows in the same way.
 */
export function spaceAround(points: readonly Point[], map: Size): Float32Array {
  const spaces = new Float32Array(points.length).fill(Infinity);
  const side = Math.max(1, Math.ceil(Math.sqrt(points.length / 2)));
  const cell = (value: number) => Math.max(0, Math.min(side - 1, Math.floor(value * side)));
  const cells: number[][] = Array.from({ length: side * side }, () => []);
  points.forEach(({ x, y }, i) => cells[cell(y) * side + cell(x)].push(i));
  const width = Math.min(map.width, map.height) / side;
  points.forEach(({ x, y }, i) => {
    // Each ring of cells is farther away. The search ends when no closer dot is possible, or when the space is enough for any cover.
    for (let ring = 0; ring < side && spaces[i] > (ring - 1) * width; ring++) {
      for (let row = cell(y) - ring; row <= cell(y) + ring; row++) {
        const isEdge = Math.abs(row - cell(y)) === ring;
        for (let column = cell(x) - ring; column <= cell(x) + ring; column += isEdge || !ring ? 1 : 2 * ring) {
          if (row < 0 || column < 0 || row >= side || column >= side) continue;
          for (const other of cells[row * side + column]) {
            if (other !== i) spaces[i] = Math.min(spaces[i], Math.max(Math.abs(points[other].x - x) * map.width, Math.abs(points[other].y - y) * map.height));
          }
        }
      }
    }
  });
  return spaces;
}

/** The side of a cover, and how clear it is. The change is soft, so nothing jumps while the person zooms. */
export function coverSize(space: number, largest: number): { side: number; alpha: number } {
  const side = Math.min(largest, space * SHARE);
  return { side, alpha: clamp((side - FADE.from) / (FADE.to - FADE.from)) };
}
const clamp = (share: number) => Math.min(1, Math.max(0, share));

/** The longest side of a cover in a view with so much space for each dot. */
export const largestCover = (meanSpace: number) => LARGEST * clamp((meanSpace - MEAN_SPACE.from) / (MEAN_SPACE.to - MEAN_SPACE.from));

export interface PlacedCover<T extends CoverDot> {
  dot: T;
  box: Box;
  alpha: number;
}

/** The covers in view, for a map at `origin` with the size `scale` in pixels. */
export function placeCovers<T extends CoverDot>(dots: readonly T[], spaces: Float32Array, zoom: number, { origin, scale }: { origin: Point; scale: Point }, view: Size): PlacedCover<T>[] {
  const placed: PlacedCover<T>[] = [];
  const largest = largestCover(Math.sqrt((scale.x * scale.y) / Math.max(1, dots.length)));
  if (largest <= FADE.from) return placed;
  for (let i = 0; i < dots.length; i++) {
    const dot = dots[i];
    if (!dot.cover || spaces[i] * zoom * SHARE <= FADE.from) continue;
    const x = origin.x + dot.x * scale.x;
    const y = origin.y + dot.y * scale.y;
    if (x < -MARGIN || y < -MARGIN || x > view.width + MARGIN || y > view.height + MARGIN) continue;
    const { side, alpha } = coverSize(spaces[i] * zoom, largest);
    placed.push({ dot, alpha, box: { x: x - side / 2, y: y - side / 2, width: side, height: side } });
  }
  return placed;
}

const PIXELS = 96;
const AT_ONCE = 4;
const KEEP = 600;
const APPEAR = 200;

interface Picture {
  /** Null while it loads, and when there is no picture. */
  image: ImageBitmap | null;
  /** When it came, for a soft start. */
  at: number;
}

export interface CoverPictures {
  /** The picture, and how much of it to show now, 0 to 1. Null until it is here. */
  get(dot: CoverDot): { image: ImageBitmap; share: number } | null;
  /** Load these pictures, the first ones first. All older wishes that did not start are gone. */
  want(dots: readonly CoverDot[]): void;
  dispose(): void;
}

/** Loads the pictures for the map, only what is in view, and tells when a new one is here. */
export function createCoverPictures(onNew: () => void): CoverPictures {
  const known = new Map<string, Picture>();
  const canvas = new OffscreenCanvas(PIXELS, PIXELS);
  const g = canvas.getContext('2d')!;
  let queue: readonly CoverDot[] = [];
  let running = 0;
  let closed = false;

  /** The round corners are a part of the picture, because a clip for each cover in each frame is slow. */
  async function load({ id, cover }: CoverDot): Promise<ImageBitmap | null> {
    const answer = await fetch(coverUrl(id, PIXELS, cover!));
    if (answer.status !== 200) return null;
    const picture = await createImageBitmap(await answer.blob());
    g.clearRect(0, 0, PIXELS, PIXELS);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, PIXELS, PIXELS, 9);
    g.clip();
    g.drawImage(picture, 0, 0, PIXELS, PIXELS);
    g.restore();
    picture.close();
    return canvas.transferToImageBitmap();
  }

  function forget() {
    for (const [key, { image }] of known) {
      if (known.size <= KEEP) return;
      image?.close();
      known.delete(key);
    }
  }

  function next() {
    while (running < AT_ONCE && queue.length && !closed) {
      const [dot, ...rest] = queue;
      queue = rest;
      if (known.has(dot.cover!)) continue;
      const entry: Picture = { image: null, at: 0 };
      known.set(dot.cover!, entry);
      running++;
      void load(dot)
        .catch(() => null)
        .then((image) => {
          running--;
          if (closed) return image?.close();
          Object.assign(entry, { image, at: performance.now() });
          forget();
          if (image) onNew();
          next();
        });
    }
  }

  return {
    get(dot) {
      const picture = known.get(dot.cover!);
      if (!picture?.image) return null;
      // The last used one is at the end.
      known.delete(dot.cover!);
      known.set(dot.cover!, picture);
      return { image: picture.image, share: Math.min(1, (performance.now() - picture.at) / APPEAR) };
    },
    want(dots) {
      queue = dots.filter((dot) => !known.has(dot.cover!));
      next();
    },
    dispose() {
      closed = true;
      queue = [];
      known.forEach(({ image }) => image?.close());
      known.clear();
    },
  };
}
