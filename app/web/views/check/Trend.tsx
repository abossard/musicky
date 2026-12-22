import { Fragment } from 'react';
import type { Accuracy } from '../../../core/types';

const SHOWN = 8;
const GROUPS: [string, string][] = [
  ['start', 'Start of a section on the exact bar'],
  ['label', 'Name of a section'],
  ['grid', 'Beat grid'],
];

const percent = (share: number) => Math.round(share * 100);

/** One small row of columns for each kind of question. The number of answers stands below, because few answers prove little. */
export function Trend({ rounds }: { rounds: Accuracy['rounds'] }) {
  const measured = rounds.filter(({ exact }) => Object.values(exact).some((share) => share != null)).slice(-SHOWN);
  if (measured.length < 2) return null;
  return (
    <table className="trend">
      <caption>
        <h3>Does Musicky get better?</h3>
        <p className="dim">Percent right in each round. Only questions that were new to Musicky count. With few answers, a number can jump.</p>
      </caption>
      <tbody>
        {GROUPS.map(([group, name]) => (
          <Fragment key={group}>
            <tr>
              <th colSpan={measured.length + 1}>{name}</th>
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
          <th scope="row">Round</th>
          {measured.map(({ round }) => <td key={round}>{round}</td>)}
        </tr>
        <tr>
          <th scope="row">Answers</th>
          {measured.map(({ round, answered }) => <td key={round}>{answered}</td>)}
        </tr>
      </tfoot>
    </table>
  );
}

function Column({ round, share }: { round: number; share: number | null }) {
  if (share == null) return <span title={`Round ${round}: no new questions`}><em>–</em></span>;
  return (
    <span title={`Round ${round}: ${percent(share)}% right`}>
      <em>{percent(share)}</em>
      <i style={{ height: `${Math.max(share * 100, 3)}%` }} />
    </span>
  );
}
