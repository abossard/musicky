import { barTime } from '../../core/bars';
import type { Grid, Track } from '../../core/types';
import type { Span } from '../draw/span';
import type { Change, Point } from '../gestures';
import { differenceOf, type Difference } from './compare';
import { readCurve, type Curve } from './curve';
import { drawCurve, type CurvePicture } from './gpu';
import { DIM, FONT, GROUND, INK, STEM } from './look';
import { blocksOf, borderNote, drawBar, drawBorders, drawCues, drawGrid, drawGround, drawHeard, drawNames, drawNote, drawOtherGrid, drawPhrases, drawPlayhead, drawQuestion, placeNote, RULER, type Cue } from './marks';
import { phrasesOfBars, phrasesOfCurve, type Phrase } from './phrases';
import { moveSpan, scaleOf, secondsAt, xOf, type Box, type Scale } from './scale';
import { createStage } from './stage';
import { drawSteps } from './steps';
import { m } from '../words';

/** What the picture shows. Plain data. */
export interface Picture {
  /** The track as the person sees it. */
  track: Track;
  /** The track without the edits of the person. The picture shows what is different. */
  source?: Track;
  /** The answer of `GET /api/tracks/:id/wave`. Null while it loads, or when the track has none: then the picture has one step for each bar. */
  curve?: ArrayBuffer | null;
  /** Another beat grid, to compare it with the one of the track. */
  otherGrid?: Pick<Grid, 'firstDownbeat' | 'period'> | null;
  /** The cues of the person in VirtualDJ. */
  cues?: Cue[];
  /** What a question of Check is about. */
  question?: Question;
}

export interface Question {
  /** The places with a strong line, in seconds. The name is one letter, or empty when there is only one place. */
  places: { seconds: number; name: string }[];
  /** The parts that the person hears, in seconds. The rest is darker. */
  heard: Span[];
  /** The bar that the person named, or null. */
  answer: number | null;
}

/** What the person looks at now. It can change with each frame. */
export interface View {
  /** The seconds in the detail. */
  from: number;
  to: number;
  playhead?: number | null;
  touch?: Touch | null;
}

/** What the pointer touches, or what the person holds or works on. */
export type Touch =
  /** The start of this section. With `held`, a label says where it goes. */
  | { on: 'border'; section: number; held?: boolean }
  | { on: 'section'; section: number }
  /** The beat grid is open for a change, so its lines are strong. */
  | { on: 'grid' }
  /** A place under the pointer. */
  | { on: 'place'; seconds: number }
  /** One full bar under the pointer. */
  | { on: 'bar'; bar: number };

/** What is under a point of the picture. */
export interface Spot {
  part: 'detail' | 'overview';
  /** The point is on the row with the names of the sections. */
  name: boolean;
  seconds: number;
  /** The section at this place, or null. The number counts from 0. */
  section: number | null;
  /** The section with its start near the point. Only in the detail. */
  border: number | null;
  /** The second of the cue whose name is under the point, or null. */
  cue: number | null;
}

export interface Wave {
  /** Show other data. Call it as often as you want: the same curve costs nothing. */
  show(picture: Picture): void;
  /** Paint this view at once. */
  look(view: View): void;
  /** What is under this point. `reach` is the distance to a start that still counts, in pixels: a finger needs more than a mouse. */
  at(point: Point, reach?: number): Spot;
  /** The seconds in view after a gesture. */
  move(view: Span, change: Change): Span;
  dispose(): void;
}

const NAMES = 22;
const FINGER_NAMES = 36;
const GAP = 8;
const RIBBON = 18;
/** The names of the stems are at the left side of a wide picture. */
const GUTTER = { from: 700, width: 58 };
const STEM_NAMES = [[m.deck_stem_vocals, STEM.vocal], [m.deck_stem_melody, STEM.instruments], [m.deck_stem_hats, STEM.hihat], [m.deck_stem_bass, STEM.bass], [m.deck_stem_kick, STEM.kick]] as const;

/** The curves that were read, so a picture that comes again costs nothing. */
const read = new WeakMap<ArrayBuffer, Curve | null>();
function curveOf(bytes: ArrayBuffer): Curve | null {
  if (!read.has(bytes)) read.set(bytes, readCurve(bytes));
  return read.get(bytes)!;
}

/** What follows from the data of a picture. It stays the same while only the view changes. */
export interface Ready {
  track: Track;
  curve: CurvePicture | null;
  phrases: Phrase[];
  difference: Difference | null;
}

