import React, { useState, useCallback } from 'react';
import { Stack, Text, Group, Badge, Box, ScrollArea, Menu, ActionIcon } from '@mantine/core';
import { IconGripVertical } from '@tabler/icons-react';
import { SongCard, type SongCardData } from './SongCard';

interface PhaseColumnProps {
  phase: string;
  songs: SongCardData[];
  totalSongs?: number;
  selectedSong: string | null;
  selectedSongs?: ReadonlySet<string>;
  focusedSong?: string | null;
  connectedSongs?: ReadonlySet<string>;
  connectAnchor?: string | null;
  playingSong: string | null;
  groupBy: 'none' | 'genre' | 'mood';
  onSongClick: (filePath: string) => void;
  onSongDoubleClick: (filePath: string) => void;
  onDrop: (filePath: string, targetPhase: string) => void;
  onHoverPlay?: (filePath: string) => void;
  color?: string;
  activeVersion?: number;
  versions?: number[];
  viewingVersion?: number;
  onNewVersion?: () => void;
  onViewVersion?: (version: number) => void;
  isReadOnly?: boolean;
  isFiltered?: boolean;
  dragListeners?: Record<string, any>;
}

const PHASE_COLORS: Record<string, string> = {
  opener: 'violet', buildup: 'indigo', peak: 'red',
  cooldown: 'teal', closer: 'gray', feature: 'orange',
};

