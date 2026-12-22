import { goTo, useStore } from '../store';
import './Export.css';
import { describePlan, summarize } from './export/changes';
import { check, useExporter } from './export/exporter';
import { HiddenTag } from './export/HiddenTag';
import { History } from './export/History';
import { PlanTable } from './export/PlanTable';
import { Targets } from './export/Targets';
import { WritePanel } from './export/WritePanel';

export function Export() {
  const { plan, runs, stale, problem, busy, last } = useExporter();
  const empty = useStore((s) => !s.session.state.set.length);
  const targets = useStore((s) => s.session.state.targets);
  const summary = plan && summarize(plan, targets);

  return (
    <div className="view two export">
      <section aria-labelledby="changes-title" aria-busy={stale}>
        <div className="export-head">
          <h2 id="changes-title">{empty ? 'Your set is empty' : 'Changes to write'}</h2>
          {!empty && summary && <span className="dim" role="status">{describePlan(summary)}</span>}
          <small className="export-stale" data-on={(stale && !busy) || undefined}>Musicky checks the changes</small>
        </div>
        {empty ? (
          <div className="stack export-empty">
            <p>Put tracks into your set first. Then you see here exactly what Musicky writes.</p>
            <button className="go" onClick={() => goTo('build')}>Go to Build</button>
          </div>
        ) : problem ? (
          <div className="stack export-empty" role="alert">
            <p>Musicky cannot prepare the changes. {problem}</p>
            <button onClick={() => void check()}>Try again</button>
          </div>
        ) : (
          plan && <PlanTable changes={plan.changes} />
        )}
      </section>
      <aside className="export-side">
        {!empty && <Targets disabled={busy != null} />}
        {!empty && summary && !problem && <WritePanel summary={summary} stale={stale} busy={busy} last={last} />}
        <History runs={runs} disabled={busy != null || stale} />
        <HiddenTag runs={runs} />
      </aside>
    </div>
  );
}
