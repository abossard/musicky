import { dateText, m } from '../words';

const day = (date: Date, change = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + change).getTime();

/** "today at 14:32", "yesterday at 09:10", "3 Dec at 21:05" */
export function when(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = dateText(date, { hour: '2-digit', minute: '2-digit' });
  if (day(date) === day(now)) return m.app_today({ time });
  if (day(date) === day(now, -1)) return m.app_yesterday({ time });
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return m.app_date_time({ date: dateText(date, { day: 'numeric', month: 'short', year }), time });
}
