import { IconPlayerStopFilled } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { JobStatus } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import './JobProgress.css';

/** What a job does now, or how it ended. */
export function JobProgress({ job, title, action }: { job: JobStatus; title: string; action?: ReactNode }) {
  const percent = job.progress == null ? null : Math.round(job.progress * 100);
  return (
    <section className="job" aria-label={title} data-failed={job.failed}>
      <div className="job-head">
        <strong>{title}</strong>
        <span className="cut" role="status" title={job.message}>{job.message}</span>
        {action}
        {job.running && (
          <button onClick={() => void attempt(api.stopJob)}>
            <IconPlayerStopFilled size={18} />
            Stop
          </button>
        )}
      </div>
      {job.running && (
        <div className="job-bar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined}>
          <i data-open={percent == null} style={{ width: `${percent ?? 30}%` }} />
        </div>
      )}
      {job.log.length > 0 && (
        <details>
          <summary>Show the details</summary>
          <pre className="scroll" tabIndex={0}>{job.log.join('\n')}</pre>
        </details>
      )}
    </section>
  );
}
