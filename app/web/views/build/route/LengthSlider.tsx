import { useState } from 'react';
import { usePlan, type Planning } from './planning';

const LIMITS = { min: 30, max: 180, step: 5 };

export const lengthText = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`);

/** How long the route plays. The route follows while the person moves the slider. */
export function LengthSlider({ planning }: { planning: Planning }) {
  const { minutes } = usePlan(planning).wish;
  const [moves, setMoves] = useState(false);
  const end = () => {
    if (moves) planning.shape({}, true);
    setMoves(false);
  };
  return (
    <label className="length">
      <span>Length</span>
      <strong>{lengthText(minutes)}</strong>
      <input
        type="range"
        {...LIMITS}
        value={minutes}
        onChange={(event) => {
          setMoves(true);
          planning.shape({ minutes: event.target.valueAsNumber }, false);
        }}
        onPointerUp={end}
        onKeyUp={end}
        onBlur={end}
      />
    </label>
  );
}
