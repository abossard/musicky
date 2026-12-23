import type { Track } from '../../../core/types';
import { bpmText, m } from '../../words';

/** The tempo, the key and the energy of a track in a list. */
export const Numbers = ({ track }: { track: Track }) => (
  <>
    <span>{bpmText(track)} <small>{m.build_bpm()}</small></span>
    <small>{m.build_key_and_energy({ key: track.key ?? m.build_no_key(), energy: track.energy == null ? m.build_no_energy() : m.deck_energy({ energy: track.energy }) })}</small>
  </>
);
