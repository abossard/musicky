import { fullName } from '../../../core/songs';
import type { Track } from '../../../core/types';

export interface Folder {
  name: string;
  tracks: number;
}

/** The folders of the library, the newest first: the names start with a date. */
export function foldersOf(tracks: Track[]): Folder[] {
  const counts = new Map<string, number>();
  for (const { folder } of tracks) counts.set(folder, (counts.get(folder) ?? 0) + 1);
  return [...counts].map(([name, n]) => ({ name, tracks: n })).sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }));
}

/** Tracks with the same song name, together. Songs with only one track are not in the result. */
export function sameSongs(tracks: Track[]): Track[][] {
  const songs = new Map<string, Track[]>();
  for (const track of tracks) {
    const name = fullName(track);
    songs.set(name, [...(songs.get(name) ?? []), track]);
  }
  songs.delete('');
  return [...songs.values()].filter((copies) => copies.length > 1).sort((a, b) => a[0].artist.localeCompare(b[0].artist));
}

export const songLine = (artist: string, title: string) => (artist ? `${artist} - ${title}` : title);

export const toggle = (scope: string[], folder: string) => (scope.includes(folder) ? scope.filter((name) => name !== folder) : [...scope, folder]);
