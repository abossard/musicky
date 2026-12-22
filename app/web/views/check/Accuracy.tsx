import { useCallback, useEffect, useState } from 'react';
import { count } from '../../../core/session';
import type { Accuracy as Measured } from '../../../core/types';
import { api } from '../../api';
import { useJobEnd } from '../collect/useJobEnd';
import { Trend } from './Trend';

const percent = (share: number) => `${Math.round(share * 100)}%`;

const bandName = (band: string) => {
  const [from, to] = band.split('-');
  if (from === '0') return `Less than ${to}% sure`;
  return to === '100' ? `${from}% sure or more` : `${from}% to ${to}% sure`;
};

/** The last known numbers. They stay on the screen while Musicky counts again. */
let known: Measured | null = null;

/** "When Musicky is sure, is it right?" `moment` changes when the numbers can be different. */
export function Accuracy({ moment }: { moment: string }) {
  const [accuracy, setAccuracy] = useState(known);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api.accuracy().then(
        (next) => {
          known = next;
          setAccuracy(next);
          setError(null);
        },
        (failure: Error) => setError(failure.message),
      ),
    [],
  );
  useEffect(() => void load(), [load, moment]);
  useJobEnd(() => void load());

  return (
    <aside className="accuracy scroll" aria-labelledby="accuracy-title">
      <h3 id="accuracy-title">When Musicky is sure, is it right?</h3>
      {accuracy ? <Numbers accuracy={accuracy} /> : <p className="dim" role="status">{error ?? 'Musicky compares your answers with the analysis. After a start, this can take a minute.'}</p>}
    </aside>
  );
}

function Numbers({ accuracy: { answers, tracks, bands, coverage, target, reviewer, rounds } }: { accuracy: Measured }) {
  const sure = bands.at(-1);
  if (!answers) return <p className="dim">Answer some questions first. Then you see here how often Musicky is right.</p>;
  return (
    <>
      <dl className="meter">
        {bands.map((band) => (
          <Row key={band.band} name={bandName(band.band)} share={band.exact} goal={band === sure ? target.sureExact : null} value={band.exact == null ? 'no answers' : `${percent(band.exact)} of ${band.answers}`} />
        ))}
      </dl>
      <p>
        {sure?.exact == null
          ? 'You did not check a statement yet where Musicky is 95% sure or more.'
          : `When Musicky is 95% sure or more, it is right in ${percent(sure.exact)} of ${count(sure.answers, 'answer')}. The goal is ${percent(target.sureExact)}.`}
      </p>
      <dl className="meter">
        <Row name="How often it is so sure" share={coverage} goal={target.coverage} value={coverage == null ? 'not known' : percent(coverage)} />
      </dl>
      <p className="dim">
        {target.met ? 'Musicky reached both goals.' : `The dashed lines show the goals: ${percent(target.sureExact)} right, and so sure in ${percent(target.coverage)} of all statements.`}
      </p>
      <Trend rounds={rounds} />
      <p className="dim">
        You gave {count(answers, 'answer')} on {count(tracks, 'track')}.
        {reviewer.same != null && ` Musicky asked ${count(reviewer.repeats, 'question')} two times. You gave the same answer again in ${percent(reviewer.same)} of them, so the numbers above cannot be exact.`}
      </p>
    </>
  );
}

function Row({ name, share, goal, value }: { name: string; share: number | null; goal: number | null; value: string }) {
  return (
    <>
      <dt>{name}</dt>
      <dd className="bar" aria-hidden>
        {share != null && <i style={{ width: percent(share) }} />}
        {goal != null && <b style={{ left: percent(goal) }} />}
      </dd>
      <dd className="value">{value}</dd>
    </>
  );
}
