import { useCallback, useEffect, useState } from 'react';
import type { Accuracy as Measured } from '../../../core/types';
import { api } from '../../api';
import { m, percentText } from '../../words';
import { useJobEnd } from '../collect/useJobEnd';
import { Trend } from './Trend';

/** For the width of a bar, not for the person. */
const width = (share: number) => `${Math.round(share * 100)}%`;

const bandName = (band: string) => {
  const [from, to] = band.split('-');
  const [low, high] = [percentText(Number(from) / 100), percentText(Number(to) / 100)];
  if (from === '0') return m.check_band_below({ high });
  return to === '100' ? m.check_band_top({ low }) : m.check_band_range({ low, high });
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
      <h3 id="accuracy-title">{m.check_accuracy()}</h3>
      {accuracy ? <Numbers accuracy={accuracy} /> : <p className="dim" role="status">{error ?? m.check_comparing()}</p>}
    </aside>
  );
}

function Numbers({ accuracy: { answers, tracks, bands, coverage, target, reviewer, rounds } }: { accuracy: Measured }) {
  const sure = bands.at(-1);
  if (!answers) return <p className="dim">{m.check_no_answers_yet()}</p>;
  return (
    <>
      <dl className="meter">
        {bands.map((band) => (
          <Row key={band.band} name={bandName(band.band)} share={band.exact} goal={band === sure ? target.sureExact : null} value={band.exact == null ? m.check_no_answers() : m.check_share_of({ share: percentText(band.exact), count: band.answers })} />
        ))}
      </dl>
      <p>
        {sure?.exact == null
          ? m.check_sure_none()
          : m.check_sure({ share: percentText(sure.exact), count: sure.answers, goal: percentText(target.sureExact) })}
      </p>
      <dl className="meter">
        <Row name={m.check_coverage()} share={coverage} goal={target.coverage} value={coverage == null ? m.check_unknown() : percentText(coverage)} />
      </dl>
      <p className="dim">
        {target.met ? m.check_goals_met() : m.check_goals({ right: percentText(target.sureExact), coverage: percentText(target.coverage) })}
      </p>
      <Trend rounds={rounds} />
      <p className="dim">
        {m.check_total({ answers, tracks })}
        {reviewer.same != null && <> {m.check_repeats({ count: reviewer.repeats, share: percentText(reviewer.same) })}</>}
      </p>
    </>
  );
}

function Row({ name, share, goal, value }: { name: string; share: number | null; goal: number | null; value: string }) {
  return (
    <>
      <dt>{name}</dt>
      <dd className="bar" aria-hidden>
        {share != null && <i style={{ width: width(share) }} />}
        {goal != null && <b style={{ left: width(goal) }} />}
      </dd>
      <dd className="value">{value}</dd>
    </>
  );
}
