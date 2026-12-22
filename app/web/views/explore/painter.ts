import type { GroupId, TrackId } from '../../../core/types';
import { dotRadius, toneColour, type Dot } from '../../draw/map';
import { COLOR, DIM, GROUND, INK, prepare } from '../../draw/strip';
import { toScreen, type Camera, type Point, type Size } from './camera';
import { createCoverPictures, type PlacedCover } from './covers';
import { overlaps, placeNames, type Box } from './labels';

export interface TrackDot extends Dot {
  id: TrackId;
  title: string;
  /** Names the picture. Missing when there is none. */
  cover?: string;
}

/** A track on the map. */
export type Place = Point & { id: TrackId };

export interface GroupName extends Point {
  id: GroupId;
  text: string;
  state: 'plain' | 'quiet' | 'chosen';
}

/** All that the map shows. A change of one part draws the map again. */
export interface Scene {
  dots: readonly TrackDot[];
  /** The most important name is first. */
  names: readonly GroupName[];
  /** The set, in its order. */
  set: readonly Place[];
  /** The track in the deck. While it plays, the map shows its title. */
  loaded: TrackDot | null;
  /** The track under the pointer, here or in the list. */
  pointed: Place | null;
  /** While a track plays: how far the present beat is, 0 to 1. */
  beat: (() => number) | null;
  /** The line that the person draws, in screen pixels. */
  lasso: readonly Point[];
}

/** From where the person sees the scene. */
export interface View {
  camera: Camera;
  size: Size;
  dotSize: number;
  /** The dots that can have a title, the brightest first. */
  brightest: readonly TrackDot[];
  /** The dots with enough space for a cover. */
  covers: readonly PlacedCover<TrackDot>[];
}

export interface Painter {
  /** Draws the marks, and tells where the names are. */
  paint(scene: Scene, view: View): PlacedName[];
  dispose(): void;
}

export interface PlacedName {
  id: GroupId;
  box: Box;
}

const NAME_FONT = '800 20px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
const SMALL_NAME_FONT = NAME_FONT.replace('20px', '17px');
const TITLE_FONT = '600 14px "Sofia Sans Variable", sans-serif';
const NAME_HEIGHT = 26;
/** On a small map, the names of the largest groups are enough until the person comes nearer. */
const SMALL_MAP = { width: 500, names: 4, zoom: 1.6 };
const MAX_TITLES = 45;
/** A set with more tracks has a quiet line, and only the way to and from the track in the deck is clear. */
const LONG_SET = 20;
/** The mean distance between dots, in pixels: from the first title to all titles. */
const TITLE_SPACE = { first: 52, all: 72 };
/** The buttons are here. No text goes behind them. */
const TOOLS_HEIGHT = 58;
/** With only a few tracks, the names of the groups do not cover the covers. */
const FEW_TRACKS = 60;
/** A cover of this side has the dot in its corner, so its tone stays in view. */
const COVER_WITH_DOT = 24;
/** From the middle of the track in the deck to its title. The ring is between them. */
const RING_SPACE = 20;
export const stillness = matchMedia('(prefers-reduced-motion: reduce)');

const titleOf = ({ title }: TrackDot) => (title.length > 30 ? `${title.slice(0, 29).trimEnd()}…` : title);

/**
 * Draws all marks of the sound map that are not plain dots: covers, the set, rings, titles, names of groups, and the lasso.
 * `onNews` runs when a font or a cover is ready and the map must be drawn again.
 */
