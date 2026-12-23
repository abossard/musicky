import { IconArrowsSort, IconClipboardText, IconDots, IconHeadphones, IconLink, IconListCheck, IconPlus, IconRoute, IconTrash, IconWand } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { clock } from '../../../core/bars';
import type { TrackId } from '../../../core/types';
import { checkSet, openSongs } from '../../deck/check';
import { useStore } from '../../store';
import { offersText } from './FileLinks';
import { FindSong } from './FindSong';
import { useMenu } from './Menu';
import { shape, useWork } from './look';
import { startTour } from './walk';
import { m } from '../../words';
import { Rich } from '../../Rich';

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
      <span className="dim build-count" role="status">{m.build_set_length({ count: songs, time: clock(length) })}</span>
      {toHear > 0 && <button className={isMain ? 'go build-hear' : 'build-hear'} onClick={startTour} title={m.build_preview_open_title()}><IconHeadphones size={18} stroke={1.75} /><span><Rich text={m.build_open_transitions({ count: toHear })} parts={{ w: (word) => <span className="word">{word}</span> }} /></span></button>}
      {deadEnds > 0 && <button className="build-ends" onClick={onDeadEnd} title={m.build_no_next_title()}>{m.build_no_next_count({ count: deadEnds })}</button>}
      <div className="segments build-modes" role="group" aria-label={m.build_set_view()}>
        <button aria-pressed={mode === 'river' && page === 'set'} onClick={() => onShow('river', 'set')}>{m.build_flow()}</button>
        <button aria-pressed={mode === 'list' && page === 'set'} onClick={() => onShow('list', 'set')}>{m.build_list()}</button>
        <button className="build-after" aria-pressed={page === 'after'} onClick={() => onShow(mode, 'after')}>{m.build_next()}</button>
      </div>
      <FindSong inSet={inSet} onSong={onSong} />
      <button className="build-route" aria-pressed={shaping} onClick={() => { shape(!shaping); onShow(mode, shaping ? 'set' : 'after'); }} aria-label={m.build_plan_set()} title={m.build_length_energy_title()}><IconRoute size={18} stroke={1.75} /><span className="word">{m.build_plan_set()}</span></button>
      {children}
      <button
        className="quiet icon"
        aria-haspopup="menu"
        aria-label={m.build_set_menu()}
        title={m.build_set_menu()}
        onClick={(event) =>
          openMenu(event.currentTarget, [
            { label: m.build_arrange_set(), icon: IconArrowsSort, disabled: songs < 3, run: menu.order },
            { label: m.build_draft_new_set(), icon: IconWand, run: menu.draft },
            { label: toCheck ? m.build_confirm_sections({ count: toCheck }) : m.deck_sections_all_confirmed(), icon: IconListCheck, disabled: !toCheck, run: checkSet },
            ...(offers ? [{ label: offersText(offers), icon: IconLink, run: menu.links }] : []),
            { label: m.build_copy_tracklist(), icon: IconClipboardText, run: menu.copy },
            { label: m.build_add_phase(), icon: IconPlus, run: menu.phase },
            { label: m.build_clear_set(), icon: IconTrash, run: menu.clear },
          ])
        }
      >
        <IconDots size={18} stroke={1.75} />
      </button>
      {open}
    </div>
  );
}