export function prepare({ track, source, curve: bytes }: Pick<Picture, 'track' | 'source' | 'curve'>, last: Ready | null): Ready {
  const curve = bytes ? curveOf(bytes) : null;
  const known = last?.curve && last.curve.curve === curve ? last.curve : null;
  // The phrases depend on the length of a beat only a little, so an edit of the beat grid does not change them.
  const drawn = curve && (known ?? { curve, phrases: phrasesOfCurve(curve, track.grid) });
  const end = curve ? curve.frames / curve.rate : 0;
  const rest = end < track.duration - 1 ? phrasesOfBars(track, end) : [];
  return { track, curve: drawn, phrases: [...(drawn?.phrases ?? []), ...rest], difference: source && source !== track ? differenceOf(track, source) : null };
}

/** The stems of one track: the curve, and steps where there is no curve. */
export function drawStems(g: CanvasRenderingContext2D, { track, curve }: Ready, { box, from, pps }: Scale, ratio: number, look: { turned?: boolean; warns?: boolean; small?: boolean } = {}) {
  const place = {
    box: { x: Math.round(box.x * ratio), y: Math.round(box.y * ratio), width: Math.round(box.width * ratio), height: Math.round(box.height * ratio) },
    column: Math.round(from * pps * ratio),
    columnsPerSecond: pps * ratio,
    ...look,
  };
  const end = curve ? curve.curve.frames / curve.curve.rate : 0;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const drawn = curve && drawCurve(g, curve, { ...place, line: 0.75 * ratio });
  if (!drawn || end < track.duration - 1) drawSteps(g, track, { ...place, ratio, after: drawn ? end : 0 });
  g.restore();
}

/**
 * The large picture of a track in one canvas. The upper half shows the song: the voice in front of the melody.
 * The lower half shows the beat: hats and bass in front of the kick. Below them, an overview always shows the full track.
 */
