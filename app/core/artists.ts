import { artistKey, learnNames, namesInTitle, plain, splitArtists, type KnownNames, type NamePart, type Role } from './names';
import { songName } from './songs';
import type { Track, TrackId } from './types';

/* What the library knows about each artist. */

export interface Credit {
  key: string;
  /** As this song writes it. */
  name: string;
  role: Role;
}

export interface Artist {
  /** The same for all spellings of the name. */
  key: string;
  /** The spelling that the library uses the most. */
  name: string;
  songs: { track: Track; role: Role }[];
}

export interface Artists {
  /** By any spelling. */
  find(name: string): Artist | undefined;
  /** All that made the song, each one time. */
  creditsOf(track: Track): Credit[];
  /** The line of artists of the song, as names and the signs between them. */
  lineOf(track: Track): NamePart[];
  /** The artists with a word that starts with this text. The one with the most songs is first. */
  search(text: string, limit: number): Artist[];
}

const MAX_WORDS = 3;
const wordsOf = (text: string) => text.trim().split(/\s+/);

/**
 * Finds the person in the words of a version, such as "Nova Lane Vegas" or "Nova Lane The Days".
 * A name is known when it stands alone somewhere, or when it starts two different versions.
 */
function readMakers(names: string[], isArtist: (key: string) => boolean): (name: string) => string | null {
  const makers = new Set(names.map(artistKey));
  const starts = new Map<string, Set<string>>();
  for (const name of names) {
    const [first, second, ...rest] = wordsOf(name);
    if (!rest.length) continue;
    const start = artistKey(`${first} ${second}`);
    starts.set(start, (starts.get(start) ?? new Set()).add(artistKey(name)));
  }
  return (name) => {
    const words = wordsOf(name);
    if (isArtist(artistKey(name))) return name;
    for (let count = words.length - 1; count > 0; count--) {
      const start = words.slice(0, count).join(' ');
      const key = artistKey(start);
      if (makers.has(key) || (words.length >= MAX_WORDS && isArtist(key)) || (count === 2 && starts.get(key)!.size > 1)) return start;
    }
    return words.length <= MAX_WORDS ? name : null;
  };
}

/** The spelling that is used the most. With the same use, the one with accents, because a program can lose them but does not add them. */
function bestSpelling(spellings: Map<string, number>): string {
  const accents = (name: string) => name.length - name.replace(/[^\0-\x7f]/g, '').length;
  return [...spellings].sort(([a, m], [b, n]) => n - m || accents(b) - accents(a))[0][0].replace(/\s*\([^)]*\)$/, '');
}

export function indexArtists(tracks: readonly Track[]): Artists {
  const known = learnNames(tracks.map((t) => t.artist));
  let index: Index | null = null;
  const all = () => (index ??= readCredits(tracks, known));
  return {
    find: (name) => all().artists.get(artistKey(name)),
    creditsOf: (track) => all().credits.get(track.id) ?? [],
    lineOf: (track) => splitArtists(track.artist, known),
    search(text, limit) {
      const wanted = plain(text).trim();
      if (wanted.length < 2) return [];
      const key = artistKey(text);
      return all().byUse.filter((a) => a.key.startsWith(key) || ` ${plain(a.name)}`.includes(` ${wanted}`)).slice(0, limit);
    },
  };
}

interface Index {
  credits: Map<TrackId, Credit[]>;
  artists: Map<string, Artist>;
  /** The artist with the most songs is first. */
  byUse: Artist[];
}

