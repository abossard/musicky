import { Fragment } from 'react';
import type { Accuracy } from '../../../core/types';
import { m, percentText } from '../../words';

const SHOWN = 8;
const GROUPS: [string, () => string][] = [
  ['start', m.check_group_start],
  ['label', m.deck_section_name],
  ['grid', m.deck_beat_grid],
];

const percent = (share: number) => Math.round(share * 100);

/** One small row of columns for each kind of question. The number of answers stands below, because few answers prove little. */
export function Trend({ rounds }: { rounds: Accuracy['rounds'] }) {
  const measured = rounds.filter(({ exact }) => Object.values(exact).some((share) => share != null)).slice(-SHOWN);
  if (measured.length < 2) return null;
  return (
    <table className="trend">
      <caption>
        <h3>{m.check_progress()}</h3>
        <p className="dim">{m.check_progress_text()}</p>
      </caption>
      <tbody>
        {GROUPS.map(([group, name]) => (
          <Fragment key={group}>
            <tr>
              <th colSpan={measured.length + 1}>{name()}</th>
            </tr>
            <tr className="trend-columns">
              <td />
              {measured.map(({ round, exact }) => (
                <td key={round}><Column round={round} share={exact[group]} /></td>
              ))}
            </tr>
          </Fragment>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{m.check_round()}</th>
          {measured.map(({ round }) => <td key={round}>{round}</td>)}
        </tr>
        <tr>
          <th scope="row">{m.check_answers()}</th>
          {measured.map(({ round, answered }) => <td key={round}>{answered}</td>)}
        </tr>
      </tfoot>
    </table>
  );
}

function Column({ round, share }: { round: number; share: number | null }) {
  if (share == null) return <span title={m.check_round_empty({ round })}><em>–</em></span>;
  return (
    <span title={m.check_round_right({ round, share: percentText(share) })}>
      <em>{percent(share)}</em>
      <i style={{ height: `${Math.max(share * 100, 3)}%` }} />
    </span>
  );
}
