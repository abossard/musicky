import type { GroupId, TrackId } from '../../../core/types';
import { dotRadius, type Dot } from '../../draw/map';
import { COLOR, DIM, GROUND, INK, prepare } from '../../draw/strip';
import { toScreen, type Camera, type Point, type Size } from './camera';
import { overlaps, placeNames, type Box } from './labels';

export interface TrackDot extends Dot {
  id: TrackId;
  title: string;
}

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
  set: readonly Point[];
  /** The track in the deck. While it plays, the map shows its title. */
  loaded: TrackDot | null;
  /** The track under the pointer, here or in the list. */
  pointed: Point | null;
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
}

export interface PlacedName {
  id: GroupId;
  box: Box;
}

const NAME_FONT = '800 20px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
const SMALL_NAME_FONT = NAME_FONT.replace('20px', '17px');
const TITLE_FONT = '600 14px "Sofia Sans Variable", sans-serif';
const NAME_HEIGHT = 26;
const MAX_TITLES = 45;
/** The mean distance between dots, in pixels: from the first title to all titles. */
const TITLE_SPACE = { first: 52, all: 72 };
/** The buttons are here. No text goes behind them. */
const TOOLS_HEIGHT = 58;
/** From the middle of the track in the deck to its title. The ring is between them. */
const RING_SPACE = 20;
export const stillness = matchMedia('(prefers-reduced-motion: reduce)');

const titleOf = ({ title }: TrackDot) => (title.length > 30 ? `${title.slice(0, 29).trimEnd()}…` : title);

/**
 * Draws all marks of the sound map that are not plain dots: the set, rings, titles, names of groups, and the lasso.
 * The result says where the names are. `onFonts` runs when the fonts are ready and the picture must be drawn again.
 */
export function createPainter(paper: HTMLCanvasElement, onFonts: () => void): (scene: Scene, view: View) => PlacedName[] {
  const { g } = prepare(paper);
  const widths = new Map<string, number>();
  let scene: Scene;
  let view: View;
  let size: Size;
  let dotSize: number;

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
    onFonts();
  });

  const screen = (point: Point) => toScreen(view.camera, size, point);
  const nameFont = () => (size.width < 500 ? SMALL_NAME_FONT : NAME_FONT);

  function around(point: Point, radius: number): Box {
    const { x, y } = screen(point);
    return { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius };
  }

  function paintSet() {
    const line = scene.set.map(screen);
    g.strokeStyle = g.fillStyle = COLOR.drop;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    line.forEach(({ x, y }) => g.lineTo(x, y));
    g.stroke();
    g.strokeStyle = GROUND;
    for (const { x, y } of line) {
      g.beginPath();
      g.arc(x, y, 6.5, 0, 7);
      g.fill();
      g.stroke();
    }
  }

  function ring(point: Point, radius: number, width: number) {
    const { x, y } = screen(point);
    g.strokeStyle = INK;
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, radius, 0, 7);
    g.stroke();
  }

  /** The place of the title beside its dot. Null: the dot is not in view. */
  function titleBox(dot: TrackDot, distance: number): Box | null {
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
    const taken = playing ? [...names, playing] : [...names];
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
    g.fillStyle = state === 'chosen' ? INK : GROUND;
    g.beginPath();
    g.roundRect(x, y, width, height, 4);
    g.fill();
    g.fillStyle = { plain: INK, quiet: DIM, chosen: GROUND }[state];
    g.fillText(text, x + 7, y + height / 2 + 1);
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

  return (newScene, newView) => {
    [scene, view] = [newScene, newView];
    ({ size, dotSize } = view);
    const ratio = devicePixelRatio || 1;
    if (paper.width !== Math.round(size.width * ratio) || paper.height !== Math.round(size.height * ratio)) prepare(paper);
    g.clearRect(0, 0, size.width, size.height);
    paintSet();
    if (scene.pointed) ring(scene.pointed, 9, 2);
    if (scene.loaded) ring(scene.loaded, 11 + (scene.beat && !stillness.matches ? 5 * (1 - scene.beat()) ** 3 : 0), 3);
    const playing = scene.loaded && scene.beat && titleBox(scene.loaded, RING_SPACE);
    const boxes = placeNames(
      scene.names.map((name) => ({ at: screen(name), width: widthOf(name.text, nameFont()) + 14 })),
      NAME_HEIGHT,
      { x: 0, y: TOOLS_HEIGHT, width: size.width, height: size.height - TOOLS_HEIGHT },
      [...(playing ? [playing] : []), ...(scene.loaded ? [around(scene.loaded, 12)] : [])],
    );
    const placed = scene.names.flatMap(({ id }, i) => (boxes[i] ? [{ id, box: boxes[i] }] : []));
    paintTitles(placed.map((n) => n.box), playing);
    scene.names.forEach((name, i) => boxes[i] && paintName(name, boxes[i]));
    paintLasso();
    return placed;
  };
}
