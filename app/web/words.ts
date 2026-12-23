import type { Said } from '../core/said';
import type { Track } from '../core/types';
import { m } from '../words/compiled/messages';
import { getLocale } from '../words/compiled/runtime';

/** Every text on the screen comes from here. The texts are in `app/words`, one folder for each language. */
export { m };
export { getLocale as language, locales as languages, setLocale as setLanguage } from '../words/compiled/runtime';

/** How the language writes numbers, dates and lists. English has the day first and a clock of 24 hours. */
const form = () => (getLocale() === 'en' ? 'en-GB' : getLocale());
export const listOf = (texts: string[]) => new Intl.ListFormat(form()).format(texts);
export const dateText = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(form(), options).format(date);
export const numberForm = (options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(form(), options);
export const numberText = (value: number, options?: Intl.NumberFormatOptions) => numberForm(options).format(value);
/** `share` is from 0 to 1. */
export const percentText = (share: number) => numberText(share, { style: 'percent' });
/** The tempo as the person reads it: "126" or "124.5". */
export const bpmText = ({ grid: { bpm } }: Pick<Track, 'grid'>) => numberText(bpm, { maximumFractionDigits: 1 });

/** The sentence for a text that came as data. Steps from before the languages are plain English. A text that a later version no longer has shows its name. */
export function textOf(said: Said | string): string {
  if (typeof said === 'string') return said;
  const values = Object.entries(said.values ?? {}).map(([name, value]) => [
    name,
    Array.isArray(value) ? listOf(value.map(textOf)) : typeof value === 'object' ? textOf(value) : value,
  ]);
  const text = m[said.say] as ((values: object) => string) | undefined;
  return text ? text(Object.fromEntries(values)) : said.say;
}
