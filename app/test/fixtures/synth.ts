import type { Label } from '../../core/types';
import type { Song } from './songs';

export const RATE = 44100;

type Levels = { kick: number; bass: number; hihat: number; instruments: number; vocal: number };

const PARTS: Record<Label, Levels> = {
  intro: { kick: 0.8, bass: 0, hihat: 0.5, instruments: 0, vocal: 0 },
  buildup: { kick: 0.5, bass: 0, hihat: 0.4, instruments: 0.6, vocal: 0.3 },
  drop: { kick: 1, bass: 1, hihat: 1, instruments: 0.8, vocal: 0.5 },
  breakdown: { kick: 0, bass: 0.1, hihat: 0.1, instruments: 1, vocal: 1 },
  outro: { kick: 0.8, bass: 0.2, hihat: 0.6, instruments: 0, vocal: 0 },
};

/** How loud a part is at its start and at its end. */
const SWELL: Record<Label, [start: number, end: number]> = { intro: [0.6, 0.9], buildup: [0.6, 1.1], drop: [1, 1], breakdown: [0.9, 0.5], outro: [0.9, 0.3] };

/** One bar of a song: its part, and how loud each instrument plays. */
export interface Bar {
  label: Label;
  /** 0 at the start of the part, 1 at the end. */
  progress: number;
  levels: Levels;
}

export function barsOf(song: Song): Bar[] {
  const { bass, hats, chords, vocal } = song.sound;
  return song.parts.flatMap(([label, count]) =>
    Array.from({ length: count }, (_, i): Bar => {
      const progress = i / count;
      const [start, end] = SWELL[label];
      const swell = start + (end - start) * progress;
      const level = PARTS[label];
      const lastBarBeforeDrop = label === 'buildup' && i === count - 1;
      return {
        label,
        progress,
        levels: {
          kick: lastBarBeforeDrop ? 0 : level.kick * swell,
          bass: level.bass * swell * bass,
          hihat: label === 'intro' && i < count / 2 ? 0 : level.hihat * swell * hats,
          instruments: level.instruments * swell * chords,
          vocal: level.vocal * swell * vocal,
        },
      };
    }),
  );
}

export const barSeconds = (song: Song) => 240 / song.bpm;
export const duration = (song: Song) => song.firstDownbeat + barsOf(song).length * barSeconds(song) + 0.5;

/** Noise that is the same each time, so the files are the same each time. */
function noise(length: number, seed: number): Float32Array {
  let state = seed;
  return Float32Array.from({ length }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  });
}

const shape = (seconds: number, wave: (t: number) => number) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => wave(i / RATE));
const pitch = (semitonesFromA: number, octave: number) => 55 * 2 ** (octave + semitonesFromA / 12);
/** A soft saw: the first harmonics, each with half of the level of the one before. */
const tone = (hertz: number, t: number) => [1, 2, 3].reduce((sum, n) => sum + Math.sin(2 * Math.PI * hertz * n * t) / 2 ** (n - 1), 0);
const fadeEnds = (t: number, length: number, fade = 0.02) => Math.min(1, t / fade, (length - t) / fade);

/** The sound of a song as 16-bit stereo. */
export function render(song: Song): Int16Array {
  const bar = barSeconds(song);
  const beat = bar / 4;
  const bars = barsOf(song);
  const mix = new Float32Array(Math.ceil(duration(song) * RATE));
  const add = (sound: Float32Array, at: number, gain: number) => {
    const start = Math.round(at * RATE);
    const end = Math.min(sound.length, mix.length - start);
    for (let i = 0; i < end; i++) mix[start + i] += sound[i] * gain;
  };

  const kick = shape(0.28, (t) => Math.sin(2 * Math.PI * (48 * t + 9 * (1 - Math.exp(-t * 35)))) * Math.exp(-t * 11));
  const hiss = noise(RATE, song.root + 7);
  const hat = shape(0.06, (t) => (hiss[Math.round(t * RATE)] - hiss[Math.round(t * RATE) + 1]) * 0.5 * Math.exp(-t * 60));
  const bass = shape(beat / 2, (t) => tone(pitch(song.root, 0), t) * fadeEnds(t, beat / 2, 0.005));
  const third = song.minor ? 3 : 4;
  const chords = [0, song.minor ? 8 : 9, 5, 7].map((step) =>
    shape(bar, (t) => [0, third, 7].reduce((sum, note) => sum + tone(pitch(song.root + step + note, 2), t), 0) * 0.3 * fadeEnds(t, bar)),
  );
  const melody = [12, 12 + third, 7, 12].map((step) =>
    shape(beat * 1.5, (t) => Math.sin(2 * Math.PI * pitch(song.root + step, 3) * t + 3 * Math.sin(2 * Math.PI * 5.5 * t)) * fadeEnds(t, beat * 1.5, 0.06)),
  );

  bars.forEach(({ label, progress, levels }, i) => {
    const start = song.firstDownbeat + i * bar;
    for (let b = 0; b < 4; b++) {
      add(kick, start + b * beat, levels.kick * 0.75);
      add(bass, start + (b + 0.5) * beat, levels.bass * 0.3);
      add(hat, start + (b + 0.5) * beat, levels.hihat * 0.5);
      add(hat, start + (b + 0.25) * beat, levels.hihat * 0.2);
    }
    add(chords[i % 4], start, levels.instruments * 0.22);
    add(melody[i % 4], start + beat, levels.vocal * 0.25);
    if (label === 'buildup') for (let s = 0; s < 8; s++) add(hiss.subarray(0, Math.round((bar / 8) * RATE)), start + (s * bar) / 8, 0.02 + 0.13 * progress);
  });

  const stereo = new Int16Array(mix.length * 2);
  for (let i = 0; i < mix.length; i++) stereo[i * 2] = stereo[i * 2 + 1] = Math.tanh(mix[i]) * 30000;
  return stereo;
}
