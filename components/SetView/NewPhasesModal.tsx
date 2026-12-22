import { useState, useCallback } from 'react';
import { Modal, Stack, Checkbox, Button, Group, Text } from '@mantine/core';

interface NewPhasesModalProps {
  opened: boolean;
  phases: string[];
  onConfirm: (selected: string[]) => void;
  onClose: () => void;
}

export function NewPhasesModal({ opened, phases, onConfirm, onClose }: NewPhasesModalProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set(phases));

  const toggle = useCallback((phase: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(phase)) next.delete(phase);
      else next.add(phase);
      return next;
    });
  }, []);

  const handleConfirm = useCallback(() => {
    onConfirm([...selected]);
    onClose();
  }, [selected, onConfirm, onClose]);

  return (
    <Modal opened={opened} onClose={onClose} title="New Phases Discovered" centered size="sm">
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          The following phase tags were found in imported songs. Select which ones to add as columns:
        </Text>
        <Stack gap="xs">
          {phases.map(phase => (
            <Checkbox
              key={phase}
              label={phase}
              checked={selected.has(phase)}
              onChange={() => toggle(phase)}
              data-testid={`new-phase-checkbox-${phase}`}
            />
          ))}
        </Stack>
        <Group justify="flex-end" gap="sm">
          <Button variant="subtle" onClick={onClose} size="sm">Skip</Button>
          <Button onClick={handleConfirm} size="sm" color="violet"
            disabled={selected.size === 0} data-testid="confirm-new-phases">
            Add {selected.size} phase{selected.size !== 1 ? 's' : ''}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
