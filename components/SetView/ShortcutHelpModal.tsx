import { Modal, Table, Text, Badge, Group, Stack, Divider } from '@mantine/core';

interface ShortcutHelpProps {
  opened: boolean;
  onClose: () => void;
}

export function ShortcutHelpModal({ opened, onClose }: ShortcutHelpProps) {
  return (
    <Modal opened={opened} onClose={onClose} title="Keyboard Shortcuts" size="md" data-testid="shortcut-help-modal">
      <Stack gap="md">
        <Text size="sm" fw={700} c="violet">Navigation</Text>
        <Table verticalSpacing="xs">
          <Table.Tbody>
            <Row keys="↑ ↓" desc="Move cursor between songs" />
            <Row keys="← →" desc="Move cursor between columns (moves selected songs)" />
            <Row keys="Enter" desc="Select / unselect song under cursor" />
            <Row keys="Shift + ↑↓" desc="Extend selection" />
            <Row keys="Escape" desc="Deselect all" />
          </Table.Tbody>
        </Table>

        <Divider />

        <Text size="sm" fw={700} c="orange">Reordering</Text>
        <Table verticalSpacing="xs">
          <Table.Tbody>
            <Row keys="⌘ + ↑↓" desc="Move song up/down within phase" />
            <Row keys="⌘ + ←→" desc="Move song to adjacent phase" />
          </Table.Tbody>
        </Table>

        <Divider />

        <Text size="sm" fw={700} c="cyan">Tagging</Text>
        <Table verticalSpacing="xs">
          <Table.Tbody>
            <Row keys="1-9" desc="Toggle genre (by number)" />
            <Row keys="Shift + 1-9" desc="Toggle mood (by number)" />
            <Row keys="G" desc="Create new genre" />
            <Row keys="M" desc="Create new mood" />
          </Table.Tbody>
        </Table>

        <Divider />

        <Text size="sm" fw={700} c="cyan">Connections</Text>
        <Table verticalSpacing="xs">
          <Table.Tbody>
            <Row keys="C" desc="Enter / exit connect mode" />
            <Row keys="Enter (connect)" desc="Link focused song to anchor" />
            <Row keys="Shift + Space" desc="Play anchor song (A/B compare)" />
          </Table.Tbody>
        </Table>

        <Divider />

        <Text size="sm" fw={700} c="green">Playback</Text>
        <Table verticalSpacing="xs">
          <Table.Tbody>
            <Row keys="Space" desc="Play / pause" />
            <Row keys="Shift + hover" desc="Preview song from offset" />
            <Row keys="Alt + ←→" desc="Seek ±5 seconds" />
            <Row keys="Alt + ↑↓" desc="Volume up / down" />
          </Table.Tbody>
        </Table>

        <Divider />

        <Text size="sm" fw={700} c="gray">Other</Text>
        <Table verticalSpacing="xs">
          <Table.Tbody>
            <Row keys="?" desc="Show this help" />
            <Row keys="L" desc="Toggle library panel" />
            <Row keys="/" desc="Search songs, genres, moods" />
            <Row keys="I" desc="Import folder" />
            <Row keys="B" desc="Switch moodboard / set" />
            <Row keys="Escape" desc="Clear selection (keep cursor)" />
          </Table.Tbody>
        </Table>
      </Stack>
    </Modal>
  );
}

function Row({ keys, desc }: { keys: string; desc: string }) {
  return (
    <Table.Tr>
      <Table.Td w={140}>
        <Group gap={4}>
          {keys.split(' ').map((k, i) => (
            k === '+' || k === '/' || k === '(locked)'
              ? <Text key={i} size="xs" c="dimmed" span>{k}</Text>
              : <kbd key={i} style={{
                  display: 'inline-block',
                  padding: '2px 7px',
                  fontSize: 11,
                  fontFamily: 'monospace',
                  fontWeight: 600,
                  color: '#fff',
                  background: 'var(--mantine-color-dark-4)',
                  border: '1px solid var(--mantine-color-dark-3)',
                  borderBottom: '2px solid var(--mantine-color-dark-2)',
                  borderRadius: 4,
                  lineHeight: 1.4,
                }}>{k}</kbd>
          ))}
        </Group>
      </Table.Td>
      <Table.Td><Text size="xs">{desc}</Text></Table.Td>
    </Table.Tr>
  );
}
