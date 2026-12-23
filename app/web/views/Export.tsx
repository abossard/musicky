import { taggedOutside } from '../../core/layers';
import { goTo, useStore } from '../store';
import './Export.css';
import { describePlan, summarize } from './export/changes';
import { check, useExporter } from './export/exporter';
import { HiddenTag } from './export/HiddenTag';
import { History } from './export/History';
import { planIn } from './export/machine';
import { PlanTable } from './export/PlanTable';
import { Targets } from './export/Targets';
import { WritePanel } from './export/WritePanel';

export function Export() {
  const { state, runs } = useExporter();
  const outside = useStore((s) => taggedOutside(s.library.tracks, s.session.state.set, s.person).length);
  const empty = useStore((s) => !s.session.state.set.length) && !outside;
  const targets = useStore((s) => s.session.state.targets);
  const plan = planIn(state);
  const summary = plan && summarize(plan, targets);
  const isBusy = state.is === 'writing' || state.is === 'undoing';

  return (
    <div className="view two export">
      <section aria-labelledby="changes-title" aria-busy={state.is === 'checking'}>
        <div className="export-head">
          <h2 id="changes-title">{empty ? 'Your set is empty' : 'Changes to write'}</h2>
          {!empty && summary && <span className="dim" role="status">{describePlan(summary)}</span>}
          <small className="export-stale" data-on={state.is === 'checking' || undefined}>Musicky checks the changes</small>
        </div>
        {empty ? (
          <div className="stack export-empty">
            <p>Put tracks into your set first. Then you see here exactly what Musicky writes.</p>
            <button className="go" onClick={() => goTo('build')}>Go to Build</button>
          </div>
        ) : state.is === 'failed' ? (
          <div className="stack export-empty" role="alert">
            <p>Musicky cannot prepare the changes. {state.problem}</p>
            <button onClick={() => void check()}>Try again</button>
          </div>
        ) : (
          plan && <PlanTable plan={plan} />
        )}
      </section>
      <aside className="export-side">
        {!empty && <Targets disabled={isBusy} hasVirtualDj={summary?.hasVirtualDj ?? true} outside={outside} />}
        {!empty && summary && <WritePanel summary={summary} state={state} />}
        <History runs={runs} disabled={isBusy || state.is === 'checking'} />
        <HiddenTag runs={runs} />
      </aside>
    </div>
  );
}
