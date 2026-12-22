import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { PhaseColumn } from './PhaseColumn';
import type { SongCardData } from './SongCard';

interface SortablePhaseColumnProps {
  phase: string;
  sortableId?: string;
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
}

function SortablePhaseColumnInner(props: SortablePhaseColumnProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.sortableId || props.phase });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    flex: '1 1 0',
    minWidth: 200,
    maxWidth: 320,
    display: 'flex',
    flexDirection: 'column',
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      <PhaseColumn
        {...props}
        dragListeners={listeners}
      />
    </div>
  );
}

export const SortablePhaseColumn = React.memo(SortablePhaseColumnInner);
