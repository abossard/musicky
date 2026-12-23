import type { JobName } from '../../../core/types';

/** The name of each job, as the person reads it. */
export const JOB_TITLES: Record<JobName, string> = {
  analyze: 'New music',
  repair: 'Repair of old analyses',
  waves: 'Waveforms',
  map: 'Sound map',
  dropdetector: 'Second opinion on drops',
  allin1: 'Second opinion on sections',
  tune: 'Musicky learns from your answers',
  round: 'Next round of questions',
};
