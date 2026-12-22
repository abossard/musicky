import { readPhaseOrder, savePhaseOrder } from '../../database/sqlite/queries/phase-order';
import {
  createDJSet, getDJSets, updateDJSet, deleteDJSet,
  getSetItems, addSongToSet, removeSongFromSet,
  searchMP3Cache,
  type MP3SearchResult,
} from '../../database/sqlite/queries/dj-sets';
import { searchTags } from '../../database/sqlite/queries/song-tags';
import {
  getAllPhaseOrders, appendToPhase, removeFromPhase,
  swapPositions, setPhaseOrderBulk,
} from '../../database/sqlite/queries/phase-song-order';

export async function onGetPhaseOrder(): Promise<string[]> {
  const rows = readPhaseOrder();
  return rows.map(r => r.phaseName);
}

export async function onSetPhaseOrder(phases: string[]): Promise<void> {
  savePhaseOrder(phases);
}

// Set management
export async function onGetSets(): Promise<{ id: number; name: string; description: string | null; updatedAt: string }[]> {
  return getDJSets().map(s => ({ id: s.id, name: s.name, description: s.description ?? null, updatedAt: s.updated_at }));
}

export async function onCreateSet(name: string): Promise<{ id: number; name: string }> {
  const set = createDJSet(name);
  return { id: set.id, name: set.name };
}

export async function onRenameSet(id: number, name: string): Promise<void> {
  updateDJSet(id, name);
}

export async function onDeleteSet(id: number): Promise<void> {
  deleteDJSet(id);
}

export async function onGetSetSongs(setId: number): Promise<string[]> {
  return getSetItems(setId).map(item => item.file_path);
}

export async function onAddToSet(setId: number, filePath: string): Promise<void> {
  const items = getSetItems(setId);
  const maxPos = items.length > 0 ? Math.max(...items.map(i => i.position)) + 1 : 0;
  addSongToSet(setId, filePath, maxPos);
}

export async function onRemoveFromSet(setId: number, filePath: string): Promise<void> {
  const items = getSetItems(setId);
  const item = items.find(i => i.file_path === filePath);
  if (item) removeSongFromSet(item.id);
}

// Song ordering within phases
export async function onGetAllPhaseOrders(): Promise<{ phaseName: string; filePath: string; position: number }[]> {
  return getAllPhaseOrders();
}

export async function onAppendToPhase(phaseName: string, filePath: string): Promise<void> {
  appendToPhase(phaseName, filePath);
}

export async function onRemoveFromPhaseOrder(phaseName: string, filePath: string): Promise<void> {
  removeFromPhase(phaseName, filePath);
}

export async function onSwapSongPositions(phaseName: string, filePathA: string, filePathB: string): Promise<void> {
  swapPositions(phaseName, filePathA, filePathB);
}

export async function onSetPhaseOrderBulk(phaseName: string, filePaths: string[]): Promise<void> {
  setPhaseOrderBulk(phaseName, filePaths);
}

// Unified search
export interface SearchAllResult {
  songs: { filePath: string; title: string; artist: string; bpm?: number; key?: string; year?: number }[];
  genres: { label: string; count: number }[];
  moods: { label: string; count: number }[];
}

export async function onSearchAll(query: string): Promise<SearchAllResult> {
  if (!query || query.length < 2) return { songs: [], genres: [], moods: [] };

  const songResults: MP3SearchResult[] = searchMP3Cache(query, 20);
  const tagResults = searchTags(query);

  return {
    songs: songResults.map(r => ({
      filePath: r.file_path,
      title: r.title || r.filename || '',
      artist: r.artist || '',
      bpm: r.bpm,
      key: r.camelot_key || r.key,
      year: r.year,
    })),
    genres: tagResults
      .filter(t => t.tag_category === 'genre')
      .map(t => ({ label: t.tag_label, count: t.count })),
    moods: tagResults
      .filter(t => t.tag_category === 'mood')
      .map(t => ({ label: t.tag_label, count: t.count })),
  };
}
