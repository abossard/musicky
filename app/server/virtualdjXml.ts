/**
 * Calculations on the text of the VirtualDJ files. This is the only file that knows their form. A change touches only the text of one song,
 * so all other bytes stay as VirtualDJ wrote them.
 */
import { fromHashtag } from './mp3';

export interface Cue {
  name: string;
  /** Seconds from the start of the file. */
  time: number;
  /** Red, green and blue as one number. */
  color: number;
}

export interface SongCue extends Cue {
  number: number | null;
}

export interface BeatGrid {
  /** Seconds between two beats. */
  period: number;
  /** The time of a beat that is a bar 1. It can be in the middle of the song. */
  phase: number;
}

/** A song element in database.xml: the path as VirtualDJ wrote it, and its place in the text. */
export interface SongPlace {
  path: string;
  from: number;
  to: number;
}

/** What VirtualDJ knows about a song. */
export interface SongFacts {
  /** The key that VirtualDJ measured, or the one from the file tag, as VirtualDJ writes it, such as "F#m". */
  key: string | null;
  /** The hot cues in the order of the file. A cue without a position is an empty pad. */
  cues: SongCue[];
  /** Null when VirtualDJ did not analyse the song, or when its beat grid follows a tempo that changes. */
  grid: BeatGrid | null;
  /** The hashtags that the person wrote in the fields User1 and User2, as tags. */
  words: string[];
  /** 1 to 5. */
  stars?: number;
  /** 1 or more. */
  plays?: number;
}

type Known = Pick<Cue, 'name' | 'time'>;

export interface SongChange {
  /** Bytes. VirtualDJ finds a moved file by its name and its size. */
  size?: number;
  /** `ours` are the cues that Musicky wrote before: only these go away. */
  cues?: { wanted: Cue[]; ours: Known[] };
  /** Only for a song that has a beat grid. */
  grid?: BeatGrid;
}

export interface NewSong {
  path: string;
  artist: string;
  title: string;
  /** Seconds. */
  duration: number;
  /** Bytes. */
  size: number;
}

/** A song without its end is not a song: VirtualDJ still writes the file. */
export function findSongs(database: string): SongPlace[] {
  const start = new RegExp(`<Song${ATTRIBUTES}(/?)>`, 'g');
  const songs: SongPlace[] = [];
  for (let m = start.exec(database); m; m = start.exec(database)) {
    if (!m[2]) {
      const end = database.indexOf('</Song>', start.lastIndex);
      if (end < 0) break;
      start.lastIndex = end + '</Song>'.length;
    }
    songs.push({ path: attribute(m[1], 'FilePath') ?? '', from: m.index, to: start.lastIndex });
  }
  return songs;
}

export function factsOf(song: string): SongFacts {
  const scan = child(song, 'Scan');
  const [period, phase] = ['Bpm', 'Phase'].map((name) => Number(attribute(scan, name) ?? NaN));
  const isSteady = period > 0 && Number.isFinite(phase) && attribute(scan, 'BeatGrid') == null;
  const tags = child(song, 'Tags');
  return {
    key: attribute(scan, 'Key') ?? attribute(tags, 'Key'),
    cues: cuesOf(song),
    grid: isSteady ? { period, phase } : null,
    words: wordsIn(`${attribute(tags, 'User1') ?? ''} ${attribute(tags, 'User2') ?? ''}`),
    stars: countIn(attribute(tags, 'Stars'), 5),
    plays: countIn(attribute(child(song, 'Infos'), 'PlayCount')),
  };
}

