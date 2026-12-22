import { goTo, useStore } from '../store';

const TURN = 2 * Math.PI * 7;

/** A quiet sign while Musicky works on the library. A click goes to the step that shows more. */
export function JobSign() {
  const job = useStore((s) => s.job);
  if (!job?.running) return null;
  const share = job.progress ?? 0.25;
  const percent = job.progress == null ? '' : `, ${Math.round(job.progress * 100)}%`;
  return (
    <button className="quiet job-sign" aria-label={`Musicky works: ${job.message}${percent}. Go to Collect`} title={job.message} onClick={() => goTo('collect')}>
      <span className="cut">{job.message}</span>
      <svg className={job.progress == null ? 'turns' : undefined} width="18" height="18" viewBox="0 0 18 18" aria-hidden>
        <circle cx="9" cy="9" r="7" />
        <circle cx="9" cy="9" r="7" strokeDasharray={`${share * TURN} ${TURN}`} transform="rotate(-90 9 9)" />
      </svg>
    </button>
  );
}
