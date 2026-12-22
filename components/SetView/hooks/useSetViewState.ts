import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  onGetLibrarySongs, onGetSongTags, onGetAllTags, onGetSongConnections,
} from '../../Moodboard/MoodboardPage.telefunc';
import { onGetPhaseOrder, onSetPhaseOrder, onGetAllPhaseOrders, onAppendToPhase } from '../SetView.telefunc';
import { onImportHashtagsForSong } from '../../TagSync.telefunc';
import { standardToCamelot } from '../../../lib/camelot';
import type { SongCardData } from '../SongCard';

import { onGetSetSongs } from '../SetView.telefunc';

export interface PhaseColumns {
  byPhase: Map<string, SongCardData[]>;
  unassigned: SongCardData[];
}

/** Position map: phaseName -> filePath -> position */
type PositionMap = Map<string, Map<string, number>>;

export interface UseSetViewStateReturn {
  songs: SongCardData[];
  setSongs: React.Dispatch<React.SetStateAction<SongCardData[]>>;
  loading: boolean;
  allGenres: { label: string; count: number }[];
  allMoods: { label: string; count: number }[];
  phases: string[];
  phaseColumns: PhaseColumns;
  loadSongs: () => Promise<void>;
  addExplicitPhase: (name: string) => void;
  reorderPhases: (newOrder: string[]) => void;
  refreshTags: () => void;
  newImportedPhases: string[];
  clearNewImportedPhases: () => void;
  songPositions: PositionMap;
  setSongPositions: React.Dispatch<React.SetStateAction<PositionMap>>;
}

