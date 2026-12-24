import { identityOf } from '../../../core/songs';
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

/** The files that are copies of one track, together. A track with one file is not in the result. */
export function duplicatesOf(tracks: Track[]): Track[][] {
  const copies = [...Map.groupBy(tracks, identityOf).values()];
  return copies.filter((files) => files.length > 1).sort((a, b) => a[0].artist.localeCompare(b[0].artist));
}

export const songLine = (artist: string, title: string) => (artist ? `${artist} - ${title}` : title);

export const toggle = (scope: string[], folder: string) => (scope.includes(folder) ? scope.filter((name) => name !== folder) : [...scope, folder]);