export function createPainter(paper: HTMLCanvasElement, onNews: () => void): Painter {
  const { g } = prepare(paper);
  const widths = new Map<string, number>();
  let scene: Scene;
  let view: View;
  let size: Size;
  let dotSize: number;
  const pictures = createCoverPictures(onNews);
  /** The covers in the present picture. */
  const drawn = new Map<TrackId, Box>();

  function widthOf(text: string, font: string) {
    const key = font + text;
    if (!widths.has(key)) {
      g.font = font;
      widths.set(key, g.measureText(text).width);
    }
    return widths.get(key)!;
  }
  void Promise.all([document.fonts.load(NAME_FONT), document.fonts.load(TITLE_FONT)]).then(() => {
    widths.clear();
    onNews();
  });

  const screen = (point: Point) => toScreen(view.camera, size, point);
  const nameFont = () => (size.width < SMALL_MAP.width ? SMALL_NAME_FONT : NAME_FONT);

  function around(point: Point, radius: number): Box {
    const { x, y } = screen(point);
    return { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius };
  }

  function paintLine(line: readonly Point[], width: number, alpha: number) {
    g.lineWidth = width;
    g.globalAlpha = alpha;
    g.beginPath();
    line.forEach(({ x, y }) => g.lineTo(x, y));
    g.stroke();
    g.globalAlpha = 1;
  }

  function paintCovers() {
    drawn.clear();
    // The middle of the view is first, because the person looks there.
    const middle = ({ box }: PlacedCover<TrackDot>) => Math.abs(box.x + box.width / 2 - size.width / 2) + Math.abs(box.y + box.height / 2 - size.height / 2);
    pictures.want(view.covers.toSorted((a, b) => middle(a) - middle(b)).map((cover) => cover.dot));
    let isSoft = false;
    for (const { dot, box, alpha } of view.covers) {
      const picture = pictures.get(dot);
      if (!picture) continue;
      const share = stillness.matches ? 1 : picture.share;
      if (share < 1) isSoft = true;
      g.globalAlpha = alpha * share;
      g.fillStyle = GROUND;
      g.fillRect(box.x - 1, box.y - 1, box.width + 2, box.height + 2);
      g.drawImage(picture.image, box.x, box.y, box.width, box.height);
      if (dot.look === 'chosen') frame(box, INK, 2);
      if (alpha * share > 0.5) drawn.set(dot.id, box);
      if (box.width >= COVER_WITH_DOT) cornerDot(dot, box);
    }
    g.globalAlpha = 1;
    if (isSoft) onNews();
  }

  function cornerDot({ tone }: TrackDot, { x, y, width, height }: Box) {
    g.beginPath();
    g.arc(x + width - 2, y + height - 2, dotRadius(tone, 0.8), 0, 7);
    g.fillStyle = toneColour(tone);
    g.fill();
    g.strokeStyle = GROUND;
    g.lineWidth = 1.5;
    g.stroke();
  }

  function frame({ x, y, width, height }: Box, colour: string, line: number) {
    const gap = line / 2 + 1;
    g.strokeStyle = colour;
    g.lineWidth = line;
    g.beginPath();
    g.roundRect(x - gap, y - gap, width + 2 * gap, height + 2 * gap, 6);
    g.stroke();
  }

  function paintSetLine() {
    const line = scene.set.map(screen);
    g.strokeStyle = g.fillStyle = COLOR.drop;
    g.lineJoin = 'round';
    const isLong = line.length > LONG_SET;
    paintLine(line, isLong ? 1.5 : 2, isLong ? 0.3 : 1);
    const { loaded } = scene;
    const now = loaded ? scene.set.findIndex(({ x, y }) => x === loaded.x && y === loaded.y) : -1;
    if (isLong && now >= 0) paintLine(line.slice(Math.max(0, now - 1), now + 2), 2.5, 1);
  }

  function paintSetMarks() {
    for (const track of scene.set) {
      const box = drawn.get(track.id);
      if (box) {
        frame(box, COLOR.drop, 3);
        continue;
      }
      const { x, y } = screen(track);
      g.fillStyle = COLOR.drop;
      g.strokeStyle = GROUND;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, Math.max(4, 6.5 * dotSize), 0, 7);
      g.fill();
      g.stroke();
    }
  }

  /** Around a dot, or around its cover. */
  function ring(track: Place, radius: number, width: number) {
    const box = drawn.get(track.id);
    if (box) {
      const more = Math.max(0, radius - 11);
      return frame({ x: box.x - more, y: box.y - more, width: box.width + 2 * more, height: box.height + 2 * more }, INK, width);
    }
    const { x, y } = screen(track);
    g.strokeStyle = INK;
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, radius, 0, 7);
    g.stroke();
  }

  /** The place of the title beside its dot. Null: the dot is not in view. */
  function titleBox(dot: TrackDot, besideDot: number): Box | null {
    const cover = drawn.get(dot.id);
    const distance = cover ? Math.max(besideDot, cover.width / 2 + 8) : besideDot;
    const at = screen(dot);
    if (at.x < 0 || at.y < TOOLS_HEIGHT + 9 || at.x > size.width || at.y > size.height - 9) return null;
    const width = widthOf(titleOf(dot), TITLE_FONT);
    const box = { y: at.y - 9, width, height: 18 };
    if (at.x + distance + width <= size.width) return { ...box, x: at.x + distance };
    if (at.x - distance - width >= 0) return { ...box, x: at.x - distance - width };
    return { ...box, x: Math.max(4, Math.min(size.width - width - 4, at.x - width / 2)), y: at.y + distance };
  }

  /** The title of the track that plays, and the titles of the brightest dots when there is enough space between the dots. */
  function paintTitles(names: Box[], playing: Box | null) {
    g.font = TITLE_FONT;
    g.textBaseline = 'middle';
    g.strokeStyle = GROUND;
    g.fillStyle = INK;
    g.lineWidth = 4;
    const write = (dot: TrackDot, { x, y }: Box) => {
      g.strokeText(titleOf(dot), x, y + 10);
      g.fillText(titleOf(dot), x, y + 10);
    };
    if (playing) write(scene.loaded!, playing);

    const space = Math.sqrt((size.width * size.height) / Math.max(1, scene.dots.length)) * view.camera.zoom;
    const share = Math.min(1, Math.max(0, (space - TITLE_SPACE.first) / (TITLE_SPACE.all - TITLE_SPACE.first)));
    const taken = [...names, ...drawn.values(), ...(playing ? [playing] : [])];
    const most = taken.length + Math.round(share * MAX_TITLES);
    for (const dot of view.brightest) {
      if (taken.length === most) break;
      const box = titleBox(dot, dot.id === scene.loaded?.id ? RING_SPACE : dotRadius(dot.tone, dotSize) + 6);
      if (!box || (playing && dot.id === scene.loaded!.id) || taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      write(dot, box);
    }
  }

  function paintName({ text, state }: GroupName, { x, y, width, height }: Box) {
    g.font = nameFont();
    g.textBaseline = 'middle';
    const at = [x + 7, y + height / 2 + 1] as const;
    if (state === 'chosen') {
      g.fillStyle = INK;
      g.beginPath();
      g.roundRect(x, y, width, height, 4);
      g.fill();
    } else {
      // Only an edge around the letters, so that the dots behind the name stay in view.
      g.strokeStyle = GROUND;
      g.lineWidth = 6;
      g.lineJoin = 'round';
      g.strokeText(text, ...at);
    }
    g.fillStyle = { plain: INK, quiet: DIM, chosen: GROUND }[state];
    g.fillText(text, ...at);
  }

  function paintLasso() {
    if (scene.lasso.length < 2) return;
    g.beginPath();
    scene.lasso.forEach(({ x, y }) => g.lineTo(x, y));
    g.closePath();
    g.globalAlpha = 0.1;
    g.fillStyle = INK;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke();
  }

  function paint(newScene: Scene, newView: View): PlacedName[] {
    [scene, view] = [newScene, newView];
    ({ size, dotSize } = view);
    const ratio = devicePixelRatio || 1;
    if (paper.width !== Math.round(size.width * ratio) || paper.height !== Math.round(size.height * ratio)) prepare(paper);
    g.clearRect(0, 0, size.width, size.height);
    paintSetLine();
    paintCovers();
    paintSetMarks();
    if (scene.pointed) ring(scene.pointed, 9, 2);
    if (scene.loaded) ring(scene.loaded, 11 + (scene.beat && !stillness.matches ? 5 * (1 - scene.beat()) ** 3 : 0), 3);
    const playing = scene.loaded && scene.beat && titleBox(scene.loaded, RING_SPACE);
    const isSmall = size.width < SMALL_MAP.width && view.camera.zoom < SMALL_MAP.zoom;
    const names = isSmall ? scene.names.slice(0, SMALL_MAP.names) : scene.names;
    const boxes = placeNames(
      names.map((name) => ({ at: screen(name), width: widthOf(name.text, nameFont()) + 14 })),
      NAME_HEIGHT,
      { x: 0, y: TOOLS_HEIGHT, width: size.width, height: size.height - TOOLS_HEIGHT },
      [...(playing ? [playing] : []), ...(scene.loaded ? [around(scene.loaded, 12)] : []), ...(view.brightest.length <= FEW_TRACKS ? drawn.values() : [])],
    );
    const placed = names.flatMap(({ id }, i) => (boxes[i] ? [{ id, box: boxes[i] }] : []));
    paintTitles(placed.map((n) => n.box), playing);
    names.forEach((name, i) => boxes[i] && paintName(name, boxes[i]));
    paintLasso();
    return placed;
  }
  return { paint, dispose: pictures.dispose };
}