export function useSetViewState(activeSetId: number | null = null): UseSetViewStateReturn {
  const [songs, setSongs] = useState<SongCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [allGenres, setAllGenres] = useState<{ label: string; count: number }[]>([]);
  const [allMoods, setAllMoods] = useState<{ label: string; count: number }[]>([]);
  const [explicitPhases, setExplicitPhases] = useState<string[]>([]);
  const [savedPhaseOrder, setSavedPhaseOrder] = useState<string[]>([]);
  const [newImportedPhases, setNewImportedPhases] = useState<string[]>([]);
  const [songPositions, setSongPositions] = useState<PositionMap>(new Map());

  const addExplicitPhase = useCallback((name: string) => {
    setExplicitPhases(prev => prev.includes(name) ? prev : [...prev, name]);
  }, []);

  const loadSongs = useCallback(async () => {
    setLoading(true);
    try {
      const [libSongs, phaseOrder, allPositions] = await Promise.all([
        onGetLibrarySongs(),
        onGetPhaseOrder(),
        onGetAllPhaseOrders(),
      ]);

      // Build position map
      const posMap: PositionMap = new Map();
      for (const row of allPositions) {
        let phaseMap = posMap.get(row.phaseName);
        if (!phaseMap) { phaseMap = new Map(); posMap.set(row.phaseName, phaseMap); }
        phaseMap.set(row.filePath, row.position);
      }
      setSavedPhaseOrder(phaseOrder);

      // If a set is active, only include songs in that set
      let filteredLibSongs = libSongs;
      if (activeSetId) {
        const setPaths = new Set(await onGetSetSongs(activeSetId));
        filteredLibSongs = libSongs.filter((s: any) => setPaths.has(s.filePath));
      }

      const allSongData: SongCardData[] = await Promise.all(
        filteredLibSongs.map(async (s: any) => {
          const tags = await onGetSongTags(s.filePath);
          const phaseTag = tags.find((t: any) => t.category === 'phase');
          const earliestTag = tags.length > 0
            ? tags.reduce((oldest: any, t: any) => (!oldest.createdAt || (t.createdAt && t.createdAt < oldest.createdAt)) ? t : oldest)
            : null;
          return {
            filePath: s.filePath,
            title: s.title || s.filename || 'Unknown',
            artist: s.artist || 'Unknown',
            artworkUrl: `/artwork/${encodeURIComponent(s.filePath)}`,
            camelotKey: s.camelotKey || (s.key ? standardToCamelot(s.key) : undefined) || undefined,
            bpm: s.bpm,
            energyLevel: s.energyLevel,
            genres: tags.filter((t: any) => t.category === 'genre').map((t: any) => t.label),
            moods: tags.filter((t: any) => t.category === 'mood').map((t: any) => t.label),
            phase: phaseTag?.label,
            dateAdded: phaseTag?.createdAt || earliestTag?.createdAt || s.indexedAt,
            year: s.year,
          };
        })
      );

      // Auto-import hashtags for songs that have no tags in the database
      const untagged = allSongData.filter(
        s => s.genres.length === 0 && s.moods.length === 0 && !s.phase
      );
      if (untagged.length > 0) {
        const importResults = await Promise.all(
          untagged.map(s =>
            onImportHashtagsForSong(s.filePath).catch(() => null)
          )
        );
        const imported = importResults.some(r => r !== null);
        if (imported) {
          const discoveredPhases = new Set<string>();
          for (const song of untagged) {
            const tags = await onGetSongTags(song.filePath);
            song.genres = tags.filter((t: any) => t.category === 'genre').map((t: any) => t.label);
            song.moods = tags.filter((t: any) => t.category === 'mood').map((t: any) => t.label);
            const phaseTag = tags.find((t: any) => t.category === 'phase');
            song.phase = phaseTag?.label;
            if (phaseTag) discoveredPhases.add(phaseTag.label);
          }
          // Report phases not already in use (compare against ALL songs' phases, not just saved order)
          const existingPhases = new Set<string>();
          for (const s of allSongData) {
            if (s.phase) existingPhases.add(s.phase);
          }
          for (const ep of explicitPhases) existingPhases.add(ep);
          for (const sp of savedPhaseOrder) { if (sp !== '__unassigned__') existingPhases.add(sp); }
          const newPhases = [...discoveredPhases].filter(p => !existingPhases.has(p));
          if (newPhases.length > 0) {
            setNewImportedPhases(newPhases);
          }
        }
      }

      // Auto-assign positions for songs that have a phase but no position yet
      const songsNeedingPosition: { filePath: string; phase: string }[] = [];
      for (const song of allSongData) {
        if (song.phase) {
          const phaseMap = posMap.get(song.phase);
          if (!phaseMap || !phaseMap.has(song.filePath)) {
            songsNeedingPosition.push({ filePath: song.filePath, phase: song.phase });
          }
        }
      }
      if (songsNeedingPosition.length > 0) {
        await Promise.all(
          songsNeedingPosition.map(s => onAppendToPhase(s.phase, s.filePath))
        );
        // Reload positions after appending
        const updatedPositions = await onGetAllPhaseOrders();
        posMap.clear();
        for (const row of updatedPositions) {
          let phaseMap = posMap.get(row.phaseName);
          if (!phaseMap) { phaseMap = new Map(); posMap.set(row.phaseName, phaseMap); }
          phaseMap.set(row.filePath, row.position);
        }
      }
      setSongPositions(posMap);

      // Load connection counts for all songs
      const connCounts = await Promise.all(
        allSongData.map(s => onGetSongConnections(s.filePath).then(c => c.length).catch(() => 0))
      );
      allSongData.forEach((s, i) => { s.connectionCount = connCounts[i]; });

      setSongs(allSongData);
    } catch (e) {
      console.error('Failed to load songs:', e);
    } finally {
      setLoading(false);
    }
  }, [activeSetId]);

  useEffect(() => { loadSongs(); }, [loadSongs]);

  const refreshTags = useCallback(() => {
    onGetAllTags('genre').then(tags => setAllGenres(tags.map((t: any) => ({ label: t.label, count: t.count }))));
    onGetAllTags('mood').then(tags => setAllMoods(tags.map((t: any) => ({ label: t.label, count: t.count }))));
  }, []);

  useEffect(() => {
    refreshTags();
  }, [refreshTags]);

  const reorderPhases = useCallback((newOrder: string[]) => {
    setSavedPhaseOrder(newOrder);
    onSetPhaseOrder(newOrder);
  }, []);

  const { phaseColumns, phases } = useMemo(() => {
    const phaseSet = new Set<string>();
    const byPhase = new Map<string, SongCardData[]>();
    const unassigned: SongCardData[] = [];

    for (const ep of explicitPhases) {
      phaseSet.add(ep);
    }

    for (const song of songs) {
      if (song.phase) {
        phaseSet.add(song.phase);
        const arr = byPhase.get(song.phase) || [];
        arr.push(song);
        byPhase.set(song.phase, arr);
      } else {
        unassigned.push(song);
      }
    }

    // Sort songs within each phase by their position
    for (const [phase, phaseSongs] of byPhase) {
      const posMap = songPositions.get(phase);
      if (posMap) {
        phaseSongs.sort((a, b) => {
          const posA = posMap.get(a.filePath) ?? Infinity;
          const posB = posMap.get(b.filePath) ?? Infinity;
          return posA - posB;
        });
      }
    }

    // Sort phases: use saved order, then alphabetical for any new phases
    // Include __unassigned__ so its position is also sortable
    const allPhases = [...phaseSet];
    const orderMap = new Map(savedPhaseOrder.map((p, i) => [p, i]));
    allPhases.sort((a, b) => {
      const aIdx = orderMap.get(a);
      const bIdx = orderMap.get(b);
      if (aIdx !== undefined && bIdx !== undefined) return aIdx - bIdx;
      if (aIdx !== undefined) return -1;
      if (bIdx !== undefined) return 1;
      return a.localeCompare(b);
    });

    // Insert __unassigned__ at its saved position, or at the end
    const unassignedIdx = orderMap.get('__unassigned__');
    const phasesWithUnassigned = [...allPhases];
    if (unassignedIdx !== undefined) {
      // Find correct insertion point based on relative order
      let insertAt = phasesWithUnassigned.length;
      for (let i = 0; i < phasesWithUnassigned.length; i++) {
        const phaseIdx = orderMap.get(phasesWithUnassigned[i]);
        if (phaseIdx !== undefined && phaseIdx > unassignedIdx) {
          insertAt = i;
          break;
        }
      }
      phasesWithUnassigned.splice(insertAt, 0, '__unassigned__');
    } else {
      phasesWithUnassigned.push('__unassigned__');
    }

    return {
      phases: phasesWithUnassigned,
      phaseColumns: { byPhase, unassigned },
    };
  }, [songs, explicitPhases, savedPhaseOrder, songPositions]);

  const clearNewImportedPhases = useCallback(() => setNewImportedPhases([]), []);

  return { songs, setSongs, loading, allGenres, allMoods, phases, phaseColumns, loadSongs, addExplicitPhase, reorderPhases, refreshTags, newImportedPhases, clearNewImportedPhases, songPositions, setSongPositions };
}
