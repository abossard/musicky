import { similar } from './similar';

/**
 * Change the speed of music and keep its pitch.
 * The sound is copied in pieces. Where the copy gets too early or too late, a short crossfade jumps to a similar wave nearby.
 * Each beat starts at its exact place, so two tracks with the same tempo stay together.
 *
 * `beat` is the length of a beat in samples. The first beat starts at the first sample.
 */
export function stretch(channels: Float32Array[], rate: number, beat: number, sampleRate: number): Float32Array[] {
  const [input] = channels;
  if (Math.abs(rate - 1) < 1e-5) return channels;
  const length = Math.round(input.length / rate);
  const fade = Math.round(0.01 * sampleRate);
  const piece = Math.round(0.07 * sampleRate);
  const reach = Math.round(0.012 * sampleRate);
  /** The jump to the exact place is complete before the attack of the beat. */
  const early = fade + Math.round(0.01 * sampleRate);

  const output = channels.map(() => new Float32Array(length));
  /** Copy from `source` to `at`, and fade from the wave that would continue at `old`. */
  const copy = (at: number, end: number, source: number, old: number) =>
    channels.forEach((channel, c) => {
      const to = output[c];
      for (let i = 0; i < end - at; i++) {
        const fresh = channel[source + i] ?? 0;
        to[at + i] = i >= fade || source === old ? fresh : fresh * (i / fade) + (channel[old + i] ?? 0) * (1 - i / fade);
      }
    });

  let source = 0;
  for (let at = 0, n = 1; at < length; n++) {
    const next = Math.min(length, Math.round((n * beat) / rate) - early);
    const nextSource = Math.round(n * beat) - early;
    while (at < next) {
      const end = next - at < 1.5 * piece ? next : at + piece;
      // A piece that reads past the next beat would play its attack two times.
      const last = nextSource - (end - at);
      const exact = Math.round(at * rate);
      const jumps = Math.abs(source - exact) > reach || source > last;
      const best = jumps ? similar(input, input.subarray(source, source + fade), Math.min(exact + reach, last), 2 * reach) : source;
      copy(at, end, best, source);
      source = best + end - at;
      at = end;
    }
    const end = Math.min(length, at + piece);
    copy(at, end, nextSource, source);
    source = nextSource + end - at;
    at = end;
  }
  return output;
}
