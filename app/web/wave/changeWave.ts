import { barAt, barLength, barTime } from '../../core/bars';
import { AROUND, voicesIn, type Change } from '../../core/change';
import type { Track } from '../../core/types';
import type { Span } from '../draw/span';
import type { Change as Gesture, Point } from '../gestures';
import { DIM, GROUND, INK, LINE, STRONG, WARNING } from './look';
import { drawBorders, drawGrid, drawGround, drawNames, drawNote, drawPhrases, drawPlayhead } from './marks';
import { moveSpan, scaleOf, secondsAt, xOf, type Box, type Scale } from './scale';
import { createStage } from './stage';
import { drawStems, prepare, type Picture, type Ready } from './wave';
import { m } from '../words';

type Song = Pick<Picture, 'track' | 'source' | 'curve'>;

/** How one song goes into the next one. Plain data. */
export interface ChangePicture {
  from: Song;
  to: Song;
  change: Change;
}

export interface ChangeView {
  /** The seconds in view, in the time of the first song. They go on after its end. */
  from: number;
  to: number;
  playhead?: number | null;
  /** What the pointer touches or holds: where both songs start or stop to play together, or one of the songs. */
  touch?: ChangePart | null;
}

export type ChangePart = 'start' | 'end' | 'from' | 'to';

/** What is under a point of the picture. */
export interface ChangeSpot {
  /** The start or the end of the change near the point, or the song. */
  part: ChangePart;
  /** In the time of the first song. */
  seconds: number;
  /** The bar at this place, in the first song and in the second one. */
  bar: { from: number; to: number };
}

export interface ChangeWave {
  show(picture: ChangePicture): void;
  look(view: ChangeView): void;
  at(point: Point, reach?: number): ChangeSpot;
  move(view: Span, gesture: Gesture): Span;
  dispose(): void;
}

const NAMES = 22;
const MIDDLE = 18;
/** A picture that is lower has no names and no numbers. */
const SMALL = 130;
/** Over a song where it does not play. */
const SHADE = `${GROUND}b8`;

/** The seconds of the first song that show a change with both songs alone around it. */
export const aroundChange = ({ grid }: Track, { out, bars }: Change): Span => [barTime(grid, out - AROUND), barTime(grid, out + bars + AROUND)];

