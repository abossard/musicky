import { said } from './said';
import { sameData } from './session';
import { PAD_PLACES, type Action, type OneAction, type PadRow, type Person, type Track } from './types';

/* The words of the person and their places on the pad. Upper and lower case are the same word. */

const ROW_NAMES = [said('core_row_set'), said('core_row_sound'), said('core_row_vocals')];

/** All rows of the pad, also the ones that the person did not change. */
export const padOf = ({ pad }: Pick<Person, 'pad'>): PadRow[] => ROW_NAMES.map((name, row) => pad[row] ?? { name, words: Array<null>(PAD_PLACES).fill(null) });

/** A letter with an accent can be one code or two. A text from a paste or a file can have two, and it looks the same. */
export const composedWord = (word: string) => word.normalize('NFC');
/** Two words with the same key are one word. */
const keyOf = (word: string) => composedWord(word).toLowerCase();

/** The word as Musicky keeps it: the spelling that is known already counts. Empty: there is no word. */
export function spellingOf(word: string, known: Iterable<string>): string {
  const clean = composedWord(word.trim().replace(/^#+/, '').trim().replace(/\s+/g, ' '));
  const key = keyOf(clean);
  for (const other of known) if (keyOf(other) === key) return other;
  return clean;
}

/** Each word with its number of songs. */
export function wordsOf(tracks: readonly Pick<Track, 'tags'>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { tags } of tracks) for (const word of tags) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** Two files can have "Dark" and "dark". Each song gets the spelling of the person, or else the one that most songs have. */
export function withOneSpelling<T extends Pick<Track, 'tags'>>(tracks: T[], ofPerson: string[] = []): T[] {
  const spelling = new Map<string, string>();
  const counts = wordsOf(tracks.map(({ tags }) => ({ tags: tags.map(composedWord) })));
  const ofFiles = [...counts].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)).map(([word]) => word);
  for (const word of [...ofPerson, ...ofFiles]) if (!spelling.has(keyOf(word))) spelling.set(keyOf(word), word);
  return tracks.map((track) => {
    const tags = [...new Set(track.tags.map((word) => spelling.get(keyOf(word))!))];
    return sameData(tags, track.tags) ? track : { ...track, tags };
  });
}

const placesOf = (pad: PadRow[]) => pad.flatMap((row) => row.words);

/** The words of the songs and of the pad. */
export const knownWords = (tracks: readonly Pick<Track, 'tags'>[], pad: PadRow[]): string[] => [...new Set([...wordsOf(tracks).keys(), ...placesOf(pad).filter((w) => w !== null)])];

/** The words in the order of the pad. Words without a place keep their order and come last. */
export function inPadOrder(words: readonly string[], pad: PadRow[]): string[] {
  const places = placesOf(pad);
  const place = (word: string) => (places.indexOf(word) + 1 || places.length + 1);
  return words.toSorted((a, b) => place(a) - place(b));
}

/** The rows that are not as before, as actions. */
const rowActions = (before: PadRow[], after: PadRow[]): OneAction[] =>
  after.flatMap((to, row) => (sameData(to.name, before[row].name) && to.words.every((w, i) => w === before[row].words[i]) ? [] : [{ type: 'padRow', row, to }]));

/** Put a word on a place, or clear the place with null. A word has only one place, so it leaves its old one. No song changes. */
export function placeWord(pad: PadRow[], row: number, place: number, word: string | null): Action {
  const after = pad.map((r, i) => ({ ...r, words: r.words.map((old, j) => (i === row && j === place ? word : old === word ? null : old)) }));
  return { type: 'together', name: word ? said('core_step_pad_add', { word }) : said('core_step_pad_clear'), actions: rowActions(pad, after) };
}

const songsWith = (tracks: readonly Track[], word: string) => tracks.filter((t) => t.tags.includes(word));
const tagAction = (songs: readonly Track[], tag: string, on: boolean): OneAction[] =>
  songs.length ? [{ type: 'tag', ids: songs.map((t) => t.id), tag, on, before: Object.fromEntries(songs.map((t) => [t.id, t.tags])) }] : [];

