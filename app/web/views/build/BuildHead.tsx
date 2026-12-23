import { IconArrowsSort, IconClipboardText, IconDots, IconHeadphones, IconLink, IconListCheck, IconPlus, IconRoute, IconTrash, IconWand } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { clock } from '../../../core/bars';
import { count } from '../../../core/session';
import type { TrackId } from '../../../core/types';
import { checkSet, openSongs } from '../../deck/check';
import { useStore } from '../../store';
import { offersText } from './FileLinks';
import { FindSong } from './FindSong';
import { useMenu } from './Menu';
import { shape, useWork } from './look';
import { startTour } from './walk';

export type Mode = 'river' | 'list';

interface BuildHeadProps {
  songs: number;
  /** Seconds of the route. */
  length: number;
  /** The steps of the route that nobody heard yet. */
  toHear: number;
  /** To hear them is the next work. */
  isMain: boolean;
  /** Songs without a way out. 0 until most songs have one. */
  deadEnds: number;
  mode: Mode;
  /** On a small screen, the ways out have their own page. */
  page: 'set' | 'after';
  inSet: ReadonlySet<TrackId>;
  /** Links from files that wait for an answer. */
  offers: number;
  onShow: (mode: Mode, page: 'set' | 'after') => void;
  onDeadEnd: () => void;
  onSong: (id: TrackId, isNew: boolean) => void;
  menu: { order: () => void; draft: () => void; copy: () => void; phase: () => void; clear: () => void; links: () => void };
  /** The button for the live mode. */
  children: ReactNode;
}

export function BuildHead({ songs, length, toHear, isMain, deadEnds, mode, page, inSet, offers, onShow, onDeadEnd, onSong, menu, children }: BuildHeadProps) {
  const [open, openMenu] = useMenu();
  const shaping = useWork((w) => w.shaping);
  const toCheck = useStore((s) => openSongs(s).length);
  return (
    <div className="build-head">
      <span className="dim build-count" role="status">{count(songs, 'song')}, {clock(length)}</span>
      {toHear > 0 && <button className={isMain ? 'go build-hear' : 'build-hear'} onClick={startTour} title="Hear each step of the route that has no link yet. Enter links it, and N goes on."><IconHeadphones size={18} stroke={1.75} /><span>{toHear} <span className="word">{toHear === 1 ? 'change' : 'changes'} </span>to hear</span></button>}
      {deadEnds > 0 && <button className="build-ends" onClick={onDeadEnd} title="Go to the next song without a way out (D)">{count(deadEnds, 'dead end')}</button>}
      <div className="segments build-modes" role="group" aria-label="How the set shows">
        <button aria-pressed={mode === 'river' && page === 'set'} onClick={() => onShow('river', 'set')}>River</button>
        <button aria-pressed={mode === 'list' && page === 'set'} onClick={() => onShow('list', 'set')}>List</button>
        <button className="build-after" aria-pressed={page === 'after'} onClick={() => onShow(mode, 'after')}>After</button>
      </div>
      <FindSong inSet={inSet} onSong={onSong} />
      <button className="build-route" aria-pressed={shaping} onClick={() => { shape(!shaping); onShow(mode, shaping ? 'set' : 'after'); }} aria-label="Find a route" title="Length and energy (W)"><IconRoute size={18} stroke={1.75} /><span className="word">Find a route</span></button>
      {children}
      <button
        className="quiet icon"
        aria-haspopup="menu"
        aria-label="More for this set"
        title="More for this set"
        onClick={(event) =>
          openMenu(event.currentTarget, [
            { label: 'Put in a good order', icon: IconArrowsSort, disabled: songs < 3, run: menu.order },
            { label: 'Draft a new set', icon: IconWand, run: menu.draft },
            { label: toCheck ? `Check the sections of ${count(toCheck, 'song')}` : 'All songs are checked', icon: IconListCheck, disabled: !toCheck, run: checkSet },
            ...(offers ? [{ label: offersText(offers), icon: IconLink, run: menu.links }] : []),
            { label: 'Copy the track list', icon: IconClipboardText, run: menu.copy },
            { label: 'Add a phase', icon: IconPlus, run: menu.phase },
            { label: 'Remove all songs', icon: IconTrash, run: menu.clear },
          ])
        }
      >
        <IconDots size={18} stroke={1.75} />
      </button>
      {open}
    </div>
  );
}