/** The first song is above the middle, the second one below it, on the same bars. The voices are at the middle, so two voices at the same time stand face to face. */
export function createChangeWave(canvas: HTMLCanvasElement): ChangeWave {
  let picture: ChangePicture | null = null;
  let songs: { from: Ready; to: Ready } | null = null;
  let view: ChangeView | null = null;
  const stage = createStage(canvas, paint);

  function boxes(): Record<'from' | 'middle' | 'to', Box> {
    const { width, height } = stage;
    const small = height < SMALL;
    const [names, middle] = small ? [0, 4] : [NAMES, MIDDLE];
    const tall = Math.floor((height - middle) / 2 - names);
    return {
      from: { x: 0, y: names, width, height: tall },
      middle: { x: 0, y: names + tall, width, height: middle },
      to: { x: 0, y: names + tall + middle, width, height: tall },
    };
  }

  /** The times of both songs on the same bars. */
  function scales() {
    const { from: { track: a }, to: { track: b }, change } = picture!;
    const place = boxes();
    const now = view ?? (([from, to]) => ({ from, to }))(aroundChange(a, change));
    const first = scaleOf(place.from, [now.from, now.to], stage.ratio);
    /** Seconds of the first song that pass in one second of the second one. */
    const slower = barLength(a.grid) / (barLength(b.grid) * change.fold);
    const start = barTime(b.grid, change.in) + (first.from - barTime(a.grid, change.out)) / slower;
    const second = scaleOf(place.to, [start, start + place.to.width / (first.pps * slower)], stage.ratio);
    const [out, end] = [change.out, change.out + change.bars].map((bar) => xOf(first, barTime(a.grid, bar)));
    return { first, second, middle: place.middle, out, end };
  }

  function paint(g: CanvasRenderingContext2D) {
    if (!songs || !picture) return;
    const { change, from, to } = picture;
    const { first, second, middle, out, end } = scales();
    const perBar = barLength(from.track.grid) * first.pps;
    const clashes = voicesIn(from.track, to.track, change)?.map((bar): Span => [out + bar * perBar, out + (bar + 1) * perBar]) ?? [];
    paintSong(g, songs.from, first, true, [end, stage.width], clashes);
    paintSong(g, songs.to, second, false, [0, out], clashes);
    paintMiddle(g, first, middle, out, end, clashes);
    const bottom = second.box.y + second.box.height;
    if (view?.playhead != null) drawPlayhead(g, xOf(first, view.playhead), first.box.y, bottom, stage.height < SMALL ? 4 : 6);
    paintEdges(g, first.box, middle, bottom, out, end);
  }

  /** `silent` is the part of the picture where this song does not play. */
  function paintSong(g: CanvasRenderingContext2D, song: Ready, scale: Scale, turned: boolean, silent: Span, clashes: Span[]) {
    const { track, difference, phrases } = song;
    const { box } = scale;
    const small = stage.height < SMALL;
    const stems = (warns: boolean) => {
      drawGround(g, scale, track, 0.26);
      drawStems(g, song, scale, stage.ratio, { turned, warns, small });
    };
    stems(false);
    if (clashes.length) {
      g.save();
      g.beginPath();
      for (const [a, b] of clashes) g.rect(a, box.y, b - a, box.height);
      g.clip();
      stems(true);
      g.restore();
    }
    // The names stay in view on both sides of the place where the song starts or stops.
    for (const [a, b] of [silent, turned ? ([0, silent[0]] as const) : ([silent[1], stage.width] as const)]) {
      const [left, right] = [Math.max(0, a), Math.min(stage.width, b)];
      if (right - left < 1) continue;
      const part = { ...scale, box: { ...box, x: left, width: right - left }, from: secondsAt(scale, left) };
      if (!small) {
        drawGrid(g, part, track.grid, false, false);
        drawPhrases(g, part, phrases, track.grid, turned);
        drawNames(g, part, track, difference, { height: NAMES, strong: false, chosen: null, below: !turned });
        drawBorders(g, part, track, difference, null, box.y);
      }
      if (a !== silent[0]) continue;
      g.fillStyle = SHADE;
      g.fillRect(left, turned ? 0 : box.y, right - left, box.height + (small ? 0 : NAMES));
    }
  }

  function paintMiddle(g: CanvasRenderingContext2D, scale: Scale, { y, height }: Box, out: number, end: number, clashes: Span[]) {
    const { from, change } = picture!;
    const small = stage.height < SMALL;
    g.fillStyle = GROUND;
    g.fillRect(0, y, stage.width, height);
    g.fillStyle = LINE;
    g.fillRect(out, y + height / 2 - 1, end - out, 2);
    const bar = barLength(from.track.grid) * scale.pps;
    const step = [1, 2, 4, 8].find((n) => n * bar > 5) ?? 16;
    if (!small) {
      g.fillStyle = DIM;
      for (let i = 0; i <= change.bars; i += step) g.fillRect(Math.round(out + i * bar) - 0.5, y + (i % 4 ? height / 2 - 3 : height / 2 - 6), 1, i % 4 ? 6 : 12);
    }
    g.fillStyle = WARNING;
    for (const [a, b] of clashes) g.fillRect(a, y, b - a + 0.5, height);
    if (clashes.length && !small) {
      g.font = STRONG;
      g.textBaseline = 'middle';
      g.fillStyle = GROUND;
      const gap = clashes.findIndex(([a], i) => i > 0 && a - clashes[i - 1][1] > 1);
      const [left, right] = [Math.max(0, clashes[0][0]), clashes[gap < 0 ? clashes.length - 1 : gap - 1][1]];
      const text = [m.core_vocal_clash({ count: clashes.length }), m.deck_vocal_clash()].find((t) => right - left > g.measureText(t).width + 24);
      if (text) g.fillText(text, left + 12, y + height / 2 + 1);
    }
  }

  /** Where the second song starts, and where the first one stops. */
  function paintEdges(g: CanvasRenderingContext2D, { y: top }: Box, { y, height }: Box, bottom: number, out: number, end: number) {
    const { change } = picture!;
    const small = stage.height < SMALL;
    const touch = view?.touch;
    for (const [at, part] of [[out, 'start'], [end, 'end']] as const) {
      const wide = touch === part ? 3 : 2;
      g.fillStyle = GROUND;
      g.fillRect(at - wide / 2 - 1, top, wide + 2, bottom - top);
      g.fillStyle = INK;
      g.fillRect(at - wide / 2, top, wide, bottom - top);
      if (small) continue;
      const grip = touch === part ? 7 : 5;
      g.beginPath();
      g.roundRect(at - grip, y - 7, grip * 2, height + 14, grip);
      g.fill();
    }
    if (small) return;
    const before = { x: 0, y: top, width: Math.max(0, out - 6), height: bottom - top };
    drawNote(g, out, top + 4, m.deck_bar_number({ bar: change.out + 1 }), before, true);
    drawNote(g, out, bottom - 26, m.deck_bar_number({ bar: change.in + 1 }), before, true);
  }

  return {
    show(next) {
      songs = { from: prepare(next.from, songs?.from ?? null), to: prepare(next.to, songs?.to ?? null) };
      picture = next;
      stage.soon();
    },
    look(next) {
      view = next;
      stage.now();
    },
    at({ x, y }, reach = 10) {
      const { from, change, to } = picture!;
      const { first, middle, out, end } = scales();
      const seconds = secondsAt(first, x);
      const bar = barAt(from.track.grid, seconds);
      const [toStart, toEnd] = [Math.abs(x - out), Math.abs(x - end)];
      const near = Math.min(toStart, toEnd) <= reach;
      return {
        part: near ? (toStart <= toEnd ? 'start' : 'end') : y < middle.y + middle.height / 2 ? 'from' : 'to',
        seconds,
        bar: { from: Math.max(0, Math.min(from.track.bars - 1, Math.floor(bar))), to: Math.max(0, Math.min(to.track.bars - 1, Math.floor(change.in + (bar - change.out) * change.fold))) },
      };
    },
    move(span, gesture) {
      const { from, to, change } = picture!;
      const slower = barLength(from.track.grid) / (barLength(to.track.grid) * change.fold);
      const end = barTime(from.track.grid, change.out) + (to.track.duration - barTime(to.track.grid, change.in)) * slower;
      return moveSpan(span, boxes().from, gesture, Math.max(end, from.track.duration));
    },
    dispose: stage.dispose,
  };
}
