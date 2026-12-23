import { IconWaveSine } from '@tabler/icons-react';
import type { Track } from '../../core/types';
import { useWaveWish } from '../waveWish';
import { m } from '../words';

/** For a track with only one value for each bar: the wish for the full waveform. */
export function FullWave({ track }: { track: Track }) {
  const open = useWaveWish(track);
  if (!open) return null;
  const { wish, make, always, setAlways } = open;
  const hint = wish.is === 'failed' ? wish.problem : m.deck_wave_title();
  return (
    <div className="full-wave" data-is={wish.is}>
      {wish.is === 'making' ? (
        <span role="status">{m.deck_wave_making()}</span>
      ) : (
        <button title={hint} onClick={make}>
          <IconWaveSine size={18} stroke={1.75} />
          {wish.is === 'failed' ? m.deck_wave_retry() : m.deck_wave_make()}
        </button>
      )}
      <label className="check" title={m.deck_wave_always_title()}>
        <input type="checkbox" checked={always} onChange={(event) => setAlways(event.target.checked)} />
        {m.deck_wave_always()}
      </label>
    </div>
  );
}
