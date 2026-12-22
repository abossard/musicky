/** The place from `from` to `to` where the wave is most similar to `piece`. It compares each `step`th sample, at each `every`th place. */
function search(wave: Float32Array, piece: Float32Array, from: number, to: number, every: number, step: number): number {
  let best = from;
  let top = -Infinity;
  for (let place = from; place <= to; place += every) {
    let product = 0;
    let power = 1e-9;
    for (let i = 0; i < piece.length; i += step) {
      const value = wave[place + i] ?? 0;
      product += value * piece[i];
      power += value * value;
    }
    const score = product / Math.sqrt(power);
    if (score > top) [best, top] = [place, score];
  }
  return best;
}

/** A place in the wave that is similar to `piece`: at `last`, or less than `reach` before it. Fast, but it can miss the best place. */
export function similar(wave: Float32Array, piece: Float32Array, last: number, reach: number): number {
  const COARSE = 4;
  const near = search(wave, piece, Math.max(0, last - reach), last, COARSE, COARSE);
  return search(wave, piece, Math.max(0, near - COARSE), Math.min(last, near + COARSE), 1, 1);
}

/** The time in a file is not exact while the browser plays it: some files are one MP3 frame late. This is the largest error, in seconds. */
const LARGEST_ERROR = 0.06;

/** The exact second in an excerpt where `piece` ends. `about` is the same second with a small error. */
export function endIn(excerpt: Float32Array[], piece: Float32Array, about: number, sampleRate: number): number {
  const reach = Math.round(LARGEST_ERROR * sampleRate);
  const first = Math.max(0, Math.round(about * sampleRate) - piece.length - reach);
  const near = new Float32Array(2 * reach + piece.length);
  for (const channel of excerpt) channel.subarray(first, first + near.length).forEach((value, i) => (near[i] += value / excerpt.length));
  return (first + search(near, piece, 0, 2 * reach, 1, 4) + piece.length) / sampleRate;
}
