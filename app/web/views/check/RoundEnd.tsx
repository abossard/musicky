import { IconArrowLeft } from '@tabler/icons-react';
import { useEffect } from 'react';
import type { JobName, Round } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { m } from '../../words';
import { JobProgress } from '../collect/JobProgress';
import { JOB_TITLES } from '../collect/jobs';
import { countAnswers, nextOpen } from './probe';
import type { OpenRound } from './useRound';

const STEPS: { job: JobName; name: () => string; text: () => string }[] = [
  { job: 'tune', name: m.check_tune, text: m.check_tune_text },
  { job: 'round', name: m.check_next_round, text: m.check_next_round_text },
];

/** The end of a round: what the person did, and the two steps that turn the answers into a better analysis. */
export function RoundEnd({ round, goTo, correct }: { round: Round } & Pick<OpenRound, 'goTo' | 'correct'>) {
  const job = useStore((s) => s.job);
  const { given, open, unsure } = countAnswers(round);
  const learned = job?.job === 'tune' && !job.running && !job.failed;
  const main = open ? null : learned ? 'round' : 'tune';
  // A second answer to the last question can come when this page shows already.
  useEffect(() => {
    const press = (event: KeyboardEvent) => void (event.metaKey || event.ctrlKey || event.altKey || event.repeat || correct(event.key.toUpperCase()));
    addEventListener('keydown', press, true);
    return () => removeEventListener('keydown', press, true);
  });
  return (
    <section className="round-end" aria-label={m.check_round_end()}>
      <div className="stack">
        <h2>{open ? m.check_unanswered({ count: open }) : m.check_round_complete({ round: round.number })}</h2>
        <p>
          {m.check_given({ count: given })}
          {unsure > 0 && <> {m.check_unsure({ count: unsure })}</>}
        </p>
        <div className="row">
          {open > 0 && <button className="go" onClick={() => goTo(nextOpen(round, -1))}>{m.check_next_question()}</button>}
          <button onClick={() => goTo(round.probes.length - 1)}>
            <IconArrowLeft size={18} stroke={1.75} />
            {m.check_review_answers()}
          </button>
        </div>
      </div>
      <ol className="round-steps">
        {STEPS.map((step, i) => (
          <li key={step.job}>
            <span className="round-number" aria-hidden>{i + 1}</span>
            <div className="stack">
              <button className={main === step.job ? 'go' : undefined} disabled={job?.running} onClick={() => void attempt(() => api.startJob(step.job))}>{step.name()}</button>
              <p className="dim">{step.text()}</p>
              {job?.job === step.job && <JobProgress job={job} title={JOB_TITLES[step.job]()} />}
            </div>
          </li>
        ))}
      </ol>
      {job?.running && !STEPS.some((step) => step.job === job.job) && <p className="dim">{m.check_analysis_running()}</p>}
    </section>
  );
}
