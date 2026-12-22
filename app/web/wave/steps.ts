import { barLength, barTime, SINGS } from '../../core/bars';
import type { Track } from '../../core/types';
import { DIM, GROUND, HEIGHT_POWER, mix, STEM, WARNING } from './look';
import type { Box } from './scale';

/** The levels of the bars are logarithmic. The numbers come from a fit on tracks that have a curve too. */
const HEIGHTS = Array.from({ length: 10 }, (_, digit) => (digit < 2 ? 0 : Math.min(1, 10 ** ((digit / 9 - 0.93) * 1.15)) ** HEIGHT_POWER));
const SHADOW = '#0e0d0b80';
const LIGHT_KICK = mix(STEM.kick, '#ffffff', 0.25);
const TONE = { kick: mix(GROUND, STEM.kick, 0.92), bass: mix(GROUND, STEM.bass, 0.9), melody: mix(GROUND, STEM.instruments, 0.7), voice: mix(GROUND, STEM.vocal, 0.87), warning: WARNING, loud: mix(GROUND, DIM, 0.55) };
/** From this width on, in CSS pixels, there is a gap between two bars. It says: there is one value for each bar. */
const GAPS = 24;

export interface StepsPlace {
  /** In pixels of the screen. */
  box: Box;
  /** The number of the first column, counted from second 0 of the track. */
  column: number;
  columnsPerSecond: number;
  /** The pixels of the screen in one CSS pixel. */
  ratio: number;
  /** The steps start at this second. */
  after?: number;
  turned?: boolean;
  warns?: boolean;
  /** For a small picture: only the stems, without the shadow of the other half and without the line of the kick. */
  small?: boolean;
}

/** The picture without a curve: one step for each bar, and one flat tone for each stem. It needs only the track. */
export function drawSteps(g: CanvasRenderingContext2D, track: Track, { box, column, columnsPerSecond, ratio, after = 0, turned = false, warns = false, small = false }: StepsPlace) {
  const { grid, bars } = track;
  const perBar = barLength(grid) * columnsPerSecond;
  const zero = barTime(grid, 0) * columnsPerSecond - column;
  const [left, width] = [Math.round(box.x), Math.round(box.width)];
  const first = Math.max(0, Math.round(Math.max(zero, after * columnsPerSecond - column)));
  const end = Math.min(width, Math.round(zero + bars * perBar));
  if (end <= first) return;
  const gap = perBar > GAPS * ratio ? Math.max(1, Math.round(ratio)) : 0;
  const half = Math.round(box.height / 2);
  const middle = Math.round(box.y) + (turned ? Math.round(box.height) - half : half);

  /** The height of each column: the loudest bar in it, or 0 in a gap. */
  const heights = (levels: string | undefined, room: number, least = 0): Uint16Array => {
    const out = new Uint16Array(end);
    if (levels) {
      for (let c = first; c < end; c++) {
        const bar = (c + 0.5 - zero) / perBar;
        if (gap && (bar % 1) * perBar < gap) continue;
        let digit = 0;
        const last = Math.max(Math.floor(bar), Math.ceil((c + 1 - zero) / perBar) - 1);
        for (let i = Math.max(0, Math.min(Math.floor(bar), Math.floor((c - zero) / perBar))); i <= last; i++) digit = Math.max(digit, levels.charCodeAt(i) - 48 || 0);
        out[c] = digit < least ? 0 : Math.round(HEIGHTS[digit] * room);
      }
    }
    return out;
  };
  /** One path of rectangles, with one for each run of columns with the same height. */
  const paint = (tall: Uint16Array, up: boolean, color: string, from?: Uint16Array) => {
    g.fillStyle = color;
    g.beginPath();
    for (let c = first; c < end; ) {
      const start = c;
      while (++c < end && tall[c] === tall[start] && (!from || from[c] === from[start]));
      const [low, high] = [from?.[start] ?? 0, tall[start]];
      if (high > low) g.rect(left + start, up ? middle - high : middle + low, c - start, high - low);
    }
    g.fill();
  };

  const [song, beat] = [!turned, turned];
  if (!track.vocal && !track.kick && !track.bass && !track.instruments) {
    const loud = heights(track.loud, half * 0.8);
    paint(loud, true, TONE.loud);
    paint(loud, false, TONE.loud);
    return;
  }
  const voice = heights(track.vocal, half * 0.94, SINGS);
  const melody = heights(track.instruments, half);
  const bass = heights(track.bass, half * 0.86);
  const kick = heights(track.kick, half);
  const larger = (a: Uint16Array, b: Uint16Array) => a.map((v, i) => Math.max(v, b[i]));
  if (!small) {
    paint(larger(kick, bass), song, SHADOW);
    paint(larger(voice, melody), beat, SHADOW);
  }
  paint(kick, beat, TONE.kick);
  paint(bass, beat, TONE.bass);
  // A loud bass does not hide the kick.
  const thin = Math.max(1, Math.round(ratio * 0.75));
  if (!small) paint(kick, beat, LIGHT_KICK, kick.map((v) => Math.max(0, v - thin)));
  paint(melody, song, TONE.melody);
  paint(voice, song, warns ? TONE.warning : TONE.voice);
}

