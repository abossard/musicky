import { IconVolume } from '@tabler/icons-react';
import { useState } from 'react';
import { Popover } from '../header/Popover';
import { volume } from '../player/output';

/** How loud Musicky plays, not how loud the computer is. */
export function Volume() {
  const [value, setValue] = useState(volume.get);
  const change = (next: number) => {
    setValue(next);
    volume.set(next);
  };
  return (
    <Popover className="icon deck-volume" label="Volume" aria-label="Volume of Musicky" title="Volume of Musicky" trigger={<IconVolume size={18} stroke={1.75} />}>
      {() => <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={value} onChange={(event) => change(event.target.valueAsNumber)} />}
    </Popover>
  );
}
