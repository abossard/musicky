import type { Stem } from './look';

/** How loud each stem is, many times in each second. */
export interface Curve {
  /** Values for each second. */
  rate: number;
  frames: number;
  /** The loudest moment and the mean of each step, 0 to 255. */
  peak: Record<Stem, Uint8Array>;
  body: Record<Stem, Uint8Array>;
}

/** The curve from far and near: each level has half as many values as the level before. Ready for a texture with three layers of four values. */
export interface Pyramid {
  width: number;
  rows: number;
  /** The place of the first value of each level, and the number of its values. */
  offsets: number[];
  counts: number[];
  data: Uint8Array;
}

export const WIDTH = 4096;
export const LEVELS = 17;

const most = (a: number, b: number) => Math.max(a, b);
const mean = (a: number, b: number) => Math.sqrt((a * a + b * b) / 2);

/** `sings` has 255 where a voice sings. Layers: peaks of voice, melody, bass, kick. The same as means. Hats: peak and mean, then `sings`. */
export function pyramidOf({ frames, peak, body }: Curve, sings: Uint8Array): Pyramid {
  const counts = Array.from({ length: LEVELS }, (_, level) => Math.ceil(frames / 2 ** level));
  const offsets = counts.map((_, level) => counts.slice(0, level).reduce((a, b) => a + b, 0));
  const rows = Math.max(1, Math.ceil((offsets[LEVELS - 1] + counts[LEVELS - 1]) / WIDTH));
  const layer = WIDTH * rows * 4;
  const data = new Uint8Array(layer * 3);
  const put = (first: number, values: Uint8Array, join: (a: number, b: number) => number) => {
    for (let i = 0; i < frames; i++) data[first + i * 4] = values[i];
    for (let level = 1; level < LEVELS; level++) {
      for (let i = 0; i < counts[level]; i++) {
        const from = first + (offsets[level - 1] + i * 2) * 4;
        data[first + (offsets[level] + i) * 4] = i * 2 + 1 < counts[level - 1] ? join(data[from], data[from + 4]) : data[from];
      }
    }
  };
  (['vocal', 'instruments', 'bass', 'kick'] as const).forEach((stem, i) => {
    put(i, peak[stem], most);
    put(layer + i, body[stem], mean);
  });
  put(layer * 2, peak.hihat, most);
  put(layer * 2 + 1, body.hihat, mean);
  put(layer * 2 + 2, sings, most);
  return { width: WIDTH, rows, offsets, counts, data };
}

const ORDER: Stem[] = ['vocal', 'instruments', 'bass', 'kick', 'hihat'];
/** "MWV" and version 1, as one number. */
const KIND = 0x0156574d;
const HEAD = 16;

/** Reads the file that `analysis/src/edm_analysis/waves.py` writes. Null when it is a file of a different version, or damaged: then the picture shows the bars. */
export function readCurve(bytes: ArrayBuffer): Curve | null {
  if (bytes.byteLength < HEAD) return null;
  const head = new DataView(bytes);
  const [rate, frames] = [head.getFloat32(4, true), head.getUint32(8, true)];
  if (head.getUint32(0, true) !== KIND || !(rate > 0) || bytes.byteLength < HEAD + frames * ORDER.length * 2) return null;
  const part = (i: number) => new Uint8Array(bytes, HEAD + i * frames, frames);
  const curves = (first: number) => Object.fromEntries(ORDER.map((stem, i) => [stem, part(first + i * 2)])) as Curve['peak'];
  return { rate, frames, peak: curves(0), body: curves(1) };
}
