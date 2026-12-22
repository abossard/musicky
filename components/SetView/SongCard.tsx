import React, { useState, useCallback, useEffect } from 'react';
import { Paper, Group, Text, Badge, Image, Box } from '@mantine/core';
import { IconLink } from '@tabler/icons-react';
import { getCamelotColor } from '../../lib/camelot';

export interface SongCardData {
  filePath: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  camelotKey?: string;
  bpm?: number;
  energyLevel?: number;
  genres: string[];
  moods: string[];
  phase?: string;
  dateAdded?: string;
  year?: number;
  connectionCount?: number;
}

interface SongCardProps {
  song: SongCardData;
  isSelected: boolean;
  isPlaying: boolean;
  isFocused?: boolean;
  isConnected?: boolean;
  isConnectAnchor?: boolean;
  isReadOnly?: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onHoverPlay?: (filePath: string) => void;
  compact?: boolean;
}

const TAG_COLORS: Record<string, string> = {
  genre: 'cyan',
  mood: 'pink',
};

function SongCardInner({ song, isSelected, isPlaying, isFocused, isConnected, isConnectAnchor, isReadOnly, onClick, onDoubleClick, onDragStart, onHoverPlay, compact }: SongCardProps) {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [shiftHoverTriggered, setShiftHoverTriggered] = useState(false);

  const triggerHoverPlay = useCallback(() => {
    if (shiftHoverTriggered || !onHoverPlay) return;
    setShiftHoverTriggered(true);
    onHoverPlay(song.filePath);
  }, [shiftHoverTriggered, onHoverPlay, song.filePath]);

  const handleMouseEnter = useCallback((e: React.MouseEvent) => {
    setHovered(true);
    if (e.shiftKey) triggerHoverPlay();
  }, [triggerHoverPlay]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (e.shiftKey) triggerHoverPlay();
  }, [triggerHoverPlay]);

  const handleMouseLeave = useCallback(() => {
    setHovered(false);
    setShiftHoverTriggered(false);
  }, []);

  useEffect(() => {
    if (!hovered) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift') triggerHoverPlay();
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setShiftHoverTriggered(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [hovered, triggerHoverPlay]);

  React.useEffect(() => {
    if (isFocused && cardRef.current) {
      cardRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isFocused]);
  const keyColor = song.camelotKey ? getCamelotColor(song.camelotKey) : undefined;
  const energyColor = song.energyLevel
    ? song.energyLevel >= 8 ? 'red' : song.energyLevel >= 5 ? 'orange' : 'green'
    : undefined;

  return (
    <Paper
      ref={cardRef}
      p={compact ? 6 : 8}
      radius="sm"
      draggable={!isReadOnly}
      onDragStart={(e) => {
        if (isReadOnly) { e.preventDefault(); return; }
        e.dataTransfer.setData('application/x-setview-song', song.filePath);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart(e);
      }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      data-testid={isFocused ? 'song-card-focused' : 'set-song-card'}
      style={{
        cursor: isReadOnly ? 'default' : 'grab',
        opacity: isReadOnly ? 0.6 : undefined,
        border: isConnectAnchor
          ? '2px solid var(--mantine-color-cyan-5)'
          : isFocused
            ? '2px dashed var(--mantine-color-yellow-5)'
            : isSelected
              ? '2px solid var(--mantine-color-violet-5)'
              : isConnected
                ? '2px solid var(--mantine-color-cyan-8)'
                : '1px solid var(--mantine-color-dark-4)',
        background: isConnectAnchor
            ? 'rgba(34, 184, 207, 0.1)'
            : isPlaying
              ? 'rgba(64, 192, 87, 0.08)'
              : isSelected
                ? 'rgba(124, 58, 237, 0.08)'
                : isConnected
                  ? 'rgba(34, 184, 207, 0.04)'
                  : 'var(--mantine-color-dark-6)',
        animation: isConnectAnchor ? 'pulse-cyan 1.5s infinite' : undefined,
        transition: 'border-color 0.15s, background 0.15s',
        userSelect: 'none',
      }}
    >
      <Group gap={8} wrap="nowrap" align="flex-start">
        {/* Artwork thumbnail */}
        <Image
          src={song.artworkUrl || undefined}
          fallbackSrc="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect width='40' height='40' fill='%23333'/%3E%3C/svg%3E"
          w={40}
          h={40}
          radius={4}
          fit="cover"
          style={{ flexShrink: 0 }}
        />

        {/* Song info */}
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Text size="xs" fw={600} truncate="end" lh={1.2}>
            {song.title || 'Unknown'}
          </Text>
          <Text size="xs" c="dimmed" truncate="end" lh={1.3}>
            {song.artist || 'Unknown Artist'}
          </Text>

          {/* Metadata row: key, BPM, energy */}
          <Group gap={4} mt={2}>
            {song.camelotKey && (
              <Badge size="xs" variant="filled" radius="sm"
                style={{ background: keyColor, color: '#fff', fontSize: 9, padding: '0 4px' }}>
                {song.camelotKey}
              </Badge>
            )}
            {song.bpm && (
              <Text fw={700} span style={{ fontSize: 14, color: 'var(--mantine-color-violet-4)' }}>
                {Math.round(song.bpm)}
              </Text>
            )}
            {song.energyLevel && (
              <Badge size="xs" variant="dot" color={energyColor} style={{ fontSize: 9 }}>
                E{song.energyLevel}
              </Badge>
            )}
            {(song.connectionCount ?? 0) > 0 && (
              <Badge size="xs" variant="light" color="cyan" leftSection={<IconLink size={8} />}
                style={{ fontSize: 8, padding: '0 4px', height: 14 }}>
                {song.connectionCount}
              </Badge>
            )}
          </Group>

          {/* Genre/mood pills */}
          {(song.genres.length > 0 || song.moods.length > 0) && (
            <Group gap={3} mt={3} wrap="wrap">
              {song.genres.slice(0, 3).map(g => (
                <Badge key={`g-${g}`} size="xs" variant="filled" color={TAG_COLORS.genre}
                  style={{ fontSize: 8, padding: '0 4px', height: 14 }}>
                  {g}
                </Badge>
              ))}
              {song.genres.length > 3 && (
                <Badge size="xs" variant="light" color={TAG_COLORS.genre}
                  style={{ fontSize: 8, padding: '0 4px', height: 14 }}>
                  +{song.genres.length - 3}
                </Badge>
              )}
              {song.moods.slice(0, 3).map(m => (
                <Badge key={`m-${m}`} size="xs" variant="filled" color={TAG_COLORS.mood}
                  style={{ fontSize: 8, padding: '0 4px', height: 14 }}>
                  {m}
                </Badge>
              ))}
              {song.moods.length > 3 && (
                <Badge size="xs" variant="light" color={TAG_COLORS.mood}
                  style={{ fontSize: 8, padding: '0 4px', height: 14 }}>
                  +{song.moods.length - 3}
                </Badge>
              )}
            </Group>
          )}
        </Box>
      </Group>
    </Paper>
  );
}

export const SongCard = React.memo(SongCardInner);
