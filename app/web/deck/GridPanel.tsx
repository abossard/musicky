import { IconArrowBackUp, IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react';
import { useEffect, type ReactNode } from 'react';
import { changeGrid, type GridChange } from '../../core/edits';
import { compareGrids, differenceWords } from '../../core/gridDifference';
import type { Track } from '../../core/types';
import { player } from '../player';
import { changedOf, sourceOf, useStore } from '../store';
import { bringBack, setGrid } from './edit';
import { editing, type Clicks } from './editing';
import { barStartsAt, fromVirtualDj, withTempo } from './grids';
import { positionOf } from './position';
import { m, numberText, textOf } from '../words';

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
  const isSame = !!virtualDjGrid && compareGrids(grid, virtualDjGrid, track.duration).same;
  return (
    <div className="deck-row" role="group" aria-label={m.deck_beat_grid()}>
      <Group name={m.deck_bar_one()}>
        <button className="icon" aria-label={m.deck_bar_one_earlier()} title={m.deck_one_beat_earlier()} onClick={move({ beats: -1 })}><IconChevronLeft size={18} stroke={1.75} /></button>
        <button title={m.deck_set_here_title()} onClick={() => setGrid(track, barStartsAt(grid, positionOf(track)))}>{m.deck_set_here()}</button>
        <button className="icon" aria-label={m.deck_bar_one_later()} title={m.deck_one_beat_later()} onClick={move({ beats: 1 })}><IconChevronRight size={18} stroke={1.75} /></button>
      </Group>
      <Group name={m.deck_all_beats()}>
        {[-10, -1, 1, 10].map((ms) => (
          <button key={ms} aria-label={ms > 0 ? m.deck_beats_later({ ms }) : m.deck_beats_earlier({ ms: -ms })} title={ms > 0 ? m.deck_later() : m.deck_earlier()} onClick={move({ seconds: ms / 1000 })}>
            {ms === 10 ? m.deck_ms({ value: `+${ms}` }) : ms > 0 ? `+${ms}` : `\u2212${-ms}`}
          </button>
        ))}
      </Group>
      <Group name={m.deck_tempo()}>
        <button onClick={() => setGrid(track, withTempo(grid, grid.bpm / 2, positionOf(track)))}>{m.deck_half()}</button>
        <button onClick={() => setGrid(track, withTempo(grid, grid.bpm * 2, positionOf(track)))}>{m.deck_double()}</button>
      </Group>
      <Group name={m.deck_clicks()}>
        {([['off', m.deck_off()], ['shown', virtualDjGrid ? 'Musicky' : m.deck_on()], ['virtualdj', 'VirtualDJ']] as const).map(([value, name]) => (value !== 'virtualdj' || virtualDjGrid) && (
          <button key={value} aria-pressed={clicks === value} onClick={() => editing.open({ is: 'grid', clicks: value })}>{name}</button>
        ))}
      </Group>
      {virtualDjGrid && (
        <button className="grid-take" disabled={isSame} onClick={() => setGrid(track, fromVirtualDj(virtualDjGrid))}>
          {m.deck_use_virtualdj_grid()}
          <small className="cut">{textOf(differenceWords(grid, virtualDjGrid, track.duration))}</small>
        </button>
      )}
      <button className="quiet grid-original" disabled={!isChanged} title={m.deck_analysis_bpm({ bpm: numberText((sourceOf(track.id) ?? track).grid.bpm, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })} onClick={() => bringBack(track, 'grid')}>
        <IconArrowBackUp size={18} stroke={1.75} /> <span className="word">{m.deck_original()}</span>
      </button>
      <button className="quiet icon push" aria-label={m.app_close()} title={m.deck_close_key()} onClick={editing.close}>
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
