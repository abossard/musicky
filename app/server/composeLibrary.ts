import { dirname } from 'node:path';
import { toCamelot } from '../core/key';
import type { Library, Track, TrackId } from '../core/types';
import { gridOfVirtualDj } from './grids';
import type { TrackRow } from './trackImport';
import type { VirtualDjSong } from './virtualdj';

/** What the sources outside of the track files say. */
export interface Surroundings {
  /** The short name of each folder, by path. */
  folders: Record<string, string>;
  map: { tracks: Record<TrackId, [x: number, y: number, ...rest: unknown[]]> };
  /** Number of answers of the person. */
  answers: Map<TrackId, number>;
  /** The tracks that each Candidate analysed. */
  candidates: Map<string, Set<TrackId>>;
  /** The tracks with an old analysis that has errors. */
  old: Set<TrackId>;
  secondsForTrack: number | null;
  songs: Map<TrackId, VirtualDjSong>;
}

export interface KnownFile {
  path: string;
  row: TrackRow;
  missing: boolean;
  inCloud: boolean;
  wave?: string;
}

export function composeLibrary(files: KnownFile[], around: Surroundings): Omit<Library, 'version'> {
  const tracks = files.map(({ path, row, missing, inCloud, wave }): Track => {
    const song = around.songs.get(row.id);
    const [x, y] = around.map.tracks[row.id] ?? [null, null];
    return {
      ...row,
      // The sound of the last import is no proof for a file that Musicky cannot read now.
      sound: missing || inCloud ? undefined : row.sound,
      key: row.key ?? toCamelot(song?.key),
      folder: around.folders[dirname(path)],
      x,
      y,
      answers: around.answers.get(row.id) ?? 0,
      cues: song?.cues.length ?? 0,
      inVirtualDj: song != null,
      virtualDjGrid: song?.grid ? gridOfVirtualDj(song.grid) : undefined,
      virtualDj: song && writtenIn(song),
      wave,
      sources: [...around.candidates.keys()].filter((name) => around.candidates.get(name)!.has(row.id)),
      missing,
      old: around.old.has(row.id) || undefined,
    };
  });
  const count = (has: (track: Track) => boolean) => tracks.filter(has).length;
  return {
    tracks,
    secondsForTrack: around.secondsForTrack,
    coverage: {
      tracks: tracks.length,
      missing: count((t) => t.missing),
      candidates: Object.fromEntries([...around.candidates.keys()].map((name) => [name, count((t) => t.sources.includes(name))])),
      withKey: count((t) => t.key != null),
      withEnergy: count((t) => t.energy != null),
      inVirtualDj: count((t) => t.inVirtualDj),
      withAnswers: count((t) => t.answers > 0),
      withWave: count((t) => t.wave != null),
    },
  };
}

function writtenIn({ words, stars, plays }: VirtualDjSong): Track['virtualDj'] {
  return words.length || stars || plays ? { words, stars, plays } : undefined;
}

/** The last parts of a path, or the whole path when it has no more parts. */
function lastParts(folder: string, count: number): string {
  const parts = folder.split('/').filter(Boolean);
  return parts.length > count ? parts.slice(-count).join('/') : folder;
}

/**
 * A short name for each folder: the last part of its path, with more of the path only when the name is in use.
 * A folder keeps its name for ever, because the sessions store the names.
 */
export function nameFolders(folders: string[], known: Record<string, string>): Record<string, string> {
  const names = { ...known };
  let open = [...new Set(folders)].filter((folder) => !(folder in names));
  for (let count = 1; open.length; count++) {
    const wanted = [...open.map((folder) => lastParts(folder, count)), ...Object.values(names)];
    for (const folder of open) {
      const name = lastParts(folder, count);
      if (wanted.filter((other) => other === name).length === 1) names[folder] = name;
    }
    open = open.filter((folder) => !(folder in names));
  }
  return names;
}
