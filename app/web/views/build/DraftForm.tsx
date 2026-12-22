import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { count } from '../../../core/session';
import { Canvas } from '../../Canvas';
import { firstInDialog } from '../../focus';
import { act, load, notify, scopeTracks, useStore } from '../../store';
import { draft, estimateCount, LIMITS, type Goal } from './draft';
import './DraftForm.css';
import { drawCurve, plannedPoints } from './drawCurve';

const START: Record<Goal['unit'], Goal> = { minutes: { amount: 60, unit: 'minutes' }, tracks: { amount: 12, unit: 'tracks' } };

/** Asks for the length and makes a first set from the folders of the session. */
export function DraftForm({ onDone }: { onDone?: () => void }) {
  const tracks = useStore((s) => s.tracks);
  const scope = useStore((s) => s.session.state.scope);
  const phases = useStore((s) => s.session.state.phases);
  const pool = useMemo(() => scopeTracks().filter((t) => !t.missing), [tracks, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const [goal, setGoal] = useState(START.minutes);
  const { min, max } = LIMITS[goal.unit];
  const known = goal.amount >= min && goal.amount <= max;
  const planned = known ? Math.min(pool.length, estimateCount(goal, pool)) : 0;
  const draw = useCallback((canvas: HTMLCanvasElement) => drawCurve(canvas, plannedPoints(planned, phases), []), [planned, phases]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const set = draft(goal, pool, phases, Math.random());
    if (!set.length) return notify('Musicky found no tracks for a set. Add folders in Collect.', true);
    act({ type: 'replaceSet', set });
    load(set[0].id);
    onDone?.();
  };

  return (
    <form className="draft" onSubmit={submit}>
      <div className="row">
        <label htmlFor="draft-amount">Length</label>
        <input
          id="draft-amount"
          ref={firstInDialog}
          type="number"
          required
          min={min}
          max={max}
          value={goal.amount || ''}
          onChange={(event) => setGoal({ ...goal, amount: event.target.valueAsNumber || 0 })}
        />
        <div className="segments" role="group" aria-label="Unit of the length">
          {(['minutes', 'tracks'] as const).map((unit) => (
            <button key={unit} type="button" aria-pressed={goal.unit === unit} onClick={() => goal.unit !== unit && setGoal(START[unit])}>
              {unit}
            </button>
          ))}
        </div>
      </div>
      <small>
        {known
          ? `About ${count(planned, 'track')}, from ${count(pool.length, 'track')} in ${scope.length ? count(scope.length, 'folder') : 'all folders'}.`
          : `Use a number from ${min} to ${max}.`}
      </small>
      <Canvas draw={draw} role="img" aria-label="Energy goal: a slow rise, a peak, and a soft landing" />
      <button className="go" disabled={!pool.length}>Draft a set for me</button>
    </form>
  );
}
