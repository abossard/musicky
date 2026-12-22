const day = (date: Date, change = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + change).getTime();

/** "today at 14:32", "yesterday at 09:10", "3 Dec at 21:05" */
export function when(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (day(date) === day(now)) return `today at ${time}`;
  if (day(date) === day(now, -1)) return `yesterday at ${time}`;
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year })} at ${time}`;
}
