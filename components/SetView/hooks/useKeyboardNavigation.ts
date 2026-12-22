import { useState, useReducer, useEffect, useMemo, useRef } from 'react';
import type { SongCardData } from '../SongCard';
import type { AudioQueueState, AudioQueueActions } from '../../../hooks/useAudioQueue';
import {
  navigationReducer,
  getSelectedSongs,
  type NavigationState,
  type NavigationAction,
} from './useNavigationReducer';

export interface ColumnData {
  phase: string;
  songs: SongCardData[];
}

export interface UseKeyboardNavigationParams {
  columnData: ColumnData[];
  handleDrop: (filePath: string, targetPhase: string) => Promise<void>;
  handlePlay: (filePath: string) => void;
  handleBulkToggleTagRef: React.MutableRefObject<((label: string, category: string) => Promise<void>) | undefined>;
  audioQueue: AudioQueueState & AudioQueueActions;
  allGenres: { label: string; count: number }[];
  allMoods: { label: string; count: number }[];
  onToggleHelp: () => void;
  onToggleLibrary: () => void;
  onToggleConnect: () => void;
  onOpenSearch: () => void;
  onOpenImport?: () => void;
  onOpenSwitcher?: () => void;
  onNewGenre?: () => void;
  onNewMood?: () => void;
  connectAnchor: string | null;
  onConnectSong: (targetPath: string) => void;
  onReorderSong?: (phase: string, filePath: string, direction: 'up' | 'down') => void;
  onMoveSongToPhase?: (filePath: string, targetPhase: string) => Promise<void>;
}

export interface UseKeyboardNavigationReturn {
  navState: NavigationState;
  dispatch: React.Dispatch<NavigationAction>;
  selectedSongs: ReadonlySet<string>;
  selectedSong: string | null;
  setSelectedSong: React.Dispatch<React.SetStateAction<string | null>>;
  focusedSong: string | null;
}

