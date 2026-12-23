import { IconWaveSine } from '@tabler/icons-react';
import type { Track } from '../../core/types';
import { useWaveWish } from '../waveWish';

/** For a track with only one value for each bar: the wish for the full waveform. */
export function FullWave({ track }: { track: Track }) {
  const open = useWaveWish(track);
  if (!open) return null;
  const { wish, make, always, setAlways } = open;
  return (
    <div className="full-wave" data-is={wish.is}>
      {wish.is === 'making' ? (
        <span role="status">Musicky listens to the stems. This can take a minute.</span>
      ) : (
        <button title={wish.is === 'failed' ? wish.problem : 'Show single kicks and each phrase of the voice'} onClick={make}>
          <IconWaveSine size={18} stroke={1.75} />
          {wish.is === 'failed' ? 'Try the full waveform again' : 'Make the full waveform'}
        </button>
      )}
      <label className="check" title="Musicky makes the full waveform of each track that you open">
        <input type="checkbox" checked={always} onChange={(event) => setAlways(event.target.checked)} />
        Always
      </label>
    </div>
  );
}
