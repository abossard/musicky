import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Modal, TextInput, Stack, Group, Text, UnstyledButton, Badge, ScrollArea, ActionIcon } from '@mantine/core';
import { IconSearch, IconPlus, IconTrash } from '@tabler/icons-react';
import { onGetSets, onCreateSet, onDeleteSet } from './SetView.telefunc';

interface MoodboardSwitcherProps {
  opened: boolean;
  onClose: () => void;
  activeSetId: number | null;
  onSelectSet: (id: number | null) => void;
}

interface SetItem {
  id: number;
  name: string;
  description: string | null;
  updatedAt: string;
}

function relativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr + 'Z').getTime();
  const diffMs = now - then;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

export function MoodboardSwitcher({ opened, onClose, activeSetId, onSelectSet }: MoodboardSwitcherProps) {
  const [sets, setSets] = useState<SetItem[]>([]);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (opened) {
      onGetSets().then(setSets);
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [opened]);

  const filtered = useMemo(() => {
    if (!query.trim()) return sets;
    const q = query.toLowerCase();
    return sets.filter(s => s.name.toLowerCase().includes(q));
  }, [sets, query]);

  const handleSelect = useCallback((id: number | null) => {
    onSelectSet(id);
    onClose();
  }, [onSelectSet, onClose]);

  const handleCreate = useCallback(async () => {
    const name = query.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const newSet = await onCreateSet(name);
      onSelectSet(newSet.id);
      onClose();
    } finally {
      setCreating(false);
    }
  }, [query, creating, onSelectSet, onClose]);

  const handleDelete = useCallback(async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    await onDeleteSet(id);
    if (activeSetId === id) onSelectSet(null);
    const updated = await onGetSets();
    setSets(updated);
  }, [activeSetId, onSelectSet]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && filtered.length === 1) {
      handleSelect(filtered[0].id);
    }
  }, [filtered, handleSelect]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Switch Moodboard"
      size="sm"
      centered
      withCloseButton
    >
      <Stack gap="sm">
        <TextInput
          ref={inputRef}
          placeholder="Search moodboards..."
          leftSection={<IconSearch size={14} />}
          value={query}
          onChange={e => setQuery(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          size="sm"
          data-testid="moodboard-switcher-input"
        />

        <ScrollArea.Autosize mah={400}>
          <Stack gap={2}>
            {/* All Songs option */}
            <UnstyledButton
              onClick={() => handleSelect(null)}
              px="sm"
              py={6}
              style={{
                borderRadius: 6,
                background: activeSetId === null ? 'rgba(124, 58, 237, 0.1)' : undefined,
              }}
              data-testid="moodboard-switcher-all"
            >
              <Group justify="space-between">
                <Text size="sm" fw={activeSetId === null ? 700 : 400}>All Songs</Text>
                {activeSetId === null && <Badge size="xs" color="violet">active</Badge>}
              </Group>
            </UnstyledButton>

            {filtered.map(s => (
              <UnstyledButton
                key={s.id}
                onClick={() => handleSelect(s.id)}
                px="sm"
                py={6}
                style={{
                  borderRadius: 6,
                  background: activeSetId === s.id ? 'rgba(124, 58, 237, 0.1)' : undefined,
                }}
                data-testid="moodboard-switcher-item"
              >
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm" fw={activeSetId === s.id ? 700 : 400} truncate>
                    {s.name}
                  </Text>
                  <Group gap={6} wrap="nowrap">
                    {activeSetId === s.id && <Badge size="xs" color="violet">active</Badge>}
                    <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                      {relativeTime(s.updatedAt)}
                    </Text>
                    <ActionIcon size="xs" variant="subtle" color="red" onClick={(e) => handleDelete(s.id, e)}
                      data-testid="moodboard-switcher-delete">
                      <IconTrash size={12} />
                    </ActionIcon>
                  </Group>
                </Group>
              </UnstyledButton>
            ))}

            {filtered.length === 0 && query.trim() && (
              <UnstyledButton
                onClick={handleCreate}
                px="sm"
                py={8}
                style={{ borderRadius: 6 }}
                data-testid="moodboard-switcher-create"
              >
                <Group gap={6}>
                  <IconPlus size={14} />
                  <Text size="sm">Create "{query.trim()}"</Text>
                </Group>
              </UnstyledButton>
            )}
          </Stack>
        </ScrollArea.Autosize>
      </Stack>
    </Modal>
  );
}
