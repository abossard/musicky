import { artistKey, namesInTitle, plain, sameName, splitArtists } from '../core/names';

/* The answers of Deezer: how to ask, and which answer is about this song. No other file knows the format. */

export interface Song {
  artist: string;
  title: string;
  /** In seconds. */
  duration: number;
  isrc?: string;
}

/** What Deezer knows about a song. */
export interface FoundSong {
  /** The same recording, or a different version of the same song. Both have the real artwork. */
  same: 'recording' | 'song';
  album: string;
  /** The address of the picture. Null when Deezer has none. */
  cover: string | null;
  /** The page of the song. */
  link: string;
  artists: FoundArtist[];
}

export interface FoundArtist {
  name: string;
  picture: string | null;
  link: string;
}

interface DeezerArtist {
  name: string;
  link: string;
  picture_xl?: string;
  nb_fan?: number;
}
interface DeezerTrack {
  title: string;
  duration: number;
  link: string;
  artist: DeezerArtist;
  contributors?: DeezerArtist[];
  album: { title: string; cover_xl?: string };
}
interface Answer<T> {
  data?: T[];
}

/** One request. The answer is JSON. */
export type Ask = (path: string) => Promise<unknown>;

/** An address with an empty place for the name of the picture is the grey picture of Deezer. */
const pictureIn = (address: string | undefined) => (address && !/\/images\/\w+\/\//.test(address) ? address : null);

const letters = (text: string) => plain(text).replace(/[^\p{L}\p{N}]/gu, '');
/** In brackets, these words say nothing about who made the version. The length shows the difference. */
const PLAIN_WORDS = /\b(?:the|original|extended|radio|club|album|single|full|clean|dirty|explicit|main|intro|version|mix|edit|\d{4})\b/gi;
const BRACKETS = /[([][^()[\]]*/g;
const GUESTS = /[([]?\b(?:ft|feat|featuring|with)\b\.?[^()[\]]*[)\]]?/gi;
/** "Moons (Dirty Extended)" and "Moons (feat. Topic)" are the same version, and so are "Moons (Topic Remix)" and "Moons (Topic Extended Remix)". */
const versionName = (title: string) => letters(title.replace(GUESTS, '').replace(BRACKETS, (words) => words.replace(PLAIN_WORDS, '')));
const songTitle = (title: string) => letters(title.replace(GUESTS, '').split(/\s*[([]|\s-\s/)[0]);

const SAME_LENGTH = 3;

const namesIn = (line: string) => splitArtists(line).filter((part) => part.role).map((part) => part.text);

/** How sure and how good an answer is. 0: it is a different song. */
function rate(song: Song, found: DeezerTrack): number {
  const wanted = namesIn(song.artist);
  const names = [found.artist, ...(found.contributors ?? [])].flatMap(({ name }) => namesIn(name));
  const guests = namesInTitle(found.title).flatMap(({ text }) => namesIn(text));
  if (![...names, ...guests].some((name) => wanted.some((other) => sameName(name, other)))) return 0;
  const version = versionName(song.title);
  const isSameVersion = version !== '' && version === versionName(found.title);
  if (isSameVersion && Math.abs(song.duration - found.duration) <= SAME_LENGTH) return RECORDING;
  const title = songTitle(song.title);
  if (!title || title !== songTitle(found.title)) return 0;
  // The artwork of the song itself is better than the one of a remix by somebody else or of a collection.
  const isPlain = versionName(found.title) === title;
  return 1 + (isSameVersion ? 4 : 0) + (isPlain ? 2 : 0) + (songTitle(found.album.title) === title ? 1 : 0);
}
const RECORDING = 10;

function resultOf(track: DeezerTrack, same: FoundSong['same']): FoundSong {
  const artists = track.contributors?.length ? track.contributors : [track.artist];
  return { same, album: track.album.title, cover: pictureIn(track.album.cover_xl), link: track.link, artists: artists.map(artistOf) };
}
const artistOf = ({ name, link, picture_xl }: DeezerArtist): FoundArtist => ({ name, link, picture: pictureIn(picture_xl) });

/** The best answer about this song. Null when no answer is sure. */
export function chooseSong(song: Song, answers: DeezerTrack[]): FoundSong | null {
  const [best] = answers.map((track) => ({ track, rating: rate(song, track) })).sort((a, b) => b.rating - a.rating);
  return best?.rating ? resultOf(best.track, best.rating === RECORDING ? 'recording' : 'song') : null;
}

/** The artist with this name. When more artists have the name, one of them must be much better known. */
export function chooseArtist(name: string, answers: DeezerArtist[]): FoundArtist | null {
  const [first, second] = answers.filter((a) => artistKey(a.name) === artistKey(name)).sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0));
  return first && (first.nb_fan ?? 0) >= 500 && (first.nb_fan ?? 0) > 20 * (second?.nb_fan ?? 0) ? artistOf(first) : null;
}

const query = (text: string) => encodeURIComponent(text);

/** First by the number of the recording, then by artist and title. */
export async function findSong(ask: Ask, song: Song): Promise<FoundSong | null> {
  if (song.isrc) {
    const track = (await ask(`/track/isrc:${song.isrc}`)) as DeezerTrack | { error: unknown };
    if ('title' in track && songTitle(track.title) === songTitle(song.title)) return resultOf(track, 'recording');
  }
  const artist = splitArtists(song.artist).find((part) => part.role)?.text;
  const title = song.title.replace(GUESTS, '').split(/\s*[([]/)[0].trim();
  if (!artist || !title) return null;
  const { data = [] } = (await ask(`/search?limit=15&q=${query(`${artist} ${title}`)}`)) as Answer<DeezerTrack>;
  return chooseSong(song, data);
}

export async function findArtist(ask: Ask, name: string): Promise<FoundArtist | null> {
  const { data = [] } = (await ask(`/search/artist?limit=10&q=${query(name)}`)) as Answer<DeezerArtist>;
  return chooseArtist(name, data);
}
