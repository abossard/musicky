import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { Box, Group, Drawer, SegmentedControl, Text, ActionIcon, Tooltip, Badge, TextInput, Menu, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLayoutSidebar, IconSettings, IconChecklist, IconKeyboard, IconPlus, IconSortAscending, IconSortDescending, IconFilter, IconLink } from '@tabler/icons-react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { onAddSongTag, onRemoveSongTag, onAddSongConnection, onGetSongConnections, onDeleteTagGlobally, onGetAllTags } from '../Moodboard/MoodboardPage.telefunc';
import { onGetAllPhaseVersions, onGetPhaseVersions, onCreatePhaseVersion, onGetSongsForVersion } from '../Moodboard/PhaseVersions.telefunc';
import { onGetSortState, onSetSortState, onGetGenreFilter, onSetGenreFilter, onGetMoodFilter, onSetMoodFilter, onGetPreviewStartOffset } from '../Settings.telefunc';
import { onGetSets, onSwapSongPositions, onAppendToPhase, onRemoveFromPhaseOrder } from './SetView.telefunc';
import { PhaseColumn } from './PhaseColumn';
import { SortablePhaseColumn } from './SortablePhaseColumn';
import { ShortcutHelpModal } from './ShortcutHelpModal';
import { SearchAllModal } from './SearchAllModal';
import { MoodboardSwitcher } from './MoodboardSwitcher';
import { NewPhasesModal } from './NewPhasesModal';
import { TagPaletteSidebar } from './TagPaletteSidebar';
import { ShortcutHintOverlay } from './ShortcutHintOverlay';
import { ImportFolderModal } from './ImportFolderModal';
import { LibraryPanel } from '../Shared/LibraryPanel';
import { SongDetailPanel } from '../Shared/SongDetailPanel';
import { SettingsDrawer } from '../Shared/SettingsDrawer';
import { ExportReviewTable } from './ExportReviewTable';
import { AudioPlayerBar } from '../Shared/AudioPlayerBar';
import { useAudioQueue } from '../../hooks/useAudioQueue';
import { useSetViewState } from './hooks/useSetViewState';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useTagManagement } from './hooks/useTagManagement';
import type { SongCardData } from './SongCard';

import './SetView.css';

type SortField = 'date_added' | 'song_name' | 'release_date';
type SortDirection = 'asc' | 'desc';

const SORT_LABELS: Record<SortField, string> = {
  date_added: 'Date Added',
  song_name: 'Name',
  release_date: 'Year',
};

function sortSongs(songs: SongCardData[], field: SortField, direction: SortDirection): SongCardData[] {
  const sorted = [...songs].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'song_name':
        cmp = (a.title || '').localeCompare(b.title || '');
        break;
      case 'release_date':
        cmp = (a.year || 0) - (b.year || 0);
        break;
      case 'date_added':
      default:
        cmp = (a.dateAdded || '').localeCompare(b.dateAdded || '');
        break;
    }
    return direction === 'desc' ? -cmp : cmp;
  });
  return sorted;
}

function filterSongs(songs: SongCardData[], genreFilter: string[], moodFilter: string[]): SongCardData[] {
  if (genreFilter.length === 0 && moodFilter.length === 0) return songs;
  return songs.filter(s => {
    const genreMatch = genreFilter.length === 0 || genreFilter.some(g => s.genres.includes(g));
    const moodMatch = moodFilter.length === 0 || moodFilter.some(m => s.moods.includes(m));
    return genreMatch && moodMatch;
  });
}

