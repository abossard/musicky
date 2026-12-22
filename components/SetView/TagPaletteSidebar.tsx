import React, { useState, useCallback } from 'react';
import { Stack, Text, Box, Badge, Group, Divider, Loader, ActionIcon, TextInput } from '@mantine/core';
import { IconLink, IconPlus, IconX } from '@tabler/icons-react';

interface ConnectionDisplay {
  otherPath: string;
  type: string;
  title?: string;
}

interface TagPaletteProps {
  selectedSong: string | null;
  activeTags: { label: string; category: string }[];
  onToggleTag: (label: string, category: string) => void;
  genres: { label: string; count: number }[];
  moods: { label: string; count: number }[];
  tagPending?: boolean;
  connections?: ConnectionDisplay[];
  onConnectionClick?: (filePath: string) => void;
  connectMode?: boolean;
  onCreateTag?: (label: string, category: string) => Promise<void>;
  onDeleteTag?: (label: string, category: string) => Promise<void>;
  triggerNewGenre?: number;
  triggerNewMood?: number;
}

function TagPaletteSidebarInner({
  selectedSong, activeTags, onToggleTag, genres, moods, tagPending,
  connections, onConnectionClick, connectMode,
  onCreateTag, onDeleteTag, triggerNewGenre, triggerNewMood,
}: TagPaletteProps) {
  const [addingGenre, setAddingGenre] = useState(false);
  const [addingMood, setAddingMood] = useState(false);
  const [newTagName, setNewTagName] = useState('');

  // Respond to keyboard shortcut triggers
  React.useEffect(() => {
    if (triggerNewGenre && triggerNewGenre > 0) { setAddingGenre(true); setNewTagName(''); }
  }, [triggerNewGenre]);
  React.useEffect(() => {
    if (triggerNewMood && triggerNewMood > 0) { setAddingMood(true); setNewTagName(''); }
  }, [triggerNewMood]);

  const handleCreateTag = useCallback(async (category: string) => {
    const name = newTagName.trim().toLowerCase();
    if (!name || !onCreateTag) return;
    await onCreateTag(name, category);
    setNewTagName('');
    setAddingGenre(false);
    setAddingMood(false);
  }, [newTagName, onCreateTag]);

  const isActive = (label: string, category: string) =>
    activeTags.some(t => t.label === label && t.category === category);

  const renderTagButton = (label: string, category: string, color: string, keyNumber?: number) => {
    const active = isActive(label, category);
    return (
      <Badge
        key={`${category}-${label}`}
        size="sm"
        variant={active ? 'filled' : 'light'}
        color={active ? color : 'dark'}
        style={{
          cursor: selectedSong ? 'pointer' : 'default',
          opacity: selectedSong ? (tagPending ? 0.6 : 1) : 0.5,
          transition: 'all 0.15s',
        }}
        leftSection={keyNumber !== undefined ? (
          <span style={{
            fontSize: '0.75em',
            fontWeight: 800,
            color: 'var(--mantine-color-violet-3)',
            minWidth: 10,
            textAlign: 'center',
          }}>{keyNumber}</span>
        ) : undefined}
        onClick={() => selectedSong && onToggleTag(label, category)}
      >
        {label}
      </Badge>
    );
  };

  return (
    <Box data-testid="tag-palette" style={{
      width: 180,
      flexShrink: 0,
      borderLeft: '1px solid var(--mantine-color-dark-5)',
      background: 'var(--mantine-color-dark-7)',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <Group gap={6} px={10} py={8} style={{ borderBottom: '1px solid var(--mantine-color-dark-5)', flexShrink: 0 }}>
        <Text size="xs" fw={700} tt="uppercase" style={{ letterSpacing: 1, flex: 1 }}>
          Tags
        </Text>
        {tagPending && <Loader size={10} color="violet" />}
      </Group>

      <Box style={{ flex: 1, overflow: 'auto', padding: '8px 10px' }}>
        {!selectedSong ? (
          <Text size="xs" c="dimmed" ta="center" py="xl">Select a song to tag</Text>
        ) : (
          <Stack gap="md">
            {/* Genres */}
            <Box>
              <Group gap={4} mb={4} justify="space-between">
                <Text size="xs" fw={600} c="cyan">
                  GENRES{' '}
                  <Text component="span" size="xs" fw={700} c="violet.3">1-9</Text>
                </Text>
                <ActionIcon size="xs" variant="subtle" color="cyan" onClick={() => { setAddingGenre(true); setNewTagName(''); }}
                  data-testid="add-genre-btn">
                  <IconPlus size={10} />
                </ActionIcon>
              </Group>
              {addingGenre && (
                <TextInput size="xs" placeholder="New genre..." value={newTagName}
                  onChange={e => setNewTagName(e.currentTarget.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleCreateTag('genre'); } if (e.key === 'Escape') setAddingGenre(false); }}
                  onBlur={() => { setTimeout(() => setAddingGenre(false), 200); }} autoFocus mb={4}
                  data-testid="new-genre-input" />
              )}
              <Group gap={4} wrap="wrap">
                {genres.map((g, idx) => (
                  <Group key={`genre-${g.label}`} gap={0} wrap="nowrap" style={{ position: 'relative' }}>
                    {renderTagButton(g.label, 'genre', 'cyan', idx < 9 ? idx + 1 : undefined)}
                    {onDeleteTag && (
                      <ActionIcon size={12} variant="transparent" color="red" onClick={() => onDeleteTag(g.label, 'genre')}
                        style={{ position: 'absolute', top: -4, right: -4, opacity: 0.6 }}
                        data-testid="delete-genre-btn">
                        <IconX size={8} />
                      </ActionIcon>
                    )}
                  </Group>
                ))}
              </Group>
            </Box>

            <Divider />

            {/* Moods */}
            <Box>
              <Group gap={4} mb={4} justify="space-between">
                <Text size="xs" fw={600} c="pink">
                  MOODS{' '}
                  <Text component="span" size="xs" fw={700} c="violet.3">⇧1-9</Text>
                </Text>
                <ActionIcon size="xs" variant="subtle" color="pink" onClick={() => { setAddingMood(true); setNewTagName(''); }}
                  data-testid="add-mood-btn">
                  <IconPlus size={10} />
                </ActionIcon>
              </Group>
              {addingMood && (
                <TextInput size="xs" placeholder="New mood..." value={newTagName}
                  onChange={e => setNewTagName(e.currentTarget.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleCreateTag('mood'); } if (e.key === 'Escape') setAddingMood(false); }}
                  onBlur={() => { setTimeout(() => setAddingMood(false), 200); }} autoFocus mb={4}
                  data-testid="new-mood-input" />
              )}
              <Group gap={4} wrap="wrap">
                {moods.map((m, idx) => (
                  <Group key={`mood-${m.label}`} gap={0} wrap="nowrap" style={{ position: 'relative' }}>
                    {renderTagButton(m.label, 'mood', 'pink', idx < 9 ? idx + 1 : undefined)}
                    {onDeleteTag && (
                      <ActionIcon size={12} variant="transparent" color="red" onClick={() => onDeleteTag(m.label, 'mood')}
                        style={{ position: 'absolute', top: -4, right: -4, opacity: 0.6 }}
                        data-testid="delete-mood-btn">
                        <IconX size={8} />
                      </ActionIcon>
                    )}
                  </Group>
                ))}
              </Group>
            </Box>
            {/* Connections */}
            {connections && connections.length > 0 && (
              <>
                <Divider />
                <Box>
                  <Text size="xs" fw={600} c="cyan" mb={4}>
                    CONNECTIONS{' '}
                    <Text component="span" size="xs" c="dimmed" fw={400}>{connections.length}</Text>
                  </Text>
                  <Stack gap={2}>
                    {connections.map(c => (
                      <Group
                        key={c.otherPath}
                        gap={4}
                        wrap="nowrap"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onConnectionClick?.(c.otherPath)}
                      >
                        <IconLink size={10} color="var(--mantine-color-cyan-5)" />
                        <Text size="xs" truncate="end" style={{ flex: 1 }}>{c.title || c.otherPath.split('/').pop()}</Text>
                        <Badge size="xs" variant="outline" color="cyan" style={{ fontSize: 7, flexShrink: 0 }}>{c.type}</Badge>
                      </Group>
                    ))}
                  </Stack>
                </Box>
              </>
            )}

            {/* Connect mode hint */}
            {!connectMode && selectedSong && (
              <>
                <Divider />
                <Text size="xs" c="dimmed" ta="center">Press <kbd style={{ fontSize: 10, padding: '1px 4px', borderRadius: 3, border: '1px solid var(--mantine-color-dark-3)', background: 'var(--mantine-color-dark-5)' }}>C</kbd> to connect songs</Text>
              </>
            )}
          </Stack>
        )}
      </Box>
    </Box>
  );
}

export const TagPaletteSidebar = React.memo(TagPaletteSidebarInner);
