import { bpmText } from '../../../core/bars';
import { suggest } from '../../../core/draft';
import { describeFit, energyOf } from '../../../core/fit';
import { said, type Said } from '../../../core/said';
import { similarTo, type Sounds } from '../../../core/similar';
import { wordsOf } from '../../../core/tags';
import type { Track, TrackId } from '../../../core/types';
import { m } from '../../words';

/** Letters that are not a plain letter with an accent. */
const LETTERS: Record<string, string> = { ß: 'ss', ø: 'o', æ: 'ae', ł: 'l' };
/** The same text with only the letters of a simple keyboard: "Kølsch" becomes "kolsch". */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßøæł]/g, (letter) => LETTERS[letter]);

/** The searchable words of each track. A changed track is a new object, so an old entry is never wrong. */
const texts = new WeakMap<Track, string>();
function textOf(track: Track): string {
  const known = texts.get(track);
  if (known !== undefined) return known;
  const text = plain([track.artist, track.title, ...track.tags.map((t) => `#${t}`), ...(track.genres ?? []), track.folder].join(' '));
  texts.set(track, text);
  return text;
}

type Test = (track: Track) => boolean;

/** Is the BPM from `low` to `high`, as it is, as the list shows it, or as a whole number? */
const hasBpm = (track: Track, low: number, high: number) => [track.grid.bpm, Number(bpmText(track)), Math.round(track.grid.bpm)].some((bpm) => bpm >= low && bpm <= high);

function testFor(word: string): Test {
  const range = /^(\d{2,3}(?:\.\d+)?)-(\d{2,3}(?:\.\d+)?)$/.exec(word);
  if (range) {
    const [low, high] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
    return (t) => hasBpm(t, low, high);
  }
  const stars = /^([1-5])\*$/.exec(word);
  if (stars) return (t) => (t.virtualDj?.stars ?? 0) >= Number(stars[1]);
  const hasWord: Test = (t) => textOf(t).includes(word);
  if (/^(1[0-2]|[1-9])[ab]$/.test(word)) return (t) => t.key?.toLowerCase() === word;
  if (/^\d{2,3}(\.\d+)?$/.test(word)) return (t) => hasBpm(t, Number(word), Number(word)) || hasWord(t);
  return hasWord;
}

/** Reads a search such as "camelphat 8A 124-126". Each word must match the artist, title, tag, genre, folder, key or BPM. "4*" means four stars or more. */
export function matcher(text: string): Test {
  const tests = plain(text).replace(/(\d)\s*[-–]\s*(\d)/g, '$1-$2').split(/\s+/).filter(Boolean).map(testFor);
  return (track) => tests.every((test) => test(track));
}

export const SORTS = {
  name: m.explore_sort_name,
  bpm: m.explore_sort_bpm,
  key: m.explore_sort_key,
  energy: m.explore_sort_energy,
  stars: m.explore_sort_stars,
  plays: m.explore_sort_plays,
  next: m.explore_sort_next,
  like: m.explore_sort_like,
};
export type Sort = keyof typeof SORTS;

const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const byName = (a: Track, b: Track) => compare(a.title, b.title) || compare(a.artist, b.artist);
const keyOrder = (key: string | null) => (key ? parseInt(key) * 2 + (key.endsWith('B') ? 1 : 0) : Infinity);
const starsOf = (track: Track) => track.virtualDj?.stars ?? 0;
const playsOf = (track: Track) => track.virtualDj?.plays ?? 0;
type Plain = Exclude<Sort, 'next' | 'like'>;
const ORDER: Record<Plain, (a: Track, b: Track) => number> = {
  name: byName,
  bpm: (a, b) => a.grid.bpm - b.grid.bpm || byName(a, b),
  key: (a, b) => (a.key === b.key ? 0 : keyOrder(a.key) - keyOrder(b.key)) || a.grid.bpm - b.grid.bpm || byName(a, b),
  energy: (a, b) => (b.energy ?? 0) - (a.energy ?? 0) || byName(a, b),
  stars: (a, b) => starsOf(b) - starsOf(a) || playsOf(b) - playsOf(a) || byName(a, b),
  plays: (a, b) => playsOf(b) - playsOf(a) || byName(a, b),
};

/** What a line says about why it is at this place. */
export interface Why {
  text: Said;
  good?: boolean;
}

export interface Sorted {
  tracks: Track[];
  /** Only for the orders "next" and "like". */
  why: Map<TrackId, Why> | null;
}

/** `after` is the reference for the order "next": the best next track is first. Songs that are in the set already are not in the result. */
export function sortTracks(tracks: Track[], sort: Exclude<Sort, 'like'>, after: Track | null, set: Track[]): Sorted {
  if (sort !== 'next') return { tracks: tracks.toSorted(ORDER[sort]), why: null };
  if (!after) return { tracks, why: null };
  const best = suggest(after, tracks, set, energyOf(after), tracks.length);
  return { tracks: best.map((s) => s.track), why: new Map(best.map((s) => [s.track.id, { text: describeFit(s.fit), good: s.fit.good }])) };
}

const NAME_LENGTH = 18;
const short = (title: string) => (title.length > NAME_LENGTH ? `${title.slice(0, NAME_LENGTH).trimEnd()}…` : title);

/** The order "like": the songs that sound like a start song, the nearest first. With several start songs, a line names the nearest one. */
export function soundsLike(starts: Track[], tracks: Track[], sounds: Sounds): Sorted {
  const found = similarTo(starts, tracks, sounds);
  const several = starts.length > 1;
  return {
    tracks: found.map((f) => f.track),
    why: new Map(
      found.map((f) => {
        const reasons = said('core_list', { items: f.reasons });
        return [f.track.id, { text: several ? said('explore_why_near', { title: short(f.near.title), reasons }) : reasons }];
      }),
    ),
  };
}

type Counted = { tag: string; count: number }[];

function byUse(counts: ReadonlyMap<string, number>): Counted {
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || compare(a.tag, b.tag));
}

/** The tags of the tracks, the most used first. */
export const tagsOf = (tracks: Track[]) => byUse(wordsOf(tracks));

/** Shops use a hundred genres. Only the most used ones help to choose. */
const MOST_USED = 8;
export const genresOf = (tracks: Track[]) => byUse(wordsOf(tracks.map((t) => ({ tags: t.genres ?? [] })))).slice(0, MOST_USED);
