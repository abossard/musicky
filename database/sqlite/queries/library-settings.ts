import { db } from '../db.js';
import {
  setBaseFolder,
  getBaseFolder,
  setPhases,
  getPhases,
  setKeepPlayHead,
  getKeepPlayHead,
  setSortField,
  getSortField,
  setSortDirection,
  getSortDirection,
  setGenreFilter,
  getGenreFilter,
  setMoodFilter,
  getMoodFilter,
  setPreviewStartOffset,
  getPreviewStartOffset,
} from '../schema/library-settings.js';
import { type SetPhase, migratePhases, stringToSetPhase } from '../../../lib/set-phase.js';

const DEFAULT_PHASES: SetPhase[] = ['starter', 'buildup', 'peak', 'release', 'feature'].map(stringToSetPhase);

export function saveBaseFolder(folder: string): void {
  const stmt = db().prepare(setBaseFolder);
  stmt.run(folder);
}

export function readBaseFolder(): string | null {
  const stmt = db().prepare(getBaseFolder);
  const row = stmt.get() as any;
  return row ? (row.base_folder as string | null) : null;
}

export function savePhases(phases: SetPhase[]): void {
  const stmt = db().prepare(setPhases);
  stmt.run(JSON.stringify(phases));
}

export function readPhases(): SetPhase[] {
  const stmt = db().prepare(getPhases);
  const row = stmt.get() as any;
  if (!row || row.phases == null) {
    return DEFAULT_PHASES;
  }
  try {
    const parsed = JSON.parse(row.phases);
    const result = migratePhases(parsed);
    return result.length > 0 ? result : DEFAULT_PHASES;
  } catch {
    return DEFAULT_PHASES;
  }
}

/** Helper: read phases as plain name strings (for callers that only need names) */
export function readPhaseNames(): string[] {
  return readPhases().map(p => p.name);
}

export function saveKeepPlayHead(enabled: boolean): void {
  const stmt = db().prepare(setKeepPlayHead);
  stmt.run(enabled ? 1 : 0);
}

export function readKeepPlayHead(): boolean {
  const stmt = db().prepare(getKeepPlayHead);
  const row = stmt.get() as any;
  return row ? Boolean(row.keep_play_head) : false;
}

export type SortField = 'date_added' | 'song_name' | 'release_date';
export type SortDirection = 'asc' | 'desc';

export function saveSortState(field: SortField, direction: SortDirection): void {
  db().prepare(setSortField).run(field);
  db().prepare(setSortDirection).run(direction);
}

export function readSortState(): { field: SortField; direction: SortDirection } {
  const fieldRow = db().prepare(getSortField).get() as any;
  const dirRow = db().prepare(getSortDirection).get() as any;
  return {
    field: (fieldRow?.sort_field as SortField) || 'date_added',
    direction: (dirRow?.sort_direction as SortDirection) || 'desc',
  };
}

export function saveGenreFilter(genres: string[]): void {
  db().prepare(setGenreFilter).run(JSON.stringify(genres));
}

export function readGenreFilter(): string[] {
  const row = db().prepare(getGenreFilter).get() as any;
  if (!row?.genre_filter) return [];
  try { return JSON.parse(row.genre_filter); } catch { return []; }
}

export function saveMoodFilter(moods: string[]): void {
  db().prepare(setMoodFilter).run(JSON.stringify(moods));
}

export function readMoodFilter(): string[] {
  const row = db().prepare(getMoodFilter).get() as any;
  if (!row?.mood_filter) return [];
  try { return JSON.parse(row.mood_filter); } catch { return []; }
}

export function savePreviewStartOffset(seconds: number): void {
  db().prepare(setPreviewStartOffset).run(seconds);
}

export function readPreviewStartOffset(): number {
  const row = db().prepare(getPreviewStartOffset).get() as any;
  return row?.preview_start_offset ?? 25;
}
