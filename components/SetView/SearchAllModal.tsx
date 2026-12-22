import { useState, useEffect, useCallback, useRef } from 'react';
import { Modal, TextInput, Box, Text, Group, Badge, Stack, ScrollArea } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch, IconMusic, IconHash, IconHeart } from '@tabler/icons-react';
import { onSearchAll, type SearchAllResult } from './SetView.telefunc';

interface SearchResult {
  type: 'song' | 'genre' | 'mood';
  label: string;
  sublabel?: string;
  filePath?: string;
  meta?: string;
  count?: number;
}

interface SearchAllModalProps {
  opened: boolean;
  onClose: () => void;
  onSelectSong: (filePath: string) => void;
  onSelectGenre: (genre: string) => void;
  onSelectMood: (mood: string) => void;
}

export function SearchAllModal({ opened, onClose, onSelectSong, onSelectGenre, onSelectMood }: SearchAllModalProps) {
  const [query, setQuery] = useState('');
  const [debounced] = useDebouncedValue(query, 200);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!opened) { setQuery(''); setResults([]); setSelectedIdx(0); }
  }, [opened]);

  useEffect(() => {
    if (!debounced || debounced.length < 2) { setResults([]); return; }
    setLoading(true);
    onSearchAll(debounced).then((data: SearchAllResult) => {
      const items: SearchResult[] = [];
      data.genres.forEach(g => items.push({ type: 'genre', label: g.label, count: g.count }));
      data.moods.forEach(m => items.push({ type: 'mood', label: m.label, count: m.count }));
      data.songs.forEach(s => items.push({
        type: 'song',
        label: s.title || 'Unknown',
        sublabel: s.artist,
        filePath: s.filePath,
        meta: [s.key, s.bpm ? `${Math.round(s.bpm)}bpm` : '', s.year].filter(Boolean).join(' · '),
      }));
      setResults(items);
      setSelectedIdx(0);
    }).finally(() => setLoading(false));
  }, [debounced]);

  const handleSelect = useCallback((item: SearchResult) => {
    onClose();
    switch (item.type) {
      case 'song': if (item.filePath) onSelectSong(item.filePath); break;
      case 'genre': onSelectGenre(item.label); break;
      case 'mood': onSelectMood(item.label); break;
    }
  }, [onClose, onSelectSong, onSelectGenre, onSelectMood]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx(prev => Math.min(prev + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && results[selectedIdx]) {
      e.preventDefault();
      handleSelect(results[selectedIdx]);
    }
  }, [results, selectedIdx, handleSelect]);

  // Scroll selected item into view
  useEffect(() => {
    const el = scrollRef.current?.querySelector(`[data-idx="${selectedIdx}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx]);

  const typeIcon = (type: string) => {
    switch (type) {
      case 'song': return <IconMusic size={12} />;
      case 'genre': return <IconHash size={12} />;
      case 'mood': return <IconHeart size={12} />;
      default: return null;
    }
  };

  const typeColor = (type: string) => {
    switch (type) {
      case 'genre': return 'cyan';
      case 'mood': return 'pink';
      default: return 'gray';
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={null}
      withCloseButton={false}
      size="md"
      padding={0}
      styles={{ body: { padding: 0 } }}
      data-testid="search-all-modal"
    >
      <Box p="xs">
        <TextInput
          placeholder="Search songs, genres, moods..."
          value={query}
          onChange={e => setQuery(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          leftSection={<IconSearch size={14} />}
          autoFocus
          size="md"
          data-testid="search-all-input"
        />
      </Box>

      <ScrollArea.Autosize mah={400} ref={scrollRef}>
        {results.length === 0 && query.length >= 2 && !loading && (
          <Text size="sm" c="dimmed" ta="center" py="xl">No results</Text>
        )}
        {results.length === 0 && query.length < 2 && (
          <Text size="xs" c="dimmed" ta="center" py="lg">Type at least 2 characters to search</Text>
        )}
        <Stack gap={0}>
          {results.map((item, idx) => (
            <Group
              key={`${item.type}-${item.label}-${idx}`}
              data-idx={idx}
              gap="sm"
              px="sm"
              py={6}
              wrap="nowrap"
              onClick={() => handleSelect(item)}
              style={{
                cursor: 'pointer',
                background: idx === selectedIdx ? 'var(--mantine-color-dark-5)' : undefined,
                borderLeft: idx === selectedIdx ? '3px solid var(--mantine-color-violet-5)' : '3px solid transparent',
              }}
            >
              <Box c={typeColor(item.type)} style={{ flexShrink: 0 }}>{typeIcon(item.type)}</Box>
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm" truncate="end" fw={item.type === 'song' ? 500 : 600}>
                  {item.label}
                </Text>
                {item.sublabel && (
                  <Text size="xs" c="dimmed" truncate="end">{item.sublabel}</Text>
                )}
              </Box>
              {item.meta && <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{item.meta}</Text>}
              {item.count !== undefined && (
                <Badge size="xs" variant="light" color={typeColor(item.type)} style={{ flexShrink: 0 }}>
                  {item.count}
                </Badge>
              )}
              <Badge size="xs" variant="outline" color="dark" style={{ flexShrink: 0 }}>
                {item.type}
              </Badge>
            </Group>
          ))}
        </Stack>
      </ScrollArea.Autosize>
    </Modal>
  );
}
