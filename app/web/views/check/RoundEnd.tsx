import { IconArrowLeft } from '@tabler/icons-react';
import { count } from '../../../core/session';
import type { JobName, Round } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { JobProgress } from '../collect/JobProgress';
import { JOB_TITLES } from '../collect/jobs';
import { countAnswers, nextOpen } from './probe';


const STEPS: { job: JobName; name: string; text: string }[] = [
  { job: 'tune', name: 'Improve the analysis with your answers', text: 'Musicky learns from all your answers. Then it looks at each track again.' },
  { job: 'round', name: 'Make the next round', text: 'Musicky looks for the places where your answers help the most.' },
];

/** The end of a round: what the person did, and the two steps that turn the answers into a better analysis. */
export function RoundEnd({ round, goTo }: { round: Round; goTo: (index: number) => void }) {
  const job = useStore((s) => s.job);
  const { given, open, unsure } = countAnswers(round);
  const learned = job?.job === 'tune' && !job.running && !job.failed;
  const main = open ? null : learned ? 'round' : 'tune';
  return (
    <section className="round-end" aria-label="End of the round">
      <div className="stack">
        <h2>{open ? `${count(open, 'question')} without an answer` : `Round ${round.number} is complete`}</h2>
        <p>
          You gave {count(given, 'answer')} in this round.
          {unsure > 0 && ` For ${unsure} of them, you could not tell.`}
        </p>
        <div className="row">
          {open > 0 && <button className="go" onClick={() => goTo(nextOpen(round, -1))}>Go to the next question</button>}
          <button onClick={() => goTo(round.probes.length - 1)}>
            <IconArrowLeft size={18} stroke={1.75} />
            Look at your answers
          </button>
        </div>
      </div>
      <ol className="round-steps">
        {STEPS.map((step, i) => (
          <li key={step.job}>
            <span className="round-number" aria-hidden>{i + 1}</span>
            <div className="stack">
              <button className={main === step.job ? 'go' : undefined} disabled={job?.running} onClick={() => void attempt(() => api.startJob(step.job))}>{step.name}</button>
              <p className="dim">{step.text}</p>
              {job?.job === step.job && <JobProgress job={job} title={JOB_TITLES[step.job]} />}
            </div>
          </li>
        ))}
      </ol>
      {job?.running && !STEPS.some((step) => step.job === job.job) && <p className="dim">Musicky analyzes music now. Wait until it is ready, then start here.</p>}
    </section>
  );
}