/** A new name on all songs and on the pad. A name that exists already joins the two words. `tracks` as the person sees them. */
export function renameWord(tracks: readonly Track[], pad: PadRow[], from: string, to: string): Action {
  const name = spellingOf(to, knownWords(tracks, pad).filter((w) => w !== from));
  if (!name || name === from) return { type: 'together', name: said('core_step_nothing'), actions: [] };
  const songs = songsWith(tracks, from);
  // A name that has a place keeps it.
  const taken = placesOf(pad).includes(name);
  const after = pad.map((r) => ({ ...r, words: r.words.map((w) => (w === from ? (taken ? null : name) : w)) }));
  return { type: 'together', name: said('core_step_rename_tag', { from, to: name }), actions: [...tagAction(songs, name, true), ...tagAction(songs, from, false), ...rowActions(pad, after)] };
}

/** The word goes away from all songs and from the pad. */
export function removeWord(tracks: readonly Track[], pad: PadRow[], word: string): Action {
  const after = pad.map((r) => ({ ...r, words: r.words.map((w) => (w === word ? null : w)) }));
  return { type: 'together', name: said('core_step_remove_tag', { tag: word }), actions: [...tagAction(songsWith(tracks, word), word, false), ...rowActions(pad, after)] };
}

export interface WordOffer {
  word: string;
  /** The songs that have the word in VirtualDJ, and for which the person did not answer yet. */
  songs: Track[];
}

/** The words of VirtualDJ that are offers, the most used first. A song with the word as a tag has no offer. */
export function offeredWords(tracks: readonly Track[], { answered }: Pick<Person, 'answered'>): WordOffer[] {
  const offers = new Map<string, WordOffer>();
  for (const song of tracks) {
    if (!song.virtualDj?.words.length) continue;
    const done = new Set([...song.tags, ...(answered[song.id] ?? [])].map(keyOf));
    for (const word of song.virtualDj.words) {
      const key = keyOf(word);
      if (done.has(key)) continue;
      done.add(key);
      const offer = offers.get(key);
      if (offer) offer.songs.push(song);
      else offers.set(key, { word: composedWord(word), songs: [song] });
    }
  }
  return [...offers.values()].sort((a, b) => b.songs.length - a.songs.length || a.word.localeCompare(b.word));
}

const answerAction = (songs: readonly Track[], word: string): OneAction => ({ type: 'answerWord', ids: songs.map((t) => t.id), word: keyOf(word) });

/** The offer of `word` becomes the tag `as` on these songs. One step with undo. `tracks` as the person sees them. */
export function keepWord(songs: readonly Track[], word: string, as: string, known: Iterable<string>): Action {
  const tag = spellingOf(as, known);
  if (!tag) return { type: 'together', name: said('core_step_nothing'), actions: [] };
  const without = songs.filter((t) => !t.tags.includes(tag));
  return { type: 'together', name: said('core_step_keep_tag', { tag, count: songs.length }), actions: [...tagAction(without, tag, true), answerAction(songs, word)] };
}

/** The offer of `word` goes away for these songs. */
export const refuseWord = (songs: readonly Track[], word: string): Action => ({ type: 'together', name: said('core_step_reject_tag', { word, count: songs.length }), actions: [answerAction(songs, word)] });

export interface WordFilter {
  words: readonly string[];
  without: readonly string[];
}

/** Words of one row mean one of these, different rows mean all of these, and words without a place must all be there. Genres count as words. */
export function matchesWords(track: Pick<Track, 'tags' | 'genres'>, { words, without }: WordFilter, pad: PadRow[]): boolean {
  const has = (word: string) => track.tags.includes(word) || !!track.genres?.includes(word);
  if (without.some(has)) return false;
  const inRows = pad.map((row) => words.filter((w) => row.words.includes(w)));
  return inRows.every((wanted) => !wanted.length || wanted.some(has)) && words.filter((w) => !inRows.some((wanted) => wanted.includes(w))).every(has);
}
