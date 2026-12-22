import { useState, useEffect, useRef } from 'react';
import { Group, Text, Box } from '@mantine/core';

interface ShortcutHintOverlayProps {
  hasSelection: boolean;
  connectMode: boolean;
  hasCursor: boolean;
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd style={{
      display: 'inline-block',
      padding: '1px 5px',
      fontSize: 10,
      fontFamily: 'monospace',
      fontWeight: 600,
      color: 'var(--mantine-color-gray-3)',
      background: 'var(--mantine-color-dark-5)',
      border: '1px solid var(--mantine-color-dark-4)',
      borderBottom: '2px solid var(--mantine-color-dark-3)',
      borderRadius: 3,
      lineHeight: 1.4,
    }}>
      {children}
    </kbd>
  );
}

function Hint({ keys, label }: { keys: string; label: string }) {
  return (
    <Group gap={3} wrap="nowrap">
      <Kbd>{keys}</Kbd>
      <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{label}</Text>
    </Group>
  );
}

export function ShortcutHintOverlay({ hasSelection, connectMode, hasCursor }: ShortcutHintOverlayProps) {
  const [visible, setVisible] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Show on any keypress, fade after 3s
  useEffect(() => {
    if (dismissed) return;
    const show = () => {
      setVisible(true);
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
      fadeTimer.current = setTimeout(() => setVisible(false), 3000);
    };
    document.addEventListener('keydown', show);
    // Start fade timer on mount
    fadeTimer.current = setTimeout(() => setVisible(false), 3000);
    return () => {
      document.removeEventListener('keydown', show);
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    };
  }, [dismissed]);

  if (dismissed) return null;

  const hints = connectMode
    ? [
        { keys: 'Enter', label: 'Link' },
        { keys: 'Esc', label: 'Exit' },
        { keys: '⇧Space', label: 'A/B' },
      ]
    : hasSelection
    ? [
        { keys: '⌘↑↓', label: 'Reorder' },
        { keys: '⌘←→', label: 'Move Phase' },
        { keys: '1-9', label: 'Genre' },
        { keys: '⇧1-9', label: 'Mood' },
        { keys: 'Esc', label: 'Deselect' },
      ]
    : [
        { keys: '?', label: 'Help' },
        { keys: '↑↓', label: 'Navigate' },
        { keys: 'Enter', label: 'Select' },
        { keys: '←→', label: 'Phases' },
        { keys: '/', label: 'Search' },
        { keys: 'I', label: 'Import' },
      ];

  return (
    <Box
      style={{
        position: 'fixed',
        bottom: 64,
        right: 16,
        zIndex: 100,
        opacity: visible ? 0.85 : 0,
        transition: 'opacity 0.4s ease',
        pointerEvents: visible ? 'auto' : 'none',
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        borderRadius: 8,
        padding: '6px 12px',
        border: '1px solid var(--mantine-color-dark-4)',
      }}
      onDoubleClick={() => setDismissed(true)}
    >
      <Group gap={12} wrap="nowrap">
        {hints.map(h => (
          <Hint key={h.keys} keys={h.keys} label={h.label} />
        ))}
      </Group>
    </Box>
  );
}
