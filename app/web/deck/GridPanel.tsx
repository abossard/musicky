import { IconArrowBackUp, IconArrowRight, IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react';
import { useEffect, type ReactNode } from 'react';
import { changeGrid, type GridChange } from '../../core/edits';
import type { Track } from '../../core/types';
import { player } from '../player';
import { changedOf, sourceOf, useStore } from '../store';
import { bringBack, setGrid } from './edit';
import { editing, type Clicks } from './editing';
import { barStartsAt, differenceWords, fromVirtualDj, withTempo } from './grids';
import { positionOf } from './position';

/** The row above the picture while the beat grid is open. Clicks on the beats tell the ear what the lines tell the eye. */
export function GridPanel({ track, clicks }: { track: Track; clicks: Clicks }) {
  const { grid, virtualDjGrid } = track;
  const heard = clicks === 'shown' ? grid : clicks === 'virtualdj' && virtualDjGrid ? { ...virtualDjGrid, confidence: null } : null;
  const { period, firstDownbeat } = heard ?? {};
  useEffect(() => {
    player.setClicks(heard);
    // The same beats in a new object are the same clicks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, firstDownbeat]);
  useEffect(() => () => player.setClicks(null), []);

  const move = (change: GridChange) => () => setGrid(track, changeGrid(grid, change));
  const isChanged = useStore(() => changedOf(track.id).includes('grid'));
  const isSame = !!virtualDjGrid && differenceWords(grid, virtualDjGrid, track.duration) === 'the same beats';
  return (
    <div className="deck-row" role="group" aria-label="Beat grid">
      <Group name="Bar 1">
        <button className="icon" aria-label="Bar 1 is one beat earlier" title="One beat earlier" onClick={move({ beats: -1 })}><IconChevronLeft size={18} stroke={1.75} /></button>
        <button title="The beat at the playhead is the first beat of a bar (B)" onClick={() => setGrid(track, barStartsAt(grid, positionOf(track)))}>is here</button>
        <button className="icon" aria-label="Bar 1 is one beat later" title="One beat later" onClick={move({ beats: 1 })}><IconChevronRight size={18} stroke={1.75} /></button>
      </Group>
      <Group name="All beats, in ms">
        {[-10, -1, 1, 10].map((ms) => (
          <button key={ms} aria-label={`All beats ${Math.abs(ms)} milliseconds ${ms > 0 ? 'later' : 'earlier'}`} title={ms > 0 ? 'Later' : 'Earlier'} onClick={move({ seconds: ms / 1000 })}>
            {ms > 0 ? `+${ms}` : `\u2212${-ms}`}
          </button>
        ))}
      </Group>
      <Group name="Tempo">
        <button onClick={() => setGrid(track, withTempo(grid, grid.bpm / 2, positionOf(track)))}>Half</button>
        <button onClick={() => setGrid(track, withTempo(grid, grid.bpm * 2, positionOf(track)))}>Double</button>
      </Group>
      <Group name="Clicks">
        {([['off', 'Off'], ['shown', virtualDjGrid ? 'Musicky' : 'On'], ['virtualdj', 'VirtualDJ']] as const).map(([value, name]) => (value !== 'virtualdj' || virtualDjGrid) && (
          <button key={value} aria-pressed={clicks === value} onClick={() => editing.open({ is: 'grid', clicks: value })}>{name}</button>
        ))}
      </Group>
      {virtualDjGrid && (
        <button className="grid-take" disabled={isSame} onClick={() => setGrid(track, fromVirtualDj(virtualDjGrid))}>
          <IconArrowRight size={18} stroke={1.75} />
          <span>Use the beat grid of VirtualDJ</span>
          <small>{differenceWords(grid, virtualDjGrid, track.duration)}</small>
        </button>
      )}
      <button className="quiet" disabled={!isChanged} title={`The analysis says ${sourceOf(track.id)?.grid.bpm.toFixed(1)} BPM`} onClick={() => bringBack(track, 'grid')}>
        <IconArrowBackUp size={18} stroke={1.75} /> Original
      </button>
      <button className="quiet icon push" aria-label="Close" title="Close (Escape)" onClick={editing.close}>
        <IconX size={18} stroke={1.75} />
      </button>
    </div>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="deck-group" role="group" aria-label={name}>
      <small>{name}</small>
      <span className="segments">{children}</span>
    </div>
  );
}
