import { m, numberForm } from '../../words';

/** What one track needs on the computers that we know, in seconds. */
const USUAL = [30, 70];

const rounded = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);

/** The time to analyze these tracks, such as "Analysis takes about 35 minutes.". `seconds` is what the last analysis needed for one track. */
export function analysisTime(tracks: number, seconds: number | null): string {
  const minutes = (seconds ? [seconds] : USUAL).map((each) => (each * tracks) / 60);
  const longest = Math.max(...minutes);
  const isHours = longest >= 90;
  const words = [...new Set(minutes.map((time) => (isHours ? rounded(time / 60, longest < 600 ? 0.5 : 1) : rounded(time, longest < 10 ? 1 : 5))))];
  const format = numberForm({ style: 'unit', unit: isHours ? 'hour' : 'minute', unitDisplay: 'long' });
  const time = words.length > 1 ? format.formatRange(words[0], words[1]) : format.format(words[0]);
  return (seconds ? m.collect_time_this_computer : m.collect_time)({ time });
}
