import { useState, useEffect, useCallback } from 'react';
import { Menu, ActionIcon, Text, TextInput, Group, Badge, Tooltip } from '@mantine/core';
import { IconPlaylist, IconPlus, IconTrash, IconEdit, IconCheck, IconX } from '@tabler/icons-react';
import { onGetSets, onCreateSet, onRenameSet, onDeleteSet } from './SetView.telefunc';

interface SetInfo {
  id: number;
  name: string;
}

interface SetSelectorProps {
  activeSetId: number | null;
  onSelectSet: (id: number | null) => void;
}

export function SetSelector({ activeSetId, onSelectSet }: SetSelectorProps) {
  const [sets, setSets] = useState<SetInfo[]>([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadSets = useCallback(async () => {
    const data = await onGetSets();
    setSets(data);
  }, []);

  useEffect(() => { loadSets(); }, [loadSets]);

  const handleCreate = useCallback(async () => {
    if (!newName.trim()) return;
    const set = await onCreateSet(newName.trim());
    setNewName('');
    setCreating(false);
    await loadSets();
    onSelectSet(set.id);
  }, [newName, loadSets, onSelectSet]);

  const handleRename = useCallback(async (id: number) => {
    if (!renameValue.trim()) return;
    await onRenameSet(id, renameValue.trim());
    setRenamingId(null);
    setRenameValue('');
    await loadSets();
  }, [renameValue, loadSets]);

  const handleDelete = useCallback(async (id: number) => {
    await onDeleteSet(id);
    if (activeSetId === id) onSelectSet(null);
    await loadSets();
  }, [activeSetId, onSelectSet, loadSets]);

  const activeSet = sets.find(s => s.id === activeSetId);

  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <Tooltip label="Switch set">
          <ActionIcon size="sm" variant={activeSetId ? 'filled' : 'subtle'} color={activeSetId ? 'violet' : undefined}>
            <IconPlaylist size={14} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown style={{ minWidth: 220 }}>
        <Menu.Label>Sets</Menu.Label>
        <Menu.Item
          onClick={() => onSelectSet(null)}
          rightSection={!activeSetId ? <Badge size="xs" color="violet">active</Badge> : null}
        >
          All Songs
        </Menu.Item>
        {sets.map(s => (
          <Group key={s.id} gap={0} wrap="nowrap" style={{ width: '100%' }}>
            {renamingId === s.id ? (
              <TextInput
                size="xs"
                value={renameValue}
                onChange={e => setRenameValue(e.currentTarget.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleRename(s.id);
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                autoFocus
                rightSection={
                  <ActionIcon size="xs" onClick={() => handleRename(s.id)}><IconCheck size={10} /></ActionIcon>
                }
                style={{ flex: 1 }}
              />
            ) : (
              <Menu.Item
                onClick={() => onSelectSet(s.id)}
                rightSection={
                  <Group gap={2}>
                    {activeSetId === s.id && <Badge size="xs" color="violet">active</Badge>}
                    <ActionIcon size="xs" variant="subtle" onClick={(e) => { e.stopPropagation(); setRenamingId(s.id); setRenameValue(s.name); }}>
                      <IconEdit size={10} />
                    </ActionIcon>
                    <ActionIcon size="xs" variant="subtle" color="red" onClick={(e) => { e.stopPropagation(); handleDelete(s.id); }}>
                      <IconTrash size={10} />
                    </ActionIcon>
                  </Group>
                }
                style={{ flex: 1 }}
              >
                {s.name}
              </Menu.Item>
            )}
          </Group>
        ))}
        <Menu.Divider />
        {creating ? (
          <Group gap={4} px="xs" py={4}>
            <TextInput
              size="xs"
              placeholder="Set name..."
              value={newName}
              onChange={e => setNewName(e.currentTarget.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleCreate();
                if (e.key === 'Escape') setCreating(false);
              }}
              autoFocus
              style={{ flex: 1 }}
            />
            <ActionIcon size="xs" onClick={handleCreate}><IconCheck size={10} /></ActionIcon>
            <ActionIcon size="xs" onClick={() => setCreating(false)}><IconX size={10} /></ActionIcon>
          </Group>
        ) : (
          <Menu.Item leftSection={<IconPlus size={12} />} onClick={() => setCreating(true)}>
            New Set
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
