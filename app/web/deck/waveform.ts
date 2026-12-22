import { barLength, barTime } from '../../core/bars';
import type { Section, Track, TrackDetail } from '../../core/types';
import { peaksOf } from '../draw/peaks';
import { centred, changeSpan, type Span } from '../draw/span';
import { COLOR, DIM, GROUND, INK, prepare } from '../draw/strip';
import type { Change, Point } from '../gestures';

/** The large waveform. It follows the playhead until the person moves it. Then it stays, until the playhead jumps or leaves it. */
export interface Waveform {
  show(track: Track, detail: TrackDetail | null): void;
  /** The playhead is at this second now. */
  goTo(seconds: number, plays: boolean): void;
  change(change: Change): void;
  /** The second under a place of the canvas, or the start of the cue whose name is there. The picture then goes softly to the playhead, because the sound starts there. */
  tap(at: Point): number;
  paint(): void;
}

/** The number of bars in view. It stays the same for the next track. */
let barsInView: number | null = null;
const BARS = 16;
/** Pixels for each bar on a small screen. */
const SMALL_BAR = 72;
/** There are only 20 peaks for each second. So a nearer view shows nothing new. */
const LEAST_BARS = 3;
/** Share of the way to the playhead that is left after one second. */
const SLIDE_LEFT = 0.0005;
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

export function createWaveform(canvas: HTMLCanvasElement): Waveform {
  let track: Track;
  let detail: TrackDetail | null = null;
  let playhead = 0;
  let playing = false;
  /** Where the person moved the middle of the picture. Null: it follows the playhead. */
  let looked: number | null = null;
  /** From the playhead to the middle, while the picture goes back to the playhead. */
  let slide = 0;
  let tapped = false;
  let before = 0;
  let names: CueName[] = [];

  const bars = () => (barsInView ??= Math.min(BARS, canvas.clientWidth / SMALL_BAR));
  const middle = () => looked ?? playhead + slide;
  const view = () => centred([0, bars() * barLength(track.grid)], middle());

  function follow() {
    const way = middle() - playhead;
    slide = playing && !stillness.matches && Math.abs(way) < bars() * barLength(track.grid) ? way : 0;
    looked = null;
    tapped = false;
  }

  return {
    show(newTrack, newDetail) {
      if (newTrack.id !== track?.id) [looked, slide] = [null, 0];
      [track, detail] = [newTrack, newDetail];
    },
    goTo(seconds, plays) {
      const now = performance.now();
      const [, end] = view();
      const jumps = seconds < playhead || seconds > playhead + 1;
      const leaves = playhead <= end && seconds > end;
      const starts = plays && !playing;
      [playhead, playing] = [seconds, plays];
      if (looked != null && (tapped || jumps || leaves || starts)) follow();
      else slide *= playing ? SLIDE_LEFT ** (Math.min(50, now - before) / 1000) : 0;
      before = now;
      this.paint();
    },
    change({ dx, zoom, at }) {
      const width = canvas.clientWidth;
      const bar = barLength(track.grid);
      // While the picture follows the sound, a zoom keeps the playhead in its place.
      const follows = looked == null && playing && zoom !== 1;
      const change = follows ? { dx: 0, zoom, at: { x: width / 2, y: 0 } } : { dx, zoom, at };
      const [from, to] = changeSpan(view(), width, change, { least: LEAST_BARS * bar, most: track.duration });
      barsInView = (to - from) / bar;
      if (!follows) looked = Math.max(0, Math.min(track.duration, (from + to) / 2));
      if (!playing) this.paint();
    },
    tap({ x, y }) {
      const [from, to] = view();
      looked = middle();
      tapped = true;
      const cue = names.findLast((name) => x >= name.from && x <= name.to && y > canvas.clientHeight - CUE_NAME);
      if (cue) return cue.time;
      return Math.max(0, Math.min(track.duration, from + (x / canvas.clientWidth) * (to - from)));
    },
    paint() {
      if (canvas.clientWidth) names = draw(canvas, track, detail, view(), playhead);
    },
  };
}

/** Where the name of a cue is, in pixels. */
interface CueName {
  from: number;
  to: number;
  time: number;
}

