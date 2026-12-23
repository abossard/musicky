import type { JobName } from '../../../core/types';
import { m } from '../../words';

/** The name of each job, as the person reads it. */
export const JOB_TITLES: Record<JobName, () => string> = {
  analyze: m.collect_job_analyze,
  repair: m.collect_job_repair,
  waves: m.collect_job_waves,
  map: m.explore_sound_map,
  dropdetector: m.collect_job_dropdetector,
  allin1: m.collect_job_allin1,
  tune: m.collect_job_tune,
  round: m.collect_job_round,
};
