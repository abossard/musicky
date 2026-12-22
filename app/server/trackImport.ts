import { toCamelot } from '../core/key';
import { LANES, type Lane, type Release, type Section, type Track, type TrackDetail } from '../core/types';
import type { Mp3Info } from './mp3';

/** The analysis files of one track, as the Python side writes them. Only the parts that Musicky reads. */
export interface RawFile {
  track: { duration: number };
  bars: { levels: Partial<Record<Lane, (number | null)[]>>; descriptors?: { mfcc?: (number | null)[][] } };
  peaks: { rate: number; values: number[] };
}
export interface FinalFile {
  grid: { bpm: number; period: number; first_downbeat: number; confidence: number | null };
  sections: { label: Section['label']; start_bar: number; end_bar: number; energy: number; confidence?: number | null; nominal?: boolean }[];
  events: { kind: string; bar: number; time: number; confidence?: number | null }[];
}

/** What the own files of a track say. The other fields of Track come from the folders, the map, the answers and VirtualDJ. */
export type TrackRow = Omit<Track, 'folder' | 'x' | 'y' | 'group' | 'answers' | 'cues' | 'inVirtualDj' | 'sources' | 'missing'>;
export type StoredDetail = Omit<TrackDetail, 'id' | 'path' | 'virtualDjCues'>;

const digits = (levels: (number | null)[] = []) => levels.map((x) => Math.round(Math.min(1, Math.max(0, x ?? 0)) * 9)).join('');

const mean = (levels: (number | null)[]) => levels.reduce<number>((sum, x) => sum + (x ?? 0), 0) / Math.max(1, levels.length);

/** The first MFCC of a bar is the sum of its levels in dB over this number of pitches, divided by the root of the number. */
const PITCHES = 128;

function powerOf({ levels: { loud = [] }, descriptors }: RawFile['bars']): number | undefined {
  const bars = (descriptors?.mfcc ?? []).flatMap(([sum], bar) => (sum == null ? [] : [{ sum, loud: loud[bar] ?? 0 }]));
  if (!bars.length) return undefined;
  const loudest = bars.sort((a, b) => b.loud - a.loud).slice(0, Math.ceil(bars.length / 3));
  return Math.round((mean(loudest.map((bar) => bar.sum)) / Math.sqrt(PITCHES)) * 10) / 10;
}

function peakBytes(values: number[]): string {
  const top = values.reduce((a, b) => Math.max(a, b), 0) || 1;
  return Buffer.from(values.map((v) => Math.round((Math.max(0, v) / top) * 255))).toString('base64');
}

/** Without marks that nobody can see, which some shops put into names. */
const clean = (text: string | null | undefined) => (text ?? '').replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim();

/** Some shops write their address where the album is. */
const SHOP_ADDRESS = /^(?:@|https?:|www\.).*|^\S+\.(?:com|net|org|dj)$/i;

/** Without empty fields. Undefined when nothing is left. */
function cleanRelease(release: Release = {}): Release | undefined {
  const fields = Object.entries(release).map(([name, value]) => [name, typeof value === 'string' ? clean(value).replace(SHOP_ADDRESS, '') : value]).filter(([, value]) => value);
  return fields.length ? Object.fromEntries(fields) : undefined;
}

/**
 * Artist, title and key from a file name. Two shops, two orders:
 * "Artist - Title 2024 [124 B Minor].mp3" and "Title - Artist 2024 [125 8A].mp3".
 */
export function readFileName(file: string): { artist: string; title: string; key: string | null } {
  const name = clean(file).replace(/\.mp3$/i, '').replace(/-DESKTOP-\w+$/i, '');
  const suffix = /(?:\s(?:19|20)\d\d)?\s*\[\d{2,3}(?:\.\d+)?\s([^\]]*)\][^[\]]*$/.exec(name);
  const base = suffix ? name.slice(0, suffix.index) : name;
  const titleFirst = suffix != null && !/major|minor/i.test(suffix[1]);
  const cut = titleFirst ? base.lastIndexOf(' - ') : base.indexOf(' - ');
  const [left, right] = cut < 0 ? ['', base] : [base.slice(0, cut), base.slice(cut + 3)];
  const [artist, title] = titleFirst && cut >= 0 ? [right, left] : [left, right];
  return { artist: artist.trim(), title: title.trim(), key: toCamelot(suffix?.[1]) };
}

export function importTrack(id: string, file: string, raw: RawFile, final: FinalFile, tag: Mp3Info | null): { row: TrackRow; detail: StoredDetail } {
  const named = readFileName(file);
  const { levels } = raw.bars;
  const lanes = Object.fromEntries(LANES.map((lane) => [lane, digits(levels[lane])])) as Record<Lane, string>;
  const row: TrackRow = {
    id,
    file,
    artist: clean(tag?.artist) || named.artist,
    title: clean(tag?.title) || named.title,
    key: tag?.key ?? named.key,
    energy: tag?.energy ?? null,
    power: powerOf(raw.bars),
    duration: raw.track.duration,
    grid: { bpm: final.grid.bpm, period: final.grid.period, firstDownbeat: final.grid.first_downbeat, confidence: final.grid.confidence },
    bars: lanes.loud.length,
    sections: final.sections.map((s) => ({
      label: s.label,
      start: s.start_bar,
      end: s.end_bar,
      energy: s.energy,
      confidence: s.confidence ?? null,
      nominal: s.nominal ?? false,
    })),
    loud: lanes.loud,
    vocals: levels.vocal && Math.round(mean(levels.vocal) * 1000) / 1000,
    vocal: levels.vocal && lanes.vocal,
    instruments: levels.instruments && lanes.instruments,
    bass: levels.bass && lanes.bass,
    kick: levels.kick && lanes.kick,
    tags: tag?.tags ?? [],
    genres: tag?.genres.length ? tag.genres : undefined,
    release: cleanRelease(tag?.release),
    cover: tag?.cover ?? undefined,
  };
  const events = final.events.map((e) => ({ kind: e.kind, bar: e.bar, time: e.time, confidence: e.confidence ?? null }));
  return { row, detail: { lanes, peaks: peakBytes(raw.peaks.values), peakRate: raw.peaks.rate, events, hiddenTag: tag?.hidden ?? null } };
}