export function SetViewPage() {
  // Panel states
  const [groupBy, setGroupBy] = useState<'none' | 'genre' | 'mood'>('mood');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // Set management
  const [activeSetId, setActiveSetId] = useState<number | null>(null);
  const [activeSetName, setActiveSetName] = useState<string | null>(null);

  const [addingPhase, setAddingPhase] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');

  // Sorting state
  const [sortField, setSortField] = useState<SortField>('date_added');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Filter state
  const [genreFilter, setGenreFilter] = useState<string[]>([]);
  const [moodFilter, setMoodFilter] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);

  // Connect mode state
  const [connectAnchor, setConnectAnchor] = useState<string | null>(null);
  const [connectedSongs, setConnectedSongs] = useState<ReadonlySet<string>>(new Set());
  const [focusedConnections, setFocusedConnections] = useState<{ otherPath: string; type: string }[]>([]);

  // Tag creation triggers from keyboard shortcuts
  const [triggerNewGenre, setTriggerNewGenre] = useState(0);
  const [triggerNewMood, setTriggerNewMood] = useState(0);

  // Preview offset for shift+hover
  const [previewOffset, setPreviewOffset] = useState(25);

  // Phase versioning state
  const [phaseVersions, setPhaseVersions] = useState<Map<string, { active: number; versions: number[] }>>(new Map());
  const [viewingVersions, setViewingVersions] = useState<Map<string, number>>(new Map());
  const [versionSongs, setVersionSongs] = useState<Map<string, SongCardData[]>>(new Map());

  const audioQueue = useAudioQueue();
  const { songs, setSongs, loading, allGenres, allMoods, phases, phaseColumns, loadSongs, addExplicitPhase, reorderPhases, refreshTags, newImportedPhases, clearNewImportedPhases, songPositions, setSongPositions } = useSetViewState(activeSetId);

  // Load persisted sort/filter state on mount
  useEffect(() => {
    onGetSortState().then(state => {
      setSortField(state.field);
      setSortDirection(state.direction);
    });
    onGetGenreFilter().then(f => setGenreFilter(f));
    onGetMoodFilter().then(f => setMoodFilter(f));
    onGetPreviewStartOffset().then(offset => setPreviewOffset(offset));
  }, []);

  // dnd-kit sensors for phase column reordering
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 10 } }),
    useSensor(KeyboardSensor),
  );

  const handlePhaseDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = phases.indexOf(active.id as string);
      const newIndex = phases.indexOf(over.id as string);
      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(phases, oldIndex, newIndex);
        reorderPhases(newOrder);
      }
    }
  }, [phases, reorderPhases]);

  // Load phase version data whenever songs change
  useEffect(() => {
    onGetAllPhaseVersions().then(async (data) => {
      const map = new Map<string, { active: number; versions: number[] }>();
      for (const item of data) {
        const allVersions = await onGetPhaseVersions(item.phaseName);
        map.set(item.phaseName, {
          active: item.activeVersion,
          versions: allVersions.map(v => v.version).sort((a, b) => a - b),
        });
      }
      setPhaseVersions(map);
    });
  }, [songs]);

  const handleNewVersion = useCallback(async (phaseName: string) => {
    await onCreatePhaseVersion(phaseName);
    await loadSongs();
  }, [loadSongs]);

  const handleViewVersion = useCallback(async (phaseName: string, version: number) => {
    const info = phaseVersions.get(phaseName);
    if (info && version === info.active) {
      setViewingVersions(prev => { const m = new Map(prev); m.delete(phaseName); return m; });
      setVersionSongs(prev => { const m = new Map(prev); m.delete(phaseName); return m; });
      return;
    }
    setViewingVersions(prev => new Map(prev).set(phaseName, version));
    const songPaths = await onGetSongsForVersion(phaseName, version);
    const matched = songPaths.map(fp => songs.find(s => s.filePath === fp)).filter((s): s is SongCardData => !!s);
    setVersionSongs(prev => new Map(prev).set(phaseName, matched));
  }, [phaseVersions, songs]);

  const handlePlay = useCallback((filePath: string) => {
    const song = songs.find(s => s.filePath === filePath);
    if (song) {
      audioQueue.playTrack({
        filePath: song.filePath,
        title: song.title,
        artist: song.artist,
      } as any);
    }
  }, [songs, audioQueue]);

  const handleHoverPlay = useCallback((filePath: string) => {
    const song = songs.find(s => s.filePath === filePath);
    if (!song) return;
    // Load the track first (this resets savedPosition to 0)
    audioQueue.playTrack({
      filePath: song.filePath,
      title: song.title,
      artist: song.artist,
    } as any);
    // Then set position to preview offset (overrides the 0)
    audioQueue.setCurrentTime(previewOffset);
  }, [songs, audioQueue, previewOffset]);

  const handleDrop = useCallback(async (filePath: string, targetPhase: string) => {
    const song = songs.find(s => s.filePath === filePath);
    if (!song) return;
    if (song.phase) {
      await onRemoveSongTag(filePath, song.phase, 'phase');
      await onRemoveFromPhaseOrder(song.phase, filePath);
    }
    if (targetPhase !== '__unassigned__') {
      await onAddSongTag(filePath, targetPhase, 'phase');
      await onAppendToPhase(targetPhase, filePath);
    }
    setSongs(prev => prev.map(s =>
      s.filePath === filePath
        ? { ...s, phase: targetPhase === '__unassigned__' ? undefined : targetPhase }
        : s
    ));
  }, [songs, setSongs]);

  // Sort/filter handlers with persistence
  const handleSortChange = useCallback((field: SortField) => {
    setSortField(prev => {
      if (prev === field) {
        const newDir = sortDirection === 'asc' ? 'desc' : 'asc';
        setSortDirection(newDir);
        onSetSortState(field, newDir);
        return field;
      }
      setSortDirection('asc');
      onSetSortState(field, 'asc');
      return field;
    });
  }, [sortDirection]);

  const handleToggleGenreFilter = useCallback((genre: string) => {
    setGenreFilter(prev => {
      const next = prev.includes(genre) ? prev.filter(g => g !== genre) : [...prev, genre];
      onSetGenreFilter(next);
      return next;
    });
  }, []);

  const handleToggleMoodFilter = useCallback((mood: string) => {
    setMoodFilter(prev => {
      const next = prev.includes(mood) ? prev.filter(m => m !== mood) : [...prev, mood];
      onSetMoodFilter(next);
      return next;
    });
  }, []);

  const handleClearFilters = useCallback(() => {
    setGenreFilter([]);
    setMoodFilter([]);
    onSetGenreFilter([]);
    onSetMoodFilter([]);
  }, []);

  // Pre-compute filtered + sorted songs per phase
  const sortedFilteredColumns = useMemo(() => {
    const byPhase = new Map<string, SongCardData[]>();
    for (const phase of phases) {
      const raw = phaseColumns.byPhase.get(phase) || [];
      byPhase.set(phase, sortSongs(filterSongs(raw, genreFilter, moodFilter), sortField, sortDirection));
    }
    return {
      byPhase,
      unassigned: sortSongs(filterSongs(phaseColumns.unassigned, genreFilter, moodFilter), sortField, sortDirection),
    };
  }, [phases, phaseColumns, genreFilter, moodFilter, sortField, sortDirection]);

  // Build columnData from sorted/filtered data for keyboard navigation
  const columnData = useMemo(() => {
    return phases.map(phase => ({
      phase,
      songs: phase === '__unassigned__'
        ? sortedFilteredColumns.unassigned
        : (sortedFilteredColumns.byPhase.get(phase) || []),
    }));
  }, [phases, sortedFilteredColumns]);

  // Reorder song within a phase (Cmd+Up/Down)
  const handleReorderSong = useCallback(async (phase: string, filePath: string, direction: 'up' | 'down') => {
    const phaseSongs = phase === '__unassigned__'
      ? sortedFilteredColumns.unassigned
      : (sortedFilteredColumns.byPhase.get(phase) || []);
    const idx = phaseSongs.findIndex(s => s.filePath === filePath);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= phaseSongs.length) return;
    const otherSong = phaseSongs[swapIdx];

    // Swap positions in DB + optimistic local update
    if (phase !== '__unassigned__') {
      await onSwapSongPositions(phase, filePath, otherSong.filePath);
      setSongPositions(prev => {
        const next = new Map(prev);
        const phaseMap = new Map(next.get(phase) || []);
        const posA = phaseMap.get(filePath) ?? 0;
        const posB = phaseMap.get(otherSong.filePath) ?? 0;
        phaseMap.set(filePath, posB);
        phaseMap.set(otherSong.filePath, posA);
        next.set(phase, phaseMap);
        return next;
      });
    }
  }, [sortedFilteredColumns, setSongPositions]);

  // Move song to adjacent phase (Cmd+Left/Right)
  const handleMoveSongToPhase = useCallback(async (filePath: string, targetPhase: string) => {
    const song = songs.find(s => s.filePath === filePath);
    if (!song) return;
    const oldPhase = song.phase;
    if (oldPhase) {
      await onRemoveSongTag(filePath, oldPhase, 'phase');
      await onRemoveFromPhaseOrder(oldPhase, filePath);
    }
    if (targetPhase !== '__unassigned__') {
      await onAddSongTag(filePath, targetPhase, 'phase');
      await onAppendToPhase(targetPhase, filePath);
    }
    setSongs(prev => prev.map(s =>
      s.filePath === filePath
        ? { ...s, phase: targetPhase === '__unassigned__' ? undefined : targetPhase }
        : s
    ));
  }, [songs, setSongs]);

  // Ref breaks circular dependency: keyboard hook → bulkToggleTag → keyboard hook's selectedSongs
  const handleBulkToggleTagRef = useRef<((label: string, category: string) => Promise<void>) | undefined>(undefined);

  const toggleHelp = useCallback(() => setHelpOpen(true), []);
  const toggleLibrary = useCallback(() => setLibraryOpen(v => !v), []);

  const toggleConnect = useCallback(() => {
    setConnectAnchor(prev => {
      if (prev) {
        setConnectedSongs(new Set());
        return null;
      }
      return focusedSongRef.current;
    });
  }, []);
  const focusedSongRef = useRef<string | null>(null);

  const handleConnectSong = useCallback(async (targetPath: string) => {
    if (!connectAnchor) return;
    await onAddSongConnection(connectAnchor, targetPath, 'transition');
    setConnectedSongs(prev => new Set([...prev, targetPath]));
    // Find anchor song title for notification
    const anchor = songs.find(s => s.filePath === connectAnchor);
    const target = songs.find(s => s.filePath === targetPath);
    notifications.show({
      title: '🔗 Connected',
      message: `${anchor?.title || 'Song'} → ${target?.title || 'Song'}`,
      color: 'cyan',
      autoClose: 2000,
    });
    // Update connection counts on both songs
    setSongs(prev => prev.map(s => {
      if (s.filePath === connectAnchor || s.filePath === targetPath) {
        return { ...s, connectionCount: (s.connectionCount || 0) + 1 };
      }
      return s;
    }));
  }, [connectAnchor, songs, setSongs]);

  const {
    selectedSongs, selectedSong, setSelectedSong,
    focusedSong, dispatch: navDispatch,
  } = useKeyboardNavigation({
    columnData, handleDrop, handlePlay,
    handleBulkToggleTagRef, audioQueue, allGenres, allMoods,
    onToggleHelp: toggleHelp, onToggleLibrary: toggleLibrary,
    onOpenSearch: () => setSearchOpen(true),
    onOpenImport: () => setImportOpen(true),
    onOpenSwitcher: () => setSwitcherOpen(true),
    onNewGenre: () => setTriggerNewGenre(n => n + 1),
    onNewMood: () => setTriggerNewMood(n => n + 1),
    onToggleConnect: toggleConnect, connectAnchor, onConnectSong: handleConnectSong,
    onReorderSong: handleReorderSong,
    onMoveSongToPhase: handleMoveSongToPhase,
  });
  focusedSongRef.current = focusedSong;

  // Sync tag palette to keyboard cursor: when focusedSong changes, update selectedSong
  useEffect(() => {
    if (focusedSong) {
      setSelectedSong(focusedSong);
    }
  }, [focusedSong, setSelectedSong]);

  // Load connections for focused song (for highlights + sidebar)
  useEffect(() => {
    if (!focusedSong && !selectedSong) {
      setFocusedConnections([]);
      if (!connectAnchor) setConnectedSongs(new Set());
      return;
    }
    const songPath = focusedSong || selectedSong;
    if (!songPath) return;
    onGetSongConnections(songPath).then(conns => {
      setFocusedConnections(conns.map(c => ({ otherPath: c.otherPath, type: c.type })));
      if (!connectAnchor) {
        setConnectedSongs(new Set(conns.map(c => c.otherPath)));
      }
    });
  }, [focusedSong, selectedSong, connectAnchor]);

  // When entering connect mode, load existing connections for anchor
  useEffect(() => {
    if (!connectAnchor) return;
    onGetSongConnections(connectAnchor).then(conns => {
      setConnectedSongs(new Set(conns.map(c => c.otherPath)));
    });
  }, [connectAnchor]);

  const { selectedSongTags, tagPending, handleToggleTag, handleBulkToggleTag } = useTagManagement({
    selectedSong, selectedSongs, songs, setSongs,
  });
  handleBulkToggleTagRef.current = handleBulkToggleTag;

  const handleSongClick = useCallback((filePath: string) => {
    setSelectedSong(filePath);
    // Sync cursor position so arrow keys start from the clicked song
    for (let col = 0; col < columnData.length; col++) {
      const idx = columnData[col].songs.findIndex(s => s.filePath === filePath);
      if (idx !== -1) {
        navDispatch({ type: 'FOCUS', column: col, index: idx });
        break;
      }
    }
  }, [setSelectedSong, columnData, navDispatch]);

  const handleSongDoubleClick = useCallback((filePath: string) => {
    setSelectedSong(filePath);
    setDetailOpen(true);
  }, [setSelectedSong]);

  const handleAddFromLibrary = useCallback(async (_filePaths: string[]) => {
    await loadSongs();
  }, [loadSongs]);

  const handleSelectSet = useCallback((id: number | null) => {
    setActiveSetId(id);
    if (id === null) {
      setActiveSetName(null);
    } else {
      onGetSets().then(sets => {
        const found = sets.find(s => s.id === id);
        setActiveSetName(found?.name ?? null);
      });
    }
  }, []);

  const activeFilterCount = genreFilter.length + moodFilter.length;

  if (loading) {
    return (
      <Box style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Text c="dimmed">Loading set...</Text>
      </Box>
    );
  }

  return (
    <Box className="set-view">
      {/* Top toolbar */}
      <Group className="set-view-toolbar" gap={6} px={10} py={6}>
        <UnstyledButton onClick={() => setSwitcherOpen(true)} data-testid="moodboard-switcher-trigger">
          <Group gap={6}>
            <Text size="sm" fw={700} style={{ letterSpacing: 1 }}>
              🎧 {activeSetName ?? 'All Songs'}
            </Text>
            <Text size="xs" c="dimmed">▾</Text>
          </Group>
        </UnstyledButton>
        <Box style={{ flex: 1 }} />

        {/* Sort controls */}
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <Tooltip label="Sort songs">
              <ActionIcon size="sm" variant="subtle">
                {sortDirection === 'asc' ? <IconSortAscending size={14} /> : <IconSortDescending size={14} />}
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Sort by</Menu.Label>
            {(Object.keys(SORT_LABELS) as SortField[]).map(field => (
              <Menu.Item
                key={field}
                onClick={() => handleSortChange(field)}
                rightSection={sortField === field ? (
                  <Badge size="xs" variant="light" color="violet">
                    {sortDirection === 'asc' ? '↑' : '↓'}
                  </Badge>
                ) : null}
              >
                {SORT_LABELS[field]}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>

        {/* Filter toggle */}
        <Tooltip label="Filter by genre/mood">
          <ActionIcon
            size="sm"
            variant={activeFilterCount > 0 ? 'filled' : 'subtle'}
            color={activeFilterCount > 0 ? 'violet' : undefined}
            onClick={() => setFilterOpen(v => !v)}
          >
            <IconFilter size={14} />
          </ActionIcon>
        </Tooltip>
        {activeFilterCount > 0 && (
          <Badge size="xs" variant="light" color="violet" style={{ cursor: 'pointer' }} onClick={handleClearFilters}>
            {activeFilterCount} filter{activeFilterCount > 1 ? 's' : ''} ✕
          </Badge>
        )}

        <SegmentedControl
          size="xs"
          value={groupBy}
          onChange={(v) => setGroupBy(v as 'none' | 'genre' | 'mood')}
          data={[
            { label: 'Flat', value: 'none' },
            { label: 'By Genre', value: 'genre' },
            { label: 'By Mood', value: 'mood' },
          ]}
        />
        <Tooltip label="Library"><ActionIcon size="sm" variant="subtle" onClick={() => setLibraryOpen(v => !v)}><IconLayoutSidebar size={14} /></ActionIcon></Tooltip>
        {selectedSongs.size > 0 && (
          <Badge size="sm" variant="light" color="violet">
            {selectedSongs.size} selected
          </Badge>
        )}
        <Tooltip label="Export Tags"><ActionIcon size="sm" variant="subtle" onClick={() => setReviewOpen(true)} data-testid="export-tags-btn"><IconChecklist size={14} /></ActionIcon></Tooltip>
        <Tooltip label="Settings"><ActionIcon size="sm" variant="subtle" onClick={() => setSettingsOpen(true)} data-testid="settings-btn"><IconSettings size={14} /></ActionIcon></Tooltip>
        <Tooltip label="Keyboard shortcuts (?)">
          <ActionIcon size="sm" variant="subtle" onClick={() => setHelpOpen(true)} data-testid="shortcuts-btn">
            <IconKeyboard size={14} />
          </ActionIcon>
        </Tooltip>
      </Group>

      {/* Filter bar */}
      {filterOpen && (
        <Box className="set-view-filter-bar" px={10} py={6}>
          <Group gap={6} wrap="wrap">
            <Text size="xs" fw={600} c="cyan">Genres:</Text>
            {allGenres.map(g => (
              <Badge
                key={g.label}
                size="xs"
                variant={genreFilter.includes(g.label) ? 'filled' : 'light'}
                color={genreFilter.includes(g.label) ? 'cyan' : 'dark'}
                style={{ cursor: 'pointer' }}
                onClick={() => handleToggleGenreFilter(g.label)}
              >
                {g.label}
              </Badge>
            ))}
            <Text size="xs" c="dimmed">|</Text>
            <Text size="xs" fw={600} c="pink">Moods:</Text>
            {allMoods.map(m => (
              <Badge
                key={m.label}
                size="xs"
                variant={moodFilter.includes(m.label) ? 'filled' : 'light'}
                color={moodFilter.includes(m.label) ? 'pink' : 'dark'}
                style={{ cursor: 'pointer' }}
                onClick={() => handleToggleMoodFilter(m.label)}
              >
                {m.label}
              </Badge>
            ))}
          </Group>
        </Box>
      )}

      {/* Connect mode status bar */}
      {connectAnchor && (
        <Box className="set-view-connect-bar" px={10} py={6}>
          <Group gap={8}>
            <IconLink size={14} color="var(--mantine-color-cyan-5)" />
            <Text size="xs" fw={600} c="cyan">
              Connecting from: {songs.find(s => s.filePath === connectAnchor)?.title || 'Unknown'}
            </Text>
            {focusedSong && focusedSong !== connectAnchor && (
              <>
                <Text size="xs" c="dimmed">→</Text>
                <Text size="xs" c="cyan.3">
                  {songs.find(s => s.filePath === focusedSong)?.title || 'Unknown'}
                </Text>
              </>
            )}
            <Box style={{ flex: 1 }} />
            <Text size="xs" c="dimmed">Enter to link · Escape to exit</Text>
          </Group>
        </Box>
      )}

      {/* Main content */}
      <Box className="set-view-main">
        {libraryOpen && (
          <Box className="set-view-library">
            <LibraryPanel
              onSongSelect={handleSongClick}
              onSongDoubleClick={handlePlay}
              onAddAllSongs={handleAddFromLibrary}
            />
          </Box>
        )}

        <Box className="set-view-columns">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handlePhaseDragEnd}
          >
            <SortableContext items={phases} strategy={horizontalListSortingStrategy}>
              {phases.map(colId => {
                if (colId === '__unassigned__') {
                  return (
                    <SortablePhaseColumn
                      key="__unassigned__"
                      phase="unassigned"
                      sortableId="__unassigned__"
                      songs={sortedFilteredColumns.unassigned}
                      totalSongs={phaseColumns.unassigned.length}
                      selectedSong={selectedSong}
                      selectedSongs={selectedSongs}
                      focusedSong={focusedSong}
                      connectedSongs={connectedSongs}
                      connectAnchor={connectAnchor}
                      playingSong={audioQueue.currentTrack?.filePath || null}
                      groupBy={groupBy}
                      onSongClick={handleSongClick}
                      onSongDoubleClick={handleSongDoubleClick}
                      onDrop={(fp) => handleDrop(fp, '__unassigned__')}
                      onHoverPlay={handleHoverPlay}
                      color="gray"
                      isFiltered={activeFilterCount > 0}
                    />
                  );
                }
                const phase = colId;
                const vInfo = phaseVersions.get(phase);
                const viewing = viewingVersions.get(phase);
                const isViewingOld = viewing !== undefined && viewing !== vInfo?.active;
                const displaySongs = isViewingOld
                  ? (versionSongs.get(phase) || [])
                  : (sortedFilteredColumns.byPhase.get(phase) || []);
                return (
                  <SortablePhaseColumn
                    key={phase}
                    phase={phase}
                    songs={displaySongs}
                    totalSongs={(phaseColumns.byPhase.get(phase) || []).length}
                    selectedSong={selectedSong}
                    selectedSongs={selectedSongs}
                    focusedSong={focusedSong}
                    connectedSongs={connectedSongs}
                    connectAnchor={connectAnchor}
                    playingSong={audioQueue.currentTrack?.filePath || null}
                    groupBy={groupBy}
                    onSongClick={handleSongClick}
                    onSongDoubleClick={handleSongDoubleClick}
                    onDrop={handleDrop}
                    onHoverPlay={handleHoverPlay}
                    activeVersion={vInfo?.active}
                    versions={vInfo?.versions}
                    viewingVersion={viewing}
                    onNewVersion={() => handleNewVersion(phase)}
                    onViewVersion={(v) => handleViewVersion(phase, v)}
                    isReadOnly={isViewingOld}
                    isFiltered={activeFilterCount > 0}
                  />
                );
              })}
            </SortableContext>
          </DndContext>
          {/* Add phase button — aligned with phase headers */}
          <Box style={{ minWidth: 60, display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>
            {addingPhase ? (
              <Box px={4} py={8}>
                <TextInput
                  size="xs"
                  placeholder="Phase name..."
                  value={newPhaseName}
                  onChange={e => setNewPhaseName(e.currentTarget.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newPhaseName.trim()) {
                      addExplicitPhase(newPhaseName.trim().toLowerCase());
                      setNewPhaseName('');
                      setAddingPhase(false);
                    }
                    if (e.key === 'Escape') { setAddingPhase(false); setNewPhaseName(''); }
                  }}
                  onBlur={() => { setAddingPhase(false); setNewPhaseName(''); }}
                  autoFocus
                  data-testid="new-phase-input"
                  style={{ width: 120 }}
                />
              </Box>
            ) : (
              <Tooltip label="Add phase" position="bottom">
                <ActionIcon size="md" variant="subtle" color="violet" onClick={() => setAddingPhase(true)} data-testid="add-phase-btn" mt={6}>
                  <IconPlus size={18} />
                </ActionIcon>
              </Tooltip>
            )}
          </Box>
        </Box>

        <TagPaletteSidebar
          selectedSong={selectedSong}
          activeTags={selectedSongTags}
          onToggleTag={handleToggleTag}
          genres={allGenres}
          moods={allMoods}
          tagPending={tagPending}
          connections={focusedConnections.map(c => {
            const s = songs.find(s => s.filePath === c.otherPath);
            return { otherPath: c.otherPath, type: c.type, title: s?.title };
          })}
          onConnectionClick={(fp) => {
            setSelectedSong(fp);
            for (let col = 0; col < columnData.length; col++) {
              const idx = columnData[col].songs.findIndex(s => s.filePath === fp);
              if (idx !== -1) { navDispatch({ type: 'FOCUS', column: col, index: idx }); break; }
            }
          }}
          connectMode={!!connectAnchor}
          onCreateTag={async (label, category) => {
            if (selectedSong) {
              await onAddSongTag(selectedSong, label, category);
              await loadSongs();
            }
            refreshTags();
          }}
          onDeleteTag={async (label, category) => {
            await onDeleteTagGlobally(label, category);
            refreshTags();
            await loadSongs();
          }}
          triggerNewGenre={triggerNewGenre}
          triggerNewMood={triggerNewMood}
        />
      </Box>

      {/* Drawers */}
      <Drawer opened={detailOpen} onClose={() => setDetailOpen(false)} position="right" size="md" title="Song Detail">
        <SongDetailPanel
          filePath={selectedSong}
          onSongSelect={(fp) => { setSelectedSong(fp); }}
          onPlay={handlePlay}
          onTagsChanged={loadSongs}
        />
      </Drawer>
      <Drawer opened={settingsOpen} onClose={() => {
        setSettingsOpen(false);
        onGetPreviewStartOffset().then(offset => setPreviewOffset(offset));
      }} position="right" size="sm" title="Settings">
        <SettingsDrawer onClose={() => setSettingsOpen(false)} />
      </Drawer>
      <Drawer opened={reviewOpen} onClose={() => setReviewOpen(false)} position="right" size="lg" title="Export Tags to Files">
        <ExportReviewTable onClose={() => setReviewOpen(false)} />
      </Drawer>

      <Box className="set-view-player">
        <AudioPlayerBar
          currentTrack={audioQueue.currentTrack}
          isPlaying={audioQueue.isPlaying}
          volume={audioQueue.volume}
          initialPosition={audioQueue.savedPosition}
          onPlayStateChange={audioQueue.setIsPlaying}
          onVolumeChange={audioQueue.setVolume}
          onTimeUpdate={audioQueue.setCurrentTime}
          onEnded={() => audioQueue.setIsPlaying(false)}
          onTogglePlayPause={audioQueue.togglePlayPause}
        />
      </Box>

      <ShortcutHelpModal opened={helpOpen} onClose={() => setHelpOpen(false)} />

      <SearchAllModal
        opened={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectSong={(fp) => {
          setSelectedSong(fp);
          for (let col = 0; col < columnData.length; col++) {
            const idx = columnData[col].songs.findIndex(s => s.filePath === fp);
            if (idx !== -1) { navDispatch({ type: 'FOCUS', column: col, index: idx }); break; }
          }
        }}
        onSelectGenre={handleToggleGenreFilter}
        onSelectMood={handleToggleMoodFilter}
      />

      <MoodboardSwitcher
        opened={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        activeSetId={activeSetId}
        onSelectSet={handleSelectSet}
      />

      <ImportFolderModal
        opened={importOpen}
        onClose={() => setImportOpen(false)}
        onImportComplete={loadSongs}
      />

      <NewPhasesModal
        opened={newImportedPhases.length > 0}
        phases={newImportedPhases}
        onConfirm={(selected) => {
          for (const phase of selected) addExplicitPhase(phase);
          clearNewImportedPhases();
        }}
        onClose={clearNewImportedPhases}
      />

      <ShortcutHintOverlay
        hasSelection={selectedSongs.size > 0}
        connectMode={!!connectAnchor}
        hasCursor={!!focusedSong}
      />
    </Box>
  );
}
