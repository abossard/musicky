import { barAt, barTime } from '../../../../core/bars';
import { fitInside, type Change } from '../../../../core/change';
import type { Track } from '../../../../core/types';
import type { ChangePart } from '../../../wave';

/** A drag goes in whole phrases of four bars. With Shift, it goes bar by bar. */
export const PHRASE = 4;

/**
 * The change after a drag by this number of bars to the right. `part` is what the person holds.
 * A song moves under the change, so the bars where both play stay in their place on the screen. An edge makes the change longer or shorter.
 */
export function moved(from: Track, to: Track, change: Change, part: ChangePart, by: number, step: number): Change {
  const bars = Math.round(by / step) * step;
  if (!bars) return change;
  switch (part) {
    case 'from':
      return fitInside(from, to, { ...change, out: change.out - bars });
    case 'to':
      return fitInside(from, to, { ...change, in: change.in - bars * change.fold });
    case 'end':
      return fitInside(from, to, { ...change, bars: change.bars + bars });
    case 'start': {
      // The end stays where it is, so the change cannot start before the first bar of the second song or later than its own end.
      const most = Math.min(change.out, change.in / change.fold);
      const start = Math.max(-most, Math.min(change.bars - 1, bars));
      const next = fitInside(from, to, { ...change, out: change.out + start, in: change.in + start * change.fold, bars: change.bars - start });
      return next.bars === change.bars - start ? next : change;
    }
  }
}

/** The change as the link keeps it: in seconds of the files, so it stays right when a beat grid changes. */
export const placesOf = (from: Track, to: Track, { out, in: start, bars }: Change) => ({ out: barTime(from.grid, out), in: barTime(to.grid, start), bars });

/** The second of the first song at the place that the person hears, also when only the second song sounds. */
export function inFirstSong(from: Track, to: Track, change: Change, id: string | null, seconds: number): number {
  if (id !== to.id) return seconds;
  return barTime(from.grid, change.out + (barAt(to.grid, seconds) - change.in) / change.fold);
}