export function createWave(canvas: HTMLCanvasElement, parts: 'both' | 'detail' | 'overview' = 'both'): Wave {
  let picture: Picture | null = null;
  let ready: Ready | null = null;
  let view: View | null = null;
  /** Where the names of the cues are now. */
  let cues: ReturnType<typeof drawCues> = [];
  const names = matchMedia('(pointer: coarse)').matches ? FINGER_NAMES : NAMES;
  const stage = createStage(canvas, paint);

  function boxes(): { detail: Box; overview: Box } {
    const { width: w, height: h } = stage;
    const x = parts !== 'overview' && w > GUTTER.from ? GUTTER.width : 0;
    const overview = parts === 'detail' ? 0 : parts === 'overview' ? h - RIBBON : Math.round(Math.max(24, Math.min(64, h * 0.19)));
    const below = parts === 'both' ? GAP + RIBBON + overview : 0;
    return {
      detail: { x, y: names, width: w - x, height: h - names - RULER - below },
      overview: { x, y: h - overview, width: w - x, height: overview },
    };
  }
  const full = (track: Track, box: Box) => scaleOf(box, [0, track.duration], stage.ratio);

  function paint(g: CanvasRenderingContext2D) {
    if (!ready) return;
    const { track, difference } = ready;
    const now = view ?? { from: 0, to: track.duration };
    const { detail, overview } = boxes();
    const near = scaleOf(detail, [now.from, now.to], stage.ratio);
    if (parts !== 'overview' && detail.height > 0) {
      paintDetail(g, near, now);
      if (detail.x) drawStemNames(g, detail);
    }
    if (parts === 'detail') return;
    const far = full(track, overview);
    drawGround(g, far, track, 0.3);
    drawStems(g, ready, far, stage.ratio);
    drawNames(g, far, track, difference, { height: RIBBON, strong: true, chosen: null });
    if (parts === 'both') drawWindow(g, far, now);
    if (now.playhead != null) drawPlayhead(g, xOf(far, Math.max(0, Math.min(track.duration, now.playhead))), overview.y - 2, overview.y + overview.height, 5);
  }

  function paintDetail(g: CanvasRenderingContext2D, scale: Scale, { touch, playhead }: View) {
    const { track, difference, phrases } = ready!;
    const { box } = scale;
    const held = touch?.on === 'border' ? touch.section : null;
    const gridIsOpen = touch?.on === 'grid';
    drawGround(g, scale, track, 0.26);
    drawStems(g, ready!, scale, stage.ratio);
    const question = picture!.question;
    if (question) drawHeard(g, scale, question.heard);
    drawGrid(g, scale, track.grid, gridIsOpen);
    if (picture!.otherGrid) drawOtherGrid(g, scale, picture!.otherGrid);
    else if (gridIsOpen && picture!.source && picture!.source.grid !== track.grid) drawOtherGrid(g, scale, picture!.source.grid, DIM);
    drawPhrases(g, scale, phrases, track.grid);
    drawNames(g, scale, track, difference, { height: names, strong: false, chosen: touch?.on === 'section' ? touch.section : null, markers: question?.places.map(({ seconds }) => xOf(scale, seconds)) });
    drawBorders(g, scale, track, difference, held, box.y - names);
    cues = drawCues(g, scale, gridIsOpen ? [] : (picture!.cues ?? []));
    g.save();
    g.beginPath();
    g.rect(box.x, 0, box.width, stage.height);
    g.clip();
    for (const { seconds, name } of question?.places ?? []) drawQuestion(g, xOf(scale, seconds), 0, box.y + box.height, name);
    if (question?.answer != null) drawBar(g, scale, track.grid, question.answer, m.deck_your_bar(), false);
    if (touch?.on === 'bar') drawBar(g, scale, track.grid, touch.bar, m.deck_bar_number({ bar: touch.bar + 1 }), true);
    if (playhead != null) drawPlayhead(g, xOf(scale, playhead), box.y, box.y + box.height + 4);
    if (touch?.on === 'place') {
      g.fillStyle = INK;
      g.globalAlpha = 0.7;
      g.fillRect(Math.round(xOf(scale, touch.seconds)) - 0.5, box.y, 1, box.height);
      g.globalAlpha = 1;
      drawNote(g, xOf(scale, touch.seconds), box.y + 2, placeNote(track, touch.seconds), box);
    }
    if (touch?.on === 'border' && touch.held && track.sections[touch.section]) {
      drawNote(g, xOf(scale, barTime(track.grid, track.sections[touch.section].start)), box.y + 14, borderNote(track, touch.section, difference), box);
    }
    g.restore();
  }

  function drawStemNames(g: CanvasRenderingContext2D, { y, height }: Box) {
    const { track, curve } = ready!;
    if (!curve && !track.vocal && !track.kick) return;
    const row = Math.min(18, height / STEM_NAMES.length);
    g.font = FONT;
    g.textBaseline = 'middle';
    STEM_NAMES.forEach(([name, color], i) => {
      g.fillStyle = color;
      g.fillText(name(), 0, y + height / 2 + (i - (STEM_NAMES.length - 1) / 2) * row + 1);
    });
  }

  /** The part of the track that the detail shows. */
  function drawWindow(g: CanvasRenderingContext2D, far: Scale, { from, to }: View) {
    const { x, y, width, height } = far.box;
    const [left, right] = [Math.max(x, xOf(far, from)), Math.min(x + width, xOf(far, to))];
    if (right - left < 1) return;
    g.strokeStyle = GROUND;
    g.lineWidth = 3.5;
    g.beginPath();
    g.roundRect(left + 0.75, y - 0.25, Math.max(3, right - left - 1.5), height - 0.5, 3);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke();
  }

  return {
    show(next) {
      const same = ready && picture && next.track === picture.track && next.source === picture.source && next.curve === picture.curve;
      picture = next;
      if (!same) ready = prepare(next, ready);
      stage.soon();
    },
    look(next) {
      view = next;
      stage.now();
    },
    at({ x, y }, reach = 8) {
      const { track } = ready!;
      const { detail, overview } = boxes();
      const now = view ?? { from: 0, to: track.duration };
      const onOverview = parts === 'overview' || (parts === 'both' && y > overview.y - RIBBON - GAP / 2);
      const scale = onOverview ? full(track, overview) : scaleOf(detail, [now.from, now.to], stage.ratio);
      const seconds = Math.max(0, Math.min(track.duration, secondsAt(scale, x)));
      const section = blocksOf(track).findIndex(({ from, to }) => seconds >= from && seconds < to);
      const starts = track.sections.map((s, i) => ({ i, far: s.start ? Math.abs(xOf(scale, barTime(track.grid, s.start)) - x) : Infinity }));
      const nearest = starts.reduce((a, b) => (b.far < a.far ? b : a), { i: -1, far: Infinity });
      return {
        part: onOverview ? 'overview' : 'detail',
        name: onOverview ? y < overview.y : y < detail.y,
        seconds,
        section: section < 0 ? null : section,
        border: !onOverview && nearest.far <= reach ? nearest.i : null,
        cue: cues.findLast((cue) => x >= cue.x && x <= cue.x + cue.width && y >= cue.y && y <= cue.y + cue.height)?.seconds ?? null,
      };
    },
    move(span, change) {
      const { track } = ready!;
      return moveSpan(span, boxes().detail, change, track.duration);
    },
    dispose: stage.dispose,
  };
}
