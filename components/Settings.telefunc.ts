import {
  saveKeepPlayHead, readKeepPlayHead,
  saveSortState, readSortState, type SortField, type SortDirection,
  saveGenreFilter, readGenreFilter,
  saveMoodFilter, readMoodFilter,
  savePreviewStartOffset, readPreviewStartOffset,
} from '../database/sqlite/queries/library-settings';

export async function onGetKeepPlayHead(): Promise<boolean> {
  return readKeepPlayHead();
}

export async function onSetKeepPlayHead(enabled: boolean): Promise<void> {
  saveKeepPlayHead(enabled);
}

export async function onGetSortState(): Promise<{ field: SortField; direction: SortDirection }> {
  return readSortState();
}

export async function onSetSortState(field: SortField, direction: SortDirection): Promise<void> {
  saveSortState(field, direction);
}

export async function onGetGenreFilter(): Promise<string[]> {
  return readGenreFilter();
}

export async function onSetGenreFilter(genres: string[]): Promise<void> {
  saveGenreFilter(genres);
}

export async function onGetMoodFilter(): Promise<string[]> {
  return readMoodFilter();
}

export async function onSetMoodFilter(moods: string[]): Promise<void> {
  saveMoodFilter(moods);
}

export async function onGetPreviewStartOffset(): Promise<number> {
  return readPreviewStartOffset();
}

export async function onSetPreviewStartOffset(seconds: number): Promise<void> {
  savePreviewStartOffset(seconds);
}