export function useKeyboardNavigation(params: UseKeyboardNavigationParams): UseKeyboardNavigationReturn {
  const [navState, dispatch] = useReducer(navigationReducer, { mode: 'idle' } as NavigationState);
  const [selectedSong, setSelectedSong] = useState<string | null>(null);

  const currentColumn = navState.mode === 'idle' ? 0 : navState.column;
  const currentIndex = navState.mode === 'idle' ? 0 : navState.index;
  const selectedSongs = getSelectedSongs(navState);

  const paramsRef = useRef(params);
  paramsRef.current = params;

  const { columnData } = params;

  const focusedSong = useMemo(() => {
    if (navState.mode === 'idle') return null;
    const col = columnData[currentColumn];
    return col?.songs[currentIndex]?.filePath ?? null;
  }, [columnData, currentColumn, currentIndex, navState.mode]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const p = paramsRef.current;

      // Cmd/Ctrl+Arrow: reorder songs within phase or move to adjacent phase
      if (e.metaKey || e.ctrlKey) {
        if (e.altKey) return; // don't conflict with alt+arrow
        switch (e.key) {
          case 'ArrowUp':
          case 'ArrowDown': {
            e.preventDefault();
            if (navState.mode === 'idle') return;
            const col = columnData[currentColumn];
            if (!col) return;
            const song = col.songs[currentIndex];
            if (!song) return;
            const direction = e.key === 'ArrowUp' ? 'up' : 'down';
            p.onReorderSong?.(col.phase, song.filePath, direction);
            // Move cursor to follow the song
            const newIdx = direction === 'up'
              ? Math.max(0, currentIndex - 1)
              : Math.min(col.songs.length - 1, currentIndex + 1);
            dispatch({ type: 'UPDATE_POSITION', column: currentColumn, index: newIdx });
            return;
          }
          case 'ArrowLeft':
          case 'ArrowRight': {
            e.preventDefault();
            if (navState.mode === 'idle') return;
            const delta = e.key === 'ArrowRight' ? 1 : -1;
            const newCol = Math.max(0, Math.min(currentColumn + delta, columnData.length - 1));
            if (newCol === currentColumn) return;
            const targetPhase = columnData[newCol].phase;
            // Move selected songs or focused song
            const toMove = selectedSongs.size > 0 ? selectedSongs : (focusedSong ? new Set([focusedSong]) : new Set<string>());
            for (const fp of toMove) {
              p.onMoveSongToPhase?.(fp, targetPhase === '__unassigned__' ? '__unassigned__' : targetPhase);
            }
            const col = columnData[newCol];
            const idx = Math.min(currentIndex, Math.max((col?.songs.length ?? 1) - 1, 0));
            dispatch({ type: 'FOCUS', column: newCol, index: idx });
            return;
          }
        }
      }

      // Alt+Arrow: audio playback controls
      if (e.altKey) {
        switch (e.key) {
          case 'ArrowUp':
            e.preventDefault();
            p.audioQueue.setVolume(Math.min(1, p.audioQueue.volume + 0.1));
            return;
          case 'ArrowDown':
            e.preventDefault();
            p.audioQueue.setVolume(Math.max(0, p.audioQueue.volume - 0.1));
            return;
          case 'ArrowLeft': {
            e.preventDefault();
            const audio = document.querySelector('audio');
            if (audio) audio.currentTime = Math.max(0, audio.currentTime - 5);
            return;
          }
          case 'ArrowRight': {
            e.preventDefault();
            const audio = document.querySelector('audio');
            if (audio) audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
            return;
          }
        }
      }

      // Number keys 1-9: toggle genre (plain) or mood (shift)
      const digitMatch = e.code?.match(/^Digit([1-9])$/);
      if (digitMatch && (selectedSongs.size > 0 || focusedSong)) {
        e.preventDefault();
        const idx = parseInt(digitMatch[1]) - 1;
        if (e.shiftKey) {
          if (idx < p.allMoods.length) {
            p.handleBulkToggleTagRef.current?.(p.allMoods[idx].label, 'mood');
          }
        } else {
          if (idx < p.allGenres.length) {
            p.handleBulkToggleTagRef.current?.(p.allGenres[idx].label, 'genre');
          }
        }
        return;
      }

      switch (e.key) {
        // ↑/↓: Move cursor. Shift+↑/↓: start/extend selection.
        case 'ArrowDown': {
          e.preventDefault();
          const col = columnData[currentColumn];
          if (!col || col.songs.length === 0) return;
          const newIdx = navState.mode === 'idle' ? 0 : Math.min(currentIndex + 1, col.songs.length - 1);
          const fp = col.songs[newIdx]?.filePath;
          if (!fp) return;
          if (e.shiftKey) {
            // Also select the current song if this is the first shift-select
            const currentFp = col.songs[currentIndex]?.filePath;
            if (currentFp && !selectedSongs.has(currentFp)) {
              dispatch({ type: 'EXTEND_SELECT', filePath: currentFp, column: currentColumn, index: currentIndex });
            }
            dispatch({ type: 'EXTEND_SELECT', filePath: fp, column: currentColumn, index: newIdx });
            setSelectedSong(fp);
          } else {
            dispatch({ type: 'FOCUS', column: currentColumn, index: newIdx });
          }
          break;
        }
        case 'ArrowUp': {
          e.preventDefault();
          const col = columnData[currentColumn];
          if (!col || col.songs.length === 0) return;
          const newIdx = navState.mode === 'idle' ? 0 : Math.max(currentIndex - 1, 0);
          const fp = col.songs[newIdx]?.filePath;
          if (!fp) return;
          if (e.shiftKey) {
            const currentFp = col.songs[currentIndex]?.filePath;
            if (currentFp && !selectedSongs.has(currentFp)) {
              dispatch({ type: 'EXTEND_SELECT', filePath: currentFp, column: currentColumn, index: currentIndex });
            }
            dispatch({ type: 'EXTEND_SELECT', filePath: fp, column: currentColumn, index: newIdx });
            setSelectedSong(fp);
          } else {
            dispatch({ type: 'FOCUS', column: currentColumn, index: newIdx });
          }
          break;
        }

        // ←/→: Move cursor to adjacent column. If songs selected, move them too.
        case 'ArrowLeft':
        case 'ArrowRight': {
          e.preventDefault();
          const delta = e.key === 'ArrowRight' ? 1 : -1;
          const newCol = Math.max(0, Math.min(currentColumn + delta, columnData.length - 1));
          if (newCol === currentColumn) return;

          // Move selected songs to the target phase
          if (selectedSongs.size > 0) {
            const targetPhase = columnData[newCol].phase;
            for (const fp of selectedSongs) {
              p.handleDrop(fp, targetPhase === '__unassigned__' ? '__unassigned__' : targetPhase);
            }
          }

          // Move cursor to new column (first song or index 0)
          const col = columnData[newCol];
          const idx = Math.min(currentIndex, Math.max((col?.songs.length ?? 1) - 1, 0));
          dispatch({ type: 'FOCUS', column: newCol, index: idx });
          break;
        }

        // Space: play/pause. Shift+Space: play anchor in connect mode.
        case ' ': {
          e.preventDefault();
          if (e.shiftKey && p.connectAnchor) {
            p.handlePlay(p.connectAnchor);
          } else if (focusedSong && focusedSong !== p.audioQueue.currentTrack?.filePath) {
            p.handlePlay(focusedSong);
          } else {
            p.audioQueue.togglePlayPause();
          }
          break;
        }

        // Enter: in connect mode → connect focused song to anchor. Otherwise toggle select.
        case 'Enter': {
          e.preventDefault();
          if (p.connectAnchor && focusedSong && focusedSong !== p.connectAnchor) {
            p.onConnectSong(focusedSong);
          } else if (focusedSong) {
            dispatch({ type: 'TOGGLE_SELECT', filePath: focusedSong });
            setSelectedSong(focusedSong);
          }
          break;
        }

        // Escape: exit connect mode → clear selection → clear cursor (layered)
        case 'Escape': {
          e.preventDefault();
          if (p.connectAnchor) {
            p.onToggleConnect();
          } else if (selectedSongs.size > 0) {
            dispatch({ type: 'CLEAR_SELECTION' });
            setSelectedSong(null);
          } else {
            dispatch({ type: 'CLEAR' });
            setSelectedSong(null);
          }
          break;
        }

        // C: toggle connect mode
        case 'c':
        case 'C': {
          e.preventDefault();
          p.onToggleConnect();
          break;
        }

        case '?': {
          e.preventDefault();
          p.onToggleHelp();
          break;
        }
        case 'l':
        case 'L': {
          e.preventDefault();
          p.onToggleLibrary();
          break;
        }
        case '/': {
          e.preventDefault();
          p.onOpenSearch();
          break;
        }
        case 'g':
        case 'G': {
          if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            p.onNewGenre?.();
          }
          break;
        }
        case 'm':
        case 'M': {
          if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            p.onNewMood?.();
          }
          break;
        }
        case 'i':
        case 'I': {
          if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            p.onOpenImport?.();
          }
          break;
        }
        case 'b':
        case 'B': {
          if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            p.onOpenSwitcher?.();
          }
          break;
        }
      }
    };

    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [navState, columnData, focusedSong, selectedSongs, currentColumn, currentIndex]);

  return {
    navState, dispatch, selectedSongs,
    selectedSong, setSelectedSong, focusedSong,
  };
}