function PhaseColumnInner({
  phase, songs, totalSongs, selectedSong, selectedSongs, focusedSong,
  connectedSongs, connectAnchor,
  playingSong, groupBy,
  onSongClick, onSongDoubleClick, onDrop, onHoverPlay, color,
  activeVersion, versions, viewingVersion, onNewVersion, onViewVersion, isReadOnly, isFiltered,
  dragListeners,
}: PhaseColumnProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const phaseColor = color || PHASE_COLORS[phase.toLowerCase()] || 'gray';

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (isReadOnly) return;
    if (e.dataTransfer.types.includes('application/x-setview-song')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setIsDragOver(true);
    }
  }, [isReadOnly]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node)) {
      setIsDragOver(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isReadOnly) return;
    const filePath = e.dataTransfer.getData('application/x-setview-song');
    if (filePath) onDrop(filePath, phase);
  }, [phase, onDrop, isReadOnly]);

  // Sub-group songs if groupBy is set
  const renderSongs = () => {
    if (groupBy === 'none' || songs.length === 0) {
      return songs.map(song => (
        <SongCard
          key={song.filePath}
          song={song}
          isSelected={selectedSong === song.filePath || (selectedSongs?.has(song.filePath) ?? false)}
          isPlaying={playingSong === song.filePath}
          isFocused={focusedSong === song.filePath}
          isConnected={connectedSongs?.has(song.filePath) ?? false}
          isConnectAnchor={connectAnchor === song.filePath}
          isReadOnly={isReadOnly}
          onClick={() => onSongClick(song.filePath)}
          onDoubleClick={() => onSongDoubleClick(song.filePath)}
          onDragStart={() => {}}
          onHoverPlay={onHoverPlay}
        />
      ));
    }

    // Group by genre or mood
    const groups = new Map<string, SongCardData[]>();
    const ungrouped: SongCardData[] = [];
    for (const song of songs) {
      const tags = groupBy === 'genre' ? song.genres : song.moods;
      if (tags.length === 0) {
        ungrouped.push(song);
      } else {
        // Use first tag as primary group
        const key = tags[0];
        const arr = groups.get(key) || [];
        arr.push(song);
        groups.set(key, arr);
      }
    }

    const groupColor = groupBy === 'genre' ? 'cyan' : 'pink';
    const secondaryColor = groupBy === 'genre' ? 'pink' : 'cyan';

    // Compute shared secondary tags per group (e.g. shared genres when grouped by mood)
    const getSharedSecondary = (groupSongs: SongCardData[]) => {
      const secondary = groupBy === 'genre' ? 'moods' : 'genres';
      const counts = new Map<string, number>();
      for (const song of groupSongs) {
        for (const tag of song[secondary]) {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
      // Show tags that appear in at least 2 songs, or all if group has 1 song
      const threshold = groupSongs.length === 1 ? 1 : 2;
      return [...counts.entries()]
        .filter(([_, count]) => count >= threshold)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([tag]) => tag);
    };

    const renderGroupSongs = (groupSongs: SongCardData[]) =>
      groupSongs.map(song => (
        <SongCard
          key={song.filePath}
          song={song}
          isSelected={selectedSong === song.filePath || (selectedSongs?.has(song.filePath) ?? false)}
          isPlaying={playingSong === song.filePath}
          isFocused={focusedSong === song.filePath}
          isConnected={connectedSongs?.has(song.filePath) ?? false}
          isConnectAnchor={connectAnchor === song.filePath}
          isReadOnly={isReadOnly}
          onClick={() => onSongClick(song.filePath)}
          onDoubleClick={() => onSongDoubleClick(song.filePath)}
          onDragStart={() => {}}
          onHoverPlay={onHoverPlay}
          compact
        />
      ));

    return (
      <>
        {[...groups.entries()].map(([label, groupSongs]) => {
          const shared = getSharedSecondary(groupSongs);
          return (
            <Box key={label} style={{
              borderLeft: `3px solid var(--mantine-color-${groupColor}-7)`,
              paddingLeft: 8,
              marginBottom: 8,
              borderRadius: '0 4px 4px 0',
              background: `rgba(var(--mantine-color-${groupColor}-light-color), 0.03)`,
            }}>
              <Group gap={4} mb={2} mt={2} wrap="nowrap">
                <Text size="xs" fw={700} c={groupColor} tt="capitalize" style={{ whiteSpace: 'nowrap' }}>
                  {label}
                </Text>
                <Badge size="xs" variant="light" color={groupColor} circle>
                  {groupSongs.length}
                </Badge>
                {shared.length > 0 && (
                  <Group gap={2} ml={4} wrap="nowrap" style={{ overflow: 'hidden' }}>
                    {shared.map(tag => (
                      <Badge key={tag} size="xs" variant="dot" color={secondaryColor}>
                        {tag}
                      </Badge>
                    ))}
                  </Group>
                )}
              </Group>
              <Stack gap={4}>
                {renderGroupSongs(groupSongs)}
              </Stack>
            </Box>
          );
        })}
        {ungrouped.length > 0 && (
          <Box style={{
            borderLeft: '3px solid var(--mantine-color-dark-4)',
            paddingLeft: 8,
            marginBottom: 8,
            borderRadius: '0 4px 4px 0',
          }}>
            <Group gap={4} mb={2} mt={2}>
              <Text size="xs" c="dimmed">untagged</Text>
              <Badge size="xs" variant="light" color="gray" circle>
                {ungrouped.length}
              </Badge>
            </Group>
            <Stack gap={4}>
              {renderGroupSongs(ungrouped)}
            </Stack>
          </Box>
        )}
      </>
    );
  };

  return (
    <Box
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid={`phase-column-${phase}`}
      style={{
        flex: dragListeners ? undefined : '1 1 0',
        minWidth: dragListeners ? undefined : 200,
        maxWidth: dragListeners ? undefined : 320,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--mantine-color-dark-5)',
        background: isDragOver ? 'rgba(124,58,237,0.06)' : undefined,
        transition: 'background 0.15s',
        height: '100%',
      }}
    >
      {/* Column header */}
      <Group gap={6} px={10} py={8} style={{
        borderBottom: `2px solid var(--mantine-color-${phaseColor}-7)`,
        background: `rgba(var(--mantine-color-${phaseColor}-light-color), 0.05)`,
        flexShrink: 0,
      }}>
        {dragListeners && (
          <ActionIcon size="xs" variant="subtle" color="dimmed" style={{ cursor: 'grab' }} {...dragListeners}>
            <IconGripVertical size={12} />
          </ActionIcon>
        )}
        <Text size="sm" fw={700} tt="uppercase" c={phaseColor} style={{ letterSpacing: 1 }}>
          {phase}
        </Text>
        <Badge size="xs" variant="filled" color={phaseColor}>
          {isFiltered && totalSongs !== undefined ? `${songs.length}/${totalSongs}` : songs.length}
        </Badge>
        {activeVersion && activeVersion > 1 && (
          <Menu position="bottom-start" withinPortal>
            <Menu.Target>
              <Badge size="xs" variant="light" color={phaseColor} style={{ cursor: 'pointer' }}>
                v{viewingVersion || activeVersion}
              </Badge>
            </Menu.Target>
            <Menu.Dropdown>
              {versions?.map(v => (
                <Menu.Item key={v} onClick={() => onViewVersion?.(v)}
                  rightSection={v === activeVersion ? <Badge size="xs">active</Badge> : null}>
                  Version {v}
                </Menu.Item>
              ))}
              <Menu.Divider />
              <Menu.Item onClick={onNewVersion}>+ New Version</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
        {isReadOnly && (
          <Badge size="xs" variant="outline" color="yellow">Read-only</Badge>
        )}
      </Group>

      {/* Song list */}
      <ScrollArea style={{ flex: 1 }} p={6}>
        <Stack gap={4}>
          {songs.length === 0 ? (
            <Text size="xs" c="dimmed" ta="center" py="xl">
              Drop songs here
            </Text>
          ) : (
            renderSongs()
          )}
        </Stack>
      </ScrollArea>
    </Box>
  );
}

export const PhaseColumn = React.memo(PhaseColumnInner);