/** The text of a song with a change. The same text comes back when the song is so already. */
export function changeSong(song: string, { size, cues, grid }: SongChange): string {
  let next = cues ? withCues(song, cues.wanted, cues.ours) : song;
  if (size != null) next = next.replace(/(\sFileSize=")\d*"/, `$1${size}"`);
  return grid ? withGrid(next, grid) : next;
}

/** A song that VirtualDJ does not know yet. VirtualDJ adds the beats and the other tags when it reads the file. */
export function newSong({ path, artist, title, duration, size }: NewSong, seconds: number): string {
  return [
    `<Song FilePath="${encode(path)}" FileSize="${size}">`,
    `  <Tags Author="${encode(artist)}" Title="${encode(title)}" Flag="2" />`,
    `  <Infos SongLength="${decimal(duration)}" LastModified="${seconds}" FirstSeen="${seconds}" />`,
    ' </Song>',
  ].join('\r\n');
}

/** The database with new text for some songs, and with more songs at the end. */
export function replaceSongs(database: string, changes: { place: SongPlace; text: string }[], added: string[]): string {
  const parts: string[] = [];
  let at = 0;
  for (const { place, text } of changes.toSorted((a, b) => a.place.from - b.place.from)) {
    parts.push(database.slice(at, place.from), text);
    at = place.to;
  }
  const end = database.lastIndexOf('</VirtualDJ_Database>');
  parts.push(database.slice(at, end), ...added.map((text) => ` ${text}\r\n`), database.slice(end));
  return parts.join('');
}

/** A list of VirtualDJ. Each song shows the same data as in the collection. */
export function listOf(songs: string[]): string {
  const rows = songs.map((song, i) => {
    const tags = child(song, 'Tags');
    const scan = child(song, 'Scan');
    const beat = Number(attribute(scan, 'Bpm'));
    const values = {
      path: rawAttribute(song, 'FilePath'),
      size: rawAttribute(song, 'FileSize'),
      songlength: Number(attribute(child(song, 'Infos'), 'SongLength') ?? 0).toFixed(1),
      bpm: beat ? (60 / beat).toFixed(3) : undefined,
      key: rawAttribute(scan, 'Key') ?? rawAttribute(tags, 'Key'),
      artist: rawAttribute(tags, 'Author'),
      title: rawAttribute(tags, 'Title'),
      remix: rawAttribute(tags, 'Remix'),
      idx: String(i),
    };
    const text = Object.entries(values).flatMap(([name, value]) => (value == null ? [] : `${name}="${value}"`));
    return `\t<song ${text.join(' ')} />\r\n`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\r\n<VirtualFolder noDuplicates="no">\r\n${rows.join('')}</VirtualFolder>\r\n`;
}

export const pathsInList = (list: string) => [...list.matchAll(new RegExp(`<song${ATTRIBUTES}/>`, 'g'))].map(([, song]) => attribute(song, 'path') ?? '');

// ---- Elements ----

const ATTRIBUTES = String.raw`((?:\s+\w+="[^"]*")*)\s*`;
const POI = new RegExp(`<Poi${ATTRIBUTES}/>`, 'g');
/** VirtualDJ rounds the positions when it writes them again. */
const SAME_PLACE = 0.005;

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const MARKS = Object.fromEntries(Object.entries(ENTITIES).map(([entity, mark]) => [mark, entity]));

const decode = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (e) => ENTITIES[e.toLowerCase()] ?? String.fromCodePoint(Number(e.slice(2, -1).replace(/^x/i, '0x'))));
// eslint-disable-next-line no-control-regex
const encode = (text: string) => text.replace(/[\0-\x1f]/g, ' ').replace(/[&<>"']/g, (mark) => MARKS[mark]);

/** VirtualDJ writes six digits, and of the zeros at the end only one: "0.476190" and "0.50". */
const decimal = (seconds: number) => seconds.toFixed(6).replace(/0+$/, '0');

const rawAttribute = (element: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(element)?.[1];
const attribute = (element: string, name: string) => {
  const raw = rawAttribute(element, name);
  return raw == null ? null : decode(raw);
};
const child = (song: string, name: string) => new RegExp(`<${name}${ATTRIBUTES}/?>`).exec(song)?.[0] ?? '';

/** VirtualDJ users also write other text in these fields. Only a hashtag is a word. */
const wordsIn = (text: string) => [...new Set(text.split(/\s+/).flatMap((word) => (word.startsWith('#') ? fromHashtag(word).trim() || [] : [])))];

/** A whole number from 1, or nothing. */
const countIn = (text: string | null, most = Infinity) => {
  const count = Number(text);
  return Number.isInteger(count) && count >= 1 && count <= most ? count : undefined;
};

const numberOf = (poi: string) => {
  const number = attribute(poi, 'Num');
  return number == null ? null : Number(number);
};

function cuesOf(song: string): SongCue[] {
  return [...song.matchAll(POI)]
    .filter(([poi]) => attribute(poi, 'Type') === 'cue' && attribute(poi, 'Pos') != null)
    .map(([poi]) => ({ name: attribute(poi, 'Name') ?? '', time: Number(attribute(poi, 'Pos')), number: numberOf(poi), color: Number(attribute(poi, 'Color')) & 0xffffff }));
}

const isSame = (a: Known, b: Known) => a.name === b.name && Math.abs(a.time - b.time) <= SAME_PLACE;

function withCues(song: string, wanted: Cue[], ours: Known[]): string {
  const cues = cuesOf(song);
  const isOurs = (cue: Known) => ours.some((known) => isSame(known, cue));
  const old = cues.filter(isOurs);
  if (old.length === wanted.length && wanted.every((cue) => old.some((o) => isSame(o, cue)))) return song;

  const open = song.endsWith('/>') ? `${song.slice(0, -2).trimEnd()}>\r\n </Song>` : song;
  const clean = open.replace(new RegExp(`[ \\t]*<Poi${ATTRIBUTES}/>\\r?\\n?`, 'g'), (line) => (cuesOf(line).some(isOurs) ? '' : line));
  const last = Math.max(0, ...[...clean.matchAll(POI)].map(([poi]) => numberOf(poi) ?? 0));
  const lines = wanted.map(
    (cue, i) => `  <Poi Name="${encode(cue.name)}" Pos="${decimal(cue.time)}" Num="${last + i + 1}" Color="${0xff000000 + cue.color}" Type="cue" />\r\n`,
  );
  const at = placeForCues(clean);
  return clean.slice(0, at) + lines.join('') + clean.slice(at);
}

/** After the last cue, else before the other marks, else at the end of the song. */
function placeForCues(song: string): number {
  const lines = [...song.matchAll(/^[ \t]*<(\w+)[^\n]*\n/gm)];
  const lastCue = lines.findLast(([line, name]) => name === 'Poi' && attribute(line, 'Type') === 'cue');
  if (lastCue) return lastCue.index + lastCue[0].length;
  return lines.find(([, name]) => ['Poi', 'Link', 'CustomMix'].includes(name))?.index ?? song.lastIndexOf('\n') + 1;
}

const setAttribute = (element: string, name: string, value: string) =>
  rawAttribute(element, name) == null ? element.replace(/^<\w+/, `$& ${name}="${value}"`) : element.replace(new RegExp(`(\\s${name}=")[^"]*"`), `$1${value}"`);

/** VirtualDJ writes the beat grid two times: in the result of its analysis, and as a mark in the song. */
function withGrid(song: string, { period, phase }: BeatGrid): string {
  const { grid } = factsOf(song);
  if (!grid || (decimal(grid.period) === decimal(period) && decimal(grid.phase) === decimal(phase))) return song;
  return song
    .replace(child(song, 'Scan'), (scan) => setAttribute(setAttribute(scan, 'Bpm', decimal(period)), 'Phase', decimal(phase)))
    .replace(POI, (poi) => (attribute(poi, 'Type') === 'beatgrid' ? setAttribute(poi, 'Pos', decimal(phase)) : poi));
}
