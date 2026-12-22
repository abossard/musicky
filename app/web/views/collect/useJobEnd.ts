import { useEffect, useRef } from 'react';
import type { JobStatus } from '../../../core/types';
import { useStore } from '../../store';

/** Run `onEnd` each time a job changes from running to ready. */
export function useJobEnd(onEnd: (job: JobStatus) => void) {
  const job = useStore((s) => s.job);
  const before = useRef(job);
  const latest = useRef(onEnd);
  useEffect(() => {
    latest.current = onEnd;
  });
  useEffect(() => {
    if (before.current?.running && job && !job.running) latest.current(job);
    before.current = job;
  }, [job]);
}