function readCredits(tracks: readonly Track[], known: KnownNames): Index {
  const inTitles = new Map(tracks.map((t) => [t, namesInTitle(t.title)]));
  const remixersOf = (t: Track) => (t.release?.remixer ? splitArtists(t.release.remixer, known).filter((part) => part.role) : []);
  const inVersions = tracks.flatMap((t) => inTitles.get(t)!.flatMap(({ text }) => splitArtists(text, known).filter((part) => part.role).map((part) => part.text)));
  const fromTags = new Set(tracks.flatMap((t) => remixersOf(t).map((part) => artistKey(part.text))));
  const makerIn = readMakers(inVersions, (key) => known.alone.has(key) || fromTags.has(key));

  function creditsOf(track: Track): Credit[] {
    const line = splitArtists(track.artist, known).filter((part) => part.role).map((part) => ({ name: part.text, role: part.role! }));
    const title = inTitles.get(track)!.flatMap(({ text, role }) =>
      splitArtists(text, known).flatMap((part) => {
        const name = part.role && makerIn(part.text);
        return name ? { name, role } : [];
      }),
    );
    const tagged = remixersOf(track).map((part) => ({ name: part.text, role: 'remixer' as const }));
    const credits = new Map<string, Credit>();
    for (const { name, role } of [...line, ...title, ...tagged]) {
      const key = artistKey(name);
      if (!credits.has(key)) credits.set(key, { key, name, role });
    }
    return [...credits.values()];
  }

  const credits = new Map<TrackId, Credit[]>();
  const artists = new Map<string, Artist>();
  const spellings = new Map<string, Map<string, number>>();
  for (const track of tracks) {
    const list = creditsOf(track);
    credits.set(track.id, list);
    for (const { key, name, role } of list) {
      if (!artists.has(key)) {
        artists.set(key, { key, name, songs: [] });
        spellings.set(key, new Map());
      }
      artists.get(key)!.songs.push({ track, role });
      const uses = spellings.get(key)!;
      uses.set(name, (uses.get(name) ?? 0) + 1);
    }
  }
  for (const artist of artists.values()) artist.name = bestSpelling(spellings.get(artist.key)!);
  return { credits, artists, byUse: [...artists.values()].sort((a, b) => b.songs.length - a.songs.length) };
}

export interface Counted {
  name: string;
  count: number;
}

export interface ArtistSummary {
  /** The slowest and the fastest usual tempo. A single song that is very different does not count. */
  bpm: { low: number; high: number } | null;
  /** The years of the first and the last release. */
  years: { first: number; last: number } | null;
  /** The most used is first. */
  keys: Counted[];
  genres: Counted[];
  labels: Counted[];
  albums: Counted[];
  /** The artists on the same songs. */
  together: Counted[];
}

function countEach(values: Iterable<string>): Counted[] {
  const counts = new Map<string, Counted>();
  for (const name of values) {
    const key = plain(name);
    const known = counts.get(key);
    if (known) known.count++;
    else counts.set(key, { name, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function summaryOf(artist: Artist, artists: Artists): ArtistSummary {
  // The copies and the versions of one song count one time for what belongs to the song.
  const tracks = artist.songs.map((song) => song.track);
  const songs = [...new Map(tracks.map((t) => [songName(t), t])).values()];
  const tempos = tracks.map((t) => Math.round(t.grid.bpm)).sort((a, b) => a - b);
  const years = tracks.flatMap((t) => t.release?.year ?? []);
  const others = (t: Track) => artists.creditsOf(t).filter((c) => c.key !== artist.key).map((c) => artists.find(c.name)!.name);
  return {
    // With ten songs or fewer, all of them count.
    bpm: tempos.length ? { low: tempos[Math.floor(0.1 * (tempos.length - 1))], high: tempos[Math.ceil(0.9 * (tempos.length - 1))] } : null,
    years: years.length ? { first: Math.min(...years), last: Math.max(...years) } : null,
    keys: countEach(tracks.flatMap((t) => t.key ?? [])),
    genres: countEach(tracks.flatMap((t) => t.genres ?? [])),
    labels: countEach(tracks.flatMap((t) => t.release?.label ?? [])),
    albums: countEach(tracks.flatMap((t) => t.release?.album ?? [])),
    together: countEach(songs.flatMap(others)),
  };
}
