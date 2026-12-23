import { IconVolume } from '@tabler/icons-react';
import { useState } from 'react';
import { Popover } from '../header/Popover';
import { volume } from '../player/output';
import { m } from '../words';

/** How loud Musicky plays, not how loud the computer is. */
export function Volume() {
  const [value, setValue] = useState(volume.get);
  const change = (next: number) => {
    setValue(next);
    volume.set(next);
  };
  return (
    <Popover className="icon deck-volume" label={m.deck_volume()} aria-label={m.deck_volume_title()} title={m.deck_volume_title()} trigger={<IconVolume size={18} stroke={1.75} />}>
      {() => <input type="range" aria-label={m.deck_volume()} min={0} max={1} step={0.05} value={value} onChange={(event) => change(event.target.valueAsNumber)} />}
    </Popover>
  );
}
