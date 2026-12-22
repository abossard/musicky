import { suggest } from '../../../core/draft';
import { energyOf, type Fit } from '../../../core/fit';
import type { Track, TrackId } from '../../../core/types';

/** Letters that are not a plain letter with an accent. */
const LETTERS: Record<string, string> = { ß: 'ss', ø: 'o', æ: 'ae', ł: 'l' };
/** The same text with only the letters of a simple keyboard: "Kølsch" becomes "kolsch". */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßøæł]/g, (letter) => LETTERS[letter]);

/** The searchable words of each track. A changed track is a new object, so an old entry is never wrong. */
const words = new WeakMap<Track, string>();
function wordsOf(track: Track): string {
  const known = words.get(track);
  if (known !== undefined) return known;
  const text = plain([track.artist, track.title, ...track.tags.map((t) => `#${t}`), ...(track.genres ?? []), track.folder].join(' '));
  words.set(track, text);
  return text;
}

type Test = (track: Track) => boolean;

function testFor(word: string): Test {
  const range = /^(\d{2,3}(?:\.\d+)?)-(\d{2,3}(?:\.\d+)?)$/.exec(word);
  if (range) {
    const [low, high] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
    return (t) => t.grid.bpm >= low && t.grid.bpm <= high;
  }
  const hasWord: Test = (t) => wordsOf(t).includes(word);
  if (/^(1[0-2]|[1-9])[ab]$/.test(word)) return (t) => t.key?.toLowerCase() === word;
  if (/^\d{2,3}(\.\d+)?$/.test(word)) return (t) => Math.round(t.grid.bpm) === Number(word) || t.grid.bpm === Number(word) || hasWord(t);
  return hasWord;
}

/** Reads a search such as "camelphat 8A 124-126". Each word must match the artist, title, tag, genre, folder, key or BPM. `tags` are tags or genres. */
export function matcher(text: string, tags: readonly string[]): Test {
  const tests = plain(text).replace(/(\d)\s*[-–]\s*(\d)/g, '$1-$2').split(/\s+/).filter(Boolean).map(testFor);
  return (track) => tags.every((tag) => track.tags.includes(tag) || track.genres?.includes(tag)) && tests.every((test) => test(track));
}

export const SORTS = { name: 'By name', bpm: 'By BPM', key: 'By key', energy: 'By energy', next: 'Good next track' } as const;
export type Sort = keyof typeof SORTS;

const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const byName = (a: Track, b: Track) => compare(a.title, b.title) || compare(a.artist, b.artist);
const keyOrder = (key: string | null) => (key ? parseInt(key) * 2 + (key.endsWith('B') ? 1 : 0) : Infinity);
const ORDER: Record<Exclude<Sort, 'next'>, (a: Track, b: Track) => number> = {
  name: byName,
  bpm: (a, b) => a.grid.bpm - b.grid.bpm || byName(a, b),
  key: (a, b) => (a.key === b.key ? 0 : keyOrder(a.key) - keyOrder(b.key)) || a.grid.bpm - b.grid.bpm || byName(a, b),
  energy: (a, b) => (b.energy ?? 0) - (a.energy ?? 0) || byName(a, b),
};

export interface Sorted {
  tracks: Track[];
  /** How well each track follows the reference track. Only for the sort "next". */
  fits: Map<TrackId, Fit> | null;
}

/** `after` is the reference for the sort "next": the best next track is first. Songs that are in the set already are not in the result. */
export function sortTracks(tracks: Track[], sort: Sort, after: Track | null, set: Track[]): Sorted {
  if (sort !== 'next') return { tracks: tracks.toSorted(ORDER[sort]), fits: null };
  if (!after) return { tracks, fits: null };
  const best = suggest(after, tracks, set, energyOf(after), tracks.length);
  return { tracks: best.map((s) => s.track), fits: new Map(best.map((s) => [s.track.id, s.fit])) };
}

type Counted = { tag: string; count: number }[];

function byUse(words: string[]): Counted {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || compare(a.tag, b.tag));
}

/** The tags of the tracks, the most used first. */
export const tagsOf = (tracks: Track[]) => byUse(tracks.flatMap((t) => t.tags));

/** Shops use a hundred genres. Only the most used ones help to choose. */
const MOST_USED = 8;
export const genresOf = (tracks: Track[]) => byUse(tracks.flatMap((t) => t.genres ?? [])).slice(0, MOST_USED);
