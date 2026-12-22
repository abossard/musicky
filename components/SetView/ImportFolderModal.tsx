import { useState, useCallback, useRef, useEffect } from 'react';
import { Modal, Stack, TextInput, Button, Text, Group, Progress, Badge } from '@mantine/core';
import { IconFolder, IconRefresh } from '@tabler/icons-react';
import { onGetBaseFolder, onSetBaseFolder, onScanLibrary } from '../Moodboard/MoodboardPage.telefunc';

interface ImportFolderModalProps {
  opened: boolean;
  onClose: () => void;
  onImportComplete: () => void;
}

export function ImportFolderModal({ opened, onClose, onImportComplete }: ImportFolderModalProps) {
  const [folderPath, setFolderPath] = useState('');
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<{
    totalFiles: number;
    newFiles: number;
    tagsDiscovered: number;
    errors: { filePath: string; error: string }[];
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (opened) {
      setResult(null);
      setScanning(false);
      onGetBaseFolder().then(folder => {
        if (folder) setFolderPath(folder);
      });
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [opened]);

  const handleScan = useCallback(async () => {
    if (!folderPath.trim()) return;
    setScanning(true);
    setResult(null);
    try {
      // Set folder first if different from current
      await onSetBaseFolder(folderPath.trim());
      const scanResult = await onScanLibrary();
      setResult(scanResult);
      onImportComplete();
    } catch (e: any) {
      setResult({
        totalFiles: 0,
        newFiles: 0,
        tagsDiscovered: 0,
        errors: [{ filePath: '', error: e.message || 'Scan failed' }],
      });
    } finally {
      setScanning(false);
    }
  }, [folderPath, onImportComplete]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Import Music Folder"
      size="md"
      centered
    >
      <Stack gap="md">
        <TextInput
          ref={inputRef}
          label="Folder path"
          placeholder="/path/to/your/music"
          leftSection={<IconFolder size={14} />}
          value={folderPath}
          onChange={e => setFolderPath(e.currentTarget.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleScan(); }}
          disabled={scanning}
        />

        <Text size="xs" c="dimmed">
          All MP3 files in this folder (and subfolders) will be scanned. Songs with phase/mood/genre hashtags in their ID3 comments will be auto-tagged.
        </Text>

        <Button
          onClick={handleScan}
          loading={scanning}
          leftSection={<IconRefresh size={14} />}
          disabled={!folderPath.trim()}
        >
          {scanning ? 'Scanning...' : 'Scan & Import'}
        </Button>

        {scanning && (
          <Progress value={100} animated color="violet" size="sm" />
        )}

        {result && (
          <Stack gap="xs">
            <Group gap="xs">
              <Badge color="green" variant="light">{result.totalFiles} files</Badge>
              <Badge color="violet" variant="light">{result.newFiles} new</Badge>
              <Badge color="cyan" variant="light">{result.tagsDiscovered} tags found</Badge>
            </Group>
            {result.errors.length > 0 && (
              <Text size="xs" c="red">
                {result.errors.length} error{result.errors.length > 1 ? 's' : ''} during scan
              </Text>
            )}
            {result.newFiles > 0 && (
              <Text size="xs" c="green">
                Songs with phase tags have been auto-assigned to phases.
              </Text>
            )}
            <Button variant="subtle" size="xs" onClick={onClose}>Done</Button>
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
