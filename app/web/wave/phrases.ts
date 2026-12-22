import { barTime, SINGS } from '../../core/bars';
import type { Grid, Track } from '../../core/types';
import type { Curve } from './curve';

/** Where a voice sings, in seconds. */
export interface Phrase {
  start: number;
  end: number;
}

/** Shares of the loud parts of the voice. A phrase starts over the first one and goes on until the voice is under the second one. */
const STARTS = 0.3;
const GOES_ON = 0.12;
/** A stem that never comes over this level holds only rests of the other sounds. */
const NOTHING = 0.05;
const SMOOTH = 0.06;

/** The mean of the values around each value. */
function smooth(values: Uint8Array, half: number): Float32Array {
  const out = new Float32Array(values.length);
  let sum = 0;
  for (let i = -half; i < values.length; i++) {
    sum += (values[i + half] ?? 0) - (values[i - half - 1] ?? 0);
    if (i >= 0) out[i] = sum / (2 * half + 1) / 255;
  }
  return out;
}

/**
 * The split into stems leaves quiet rests of other sounds in the voice. They are not singing.
 * So a phrase must be loud against the rest of this voice. A pause of less than two beats is a breath.
 */
export function phrasesOfCurve({ rate, body }: Curve, { period }: Pick<Grid, 'period'>): Phrase[] {
  const voice = smooth(body.vocal, Math.round(SMOOTH * rate));
  const loud = Float32Array.from(voice).sort()[Math.floor(voice.length * 0.95)] ?? 0;
  if (loud < NOTHING) return [];
  const [starts, goesOn] = [loud * STARTS, loud * GOES_ON];
  const found: Phrase[] = [];
  let begin = -1;
  let last = -1;
  let sings = false;
  const close = () => {
    if (sings && (last - begin) / rate > period) found.push({ start: begin / rate, end: (last + 1) / rate });
    [begin, sings] = [-1, false];
  };
  for (let i = 0; i < voice.length; i++) {
    if (voice[i] < goesOn) {
      if (begin >= 0 && (i - last) / rate > period * 2) close();
      continue;
    }
    if (begin < 0) begin = i;
    // The quiet start of a phrase belongs to it, but not more than one beat.
    if (!sings) begin = Math.max(begin, i - Math.round(period * rate));
    sings ||= voice[i] >= starts;
    last = i;
  }
  close();
  return found;
}

/** The same from the levels of the bars, when there is no curve after `from`. */
export function phrasesOfBars({ vocal = '', grid }: Pick<Track, 'vocal' | 'grid'>, from = 0): Phrase[] {
  const found: Phrase[] = [];
  for (let bar = 0; bar < vocal.length; bar++) {
    const [start, end] = [Math.max(from, barTime(grid, bar)), barTime(grid, bar + 1)];
    if (Number(vocal[bar]) < SINGS || end <= from) continue;
    const last = found.at(-1);
    if (last && start - last.end < 0.01) last.end = end;
    else found.push({ start, end });
  }
  return found;
}
