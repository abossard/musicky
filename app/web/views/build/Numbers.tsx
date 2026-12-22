import { bpmText } from '../../../core/bars';
import type { Track } from '../../../core/types';

/** The tempo, the key and the energy of a track in a list. */
export const Numbers = ({ track }: { track: Track }) => (
  <>
    <span>{bpmText(track)} <small>BPM</small></span>
    <small>{track.key ?? 'no key'}, {track.energy == null ? 'no energy' : `energy ${track.energy}`}</small>
  </>
);
