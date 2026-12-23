/** What one track needs on the computers that we know, in seconds. */
const USUAL = [30, 70];

const rounded = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);

/** The time to analyze these tracks, such as "about 35 minutes on this computer". `seconds` is what the last analysis needed for one track. */
export function analysisTime(tracks: number, seconds: number | null): string {
  const minutes = (seconds ? [seconds] : USUAL).map((each) => (each * tracks) / 60);
  const longest = Math.max(...minutes);
  const isHours = longest >= 90;
  const words = [...new Set(minutes.map((time) => (isHours ? rounded(time / 60, longest < 600 ? 0.5 : 1) : rounded(time, longest < 10 ? 1 : 5))))];
  const unit = isHours ? 'hour' : 'minute';
  return `about ${words.join(' to ')} ${unit}${words.at(-1) === 1 ? '' : 's'}${seconds ? ' on this computer' : ''}`;
}