/** Space for the bar numbers. */
const TOP = 20;
const CUE_NAME = 22;
const LABEL_SPACE = 34;

function draw(canvas: HTMLCanvasElement, { grid, sections, bars }: Track, detail: TrackDetail | null, [first, last]: Span, playhead: number): CueName[] {
  const { g, width, height } = prepare(canvas);
  const scale = width / (last - first);
  const x = (time: number) => (time - first) * scale;
  g.font = '600 14px "Sofia Sans Variable", sans-serif';
  g.textBaseline = 'middle';

  const middle = TOP + (height - TOP) / 2;
  if (detail) {
    const wave = wavePath(peaksOf(detail), detail.peakRate, [first, last], scale, middle);
    for (const s of withEdges(sections, bars)) {
      const from = Math.max(0, x(s.start === 0 ? 0 : barTime(grid, s.start)));
      const to = Math.min(width, s.end === bars ? width : x(barTime(grid, s.end)));
      if (to <= from) continue;
      g.save();
      g.beginPath();
      g.rect(from, TOP, to - from, height - TOP);
      g.clip();
      g.fillStyle = COLOR[s.label];
      g.fill(wave);
      g.restore();
    }
  }

  const barWidth = barLength(grid) * scale;
  const numbered = [1, 2, 4, 8, 16, 32].find((n) => n * barWidth >= LABEL_SPACE) ?? 64;
  /** Lines for the beats, or only for the bars when there is no space for more. */
  const step = barWidth > 40 ? 0.25 : numbered;
  for (let bar = Math.max(0, Math.ceil((first - grid.firstDownbeat) / barLength(grid) / step) * step); bar <= bars; bar += step) {
    const at = Math.round(x(barTime(grid, bar)));
    if (at > width) break;
    const isBar = Number.isInteger(bar);
    g.fillStyle = INK;
    g.globalAlpha = isBar ? 0.55 : 0.16;
    g.fillRect(at, isBar ? TOP - 6 : TOP + 6, 1, height);
    g.globalAlpha = 1;
    if (!isBar || bar % numbered) continue;
    g.fillStyle = DIM;
    g.fillText(String(bar), at + 5, TOP / 2);
  }

  const names = (detail?.virtualDjCues ?? []).map(({ time, name, number }) => {
    const text = name || `Cue ${number ?? ''}`;
    const from = Math.round(x(time));
    const to = from + g.measureText(text).width + 12;
    g.fillStyle = INK;
    g.fillRect(from, TOP, 2, height - TOP);
    g.fillRect(from, height - CUE_NAME, to - from, CUE_NAME);
    g.fillStyle = GROUND;
    g.fillText(text, from + 6, height - CUE_NAME / 2 + 1);
    return { from, to, time };
  });

  g.fillStyle = GROUND;
  g.fillRect(x(playhead) - 2, 0, 4, height);
  g.fillStyle = INK;
  g.fillRect(x(playhead) - 1, 0, 2, height);
  return names;
}

/** The first section also covers the sound before bar 0. */
const withEdges = (sections: Section[], bars: number) => sections.map((s, i) => ({ ...s, start: i ? s.start : 0, end: i === sections.length - 1 ? bars : s.end }));

/** The outline of the sound. When there is less than one pixel for each peak, a point shows the highest of some peaks. */
function wavePath(peaks: Uint8Array, rate: number, [first, last]: Span, scale: number, middle: number): Path2D {
  const half = middle - TOP;
  const some = Math.max(1, Math.floor(rate / scale));
  const from = Math.max(0, Math.floor((first * rate) / some) - 1);
  const to = Math.min(Math.ceil(peaks.length / some) - 1, Math.ceil((last * rate) / some) + 1);
  const x = (i: number) => ((i * some) / rate - first) * scale;
  const size = (i: number) => {
    let most = 0;
    for (let n = i * some; n < (i + 1) * some; n++) most = Math.max(most, peaks[n] ?? 0);
    return Math.max(1, (most / 255) * half);
  };
  const path = new Path2D();
  path.moveTo(x(from), middle);
  for (let i = from; i <= to; i++) path.lineTo(x(i), middle - size(i));
  for (let i = to; i >= from; i--) path.lineTo(x(i), middle + size(i));
  path.closePath();
  return path;
}
