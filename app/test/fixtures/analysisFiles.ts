import type { Label } from '../../core/types';
import type { Song } from './songs';
import { barsOf, barSeconds, duration } from './synth';

/** A song with the results of its MP3 file. */
export interface Made {
  song: Song;
  /** SHA-256 of the MP3 file. The first 16 characters are the id of the track. */
  sha256: string;
  path: string;
  /** Loudness of each bar, 0 to 1. */
  loud: number[];
  /** 20 for each second. */
  peaks: number[];
}

export const PEAK_RATE = 20;
export const idOf = (made: Made) => made.sha256.slice(0, 16);

const round = (x: number, digits = 3) => Number(x.toFixed(digits));
const fileName = (path: string) => path.split('/').pop()!.replace(/\.mp3$/, '');
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
export const timeOf = (song: Song, bar: number) => round(song.firstDownbeat + bar * barSeconds(song));

interface Part {
  label: Label;
  start_bar: number;
  end_bar: number;
  start: number;
  end: number;
}

export function partsOf(song: Song): Part[] {
  let bar = 0;
  return song.parts.map(([label, count]) => {
    const start_bar = bar;
    bar += count;
    return { label, start_bar, end_bar: bar, start: start_bar ? timeOf(song, start_bar) : 0, end: timeOf(song, bar) };
  });
}

/** The places where the voice starts and stops. */
function vocalEvents(song: Song) {
  const vocal = barsOf(song).map((bar) => bar.levels.vocal > 0.3);
  return vocal.flatMap((on, bar) => (on !== (vocal[bar - 1] ?? false) ? [{ kind: on ? 'vocal_in' : 'vocal_out', bar, time: timeOf(song, bar) }] : []));
}

const grid = (song: Song, confidence: number) => ({
  bpm: song.bpm,
  period: round(60 / song.bpm, 6),
  beats_per_bar: 4,
  first_downbeat: song.firstDownbeat,
  confidence,
});

const TAG = /\[(\d+)\s+([A-G][#b]?\s+(?:Major|Minor)|\d{1,2}[AB])\]/;

/** <id>.json: the measurements. */
export function rawFile({ song, sha256, path, loud, peaks }: Made) {
  const bars = barsOf(song);
  const beats = Array.from({ length: bars.length * 4 }, (_, i) => round(song.firstDownbeat + (i * 60) / song.bpm));
  const [, tagBpm, tagKey] = TAG.exec(path) ?? [];
  const lane = (name: keyof (typeof bars)[number]['levels']) => bars.map((bar) => round(bar.levels[name]));
  return {
    schema: 'qlcplus-edm-analysis/1',
    analyzer: { features: 2, beats: 'beat_this final0', stems: 'vdjstems', structure: 5, version: '2.5', descriptors: 1 },
    track: { path, sha256, title: fileName(path), duration: round(duration(song)), filename_bpm: tagBpm ? Number(tagBpm) : null, filename_key: tagKey ?? null },
    grid: grid(song, 0.96),
    beats,
    raw: { beats, downbeats: beats.filter((_, i) => i % 4 === 0) },
    bars: {
      start: beats.filter((_, i) => i % 4 === 0),
      levels: { loud, vocal: lane('vocal'), hihat: lane('hihat'), bass: lane('bass'), instruments: lane('instruments'), kick: lane('kick') },
      descriptors: {
        mfcc: bars.map((bar, i) => Array.from({ length: 13 }, (_, n) => round((n ? 20 / n : -60 * (1 - loud[i])) + 8 * Math.cos(n * (bar.levels.hihat + song.root)), 2))),
        centroid: bars.map((bar) => round(0.2 + 0.6 * bar.levels.hihat)),
        inst_centroid: bars.map((bar) => round(0.3 + 0.5 * bar.levels.instruments)),
        onset: bars.map((bar) => round(0.8 * bar.levels.kick)),
        hihat_onset: lane('hihat'),
        onset_rate: bars.map((bar) => (bar.levels.hihat ? 0.5 : 0)),
        noise: bars.map((bar) => round(bar.label === 'buildup' ? 0.2 + 0.7 * bar.progress : 0.1)),
      },
    },
    peaks: { rate: PEAK_RATE, values: peaks },
    sections: partsOf(song),
    events: [...vocalEvents(song), ...partsOf(song).filter((p) => p.label === 'drop' || p.label === 'breakdown').map((p) => ({ kind: p.label, bar: p.start_bar, time: p.start }))],
  };
}

/** How sure the analysis is, in percent. Not all the same: some claims need a check by the person. */
function confidenceOf(part: Part, song: Song): number {
  if (part.start_bar === 0) return 100;
  if (part.label === 'buildup') return 50;
  return [97, 94, 71, 96, 52, 88][(part.start_bar + song.root) % 6];
}

/** final/<id>.json: the sections and events that the apps use. */
export function finalFile({ song, sha256, path, loud }: Made) {
  const parts = partsOf(song);
  const levels = parts.map((p) => mean(loud.slice(p.start_bar, p.end_bar)));
  const sources = (label: Label) => (label === 'drop' ? ['dropdetector', 'rules'] : ['rules']);
  const starts = parts.filter((p) => p.start_bar && ['buildup', 'drop', 'breakdown'].includes(p.label));
  return {
    schema: 'qlcplus-edm-final/3',
    analyzer: '2.5.3',
    track: { path, title: fileName(path), sha256 },
    grid: grid(song, 98),
    sections: parts.map((p, i) => ({
      ...p,
      confidence: confidenceOf(p, song),
      label_confidence: 92,
      sources: sources(p.label),
      energy: Math.max(1, Math.round((levels[i] / Math.max(...levels)) * 10)),
      ...(p.label === 'buildup' && { nominal: true, unsure: true }),
    })),
    events: [
      ...vocalEvents(song),
      ...starts.map((p) => ({ kind: p.label, bar: p.start_bar, time: p.start, confidence: confidenceOf(p, song), sources: sources(p.label) })),
    ].sort((a, b) => a.bar - b.bar),
    bars: { energy: loud, ramp: barsOf(song).map((bar) => (bar.label === 'buildup' ? round(bar.progress) : 0)), ramp_unsure: true },
  };
}

export const indexFile = (all: Made[]) =>
  Object.fromEntries(
    all.map((made) => {
      const { track, grid, sections } = rawFile(made);
      const labels = sections.map((s) => s.label);
      return [idOf(made), { title: track.title, path: track.path, bpm: grid.bpm, filename_bpm: track.filename_bpm, duration: track.duration, sections: labels, drops: labels.filter((l) => l === 'drop').length }];
    }),
  );

/** What one Candidate says about a track. */
export const CANDIDATES: Record<string, (made: Made) => unknown> = {
  dropdetector: ({ song }) => ({ drops: partsOf(song).filter((p) => p.label === 'drop').map((p) => ({ time: p.start + 0.02, confidence: 0.93 })) }),
  allin1: ({ song, path }) => {
    const { beats, raw } = rawFile({ song, path, sha256: '', loud: [], peaks: [] });
    const segments = partsOf(song).map((p) => ({ start: p.start, end: p.end, label: p.label === 'drop' ? 'chorus' : p.label === 'breakdown' ? 'break' : 'inst' }));
    return { path, bpm: Math.round(song.bpm), beats, downbeats: raw.downbeats, beat_positions: beats.map((_, i) => (i % 4) + 1), segments };
  },
};
