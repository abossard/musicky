import { artistKey } from '../core/names';
import type { Ask } from './deezer';

/* The answers of Wikipedia: which page is about this musician, and its short text. No other file knows the format. */

export interface FoundText {
  /** One line, such as "Australian alternative dance group". */
  about: string;
  text: string;
  /** The year of the birth of a person, or the year when a group started. */
  since: { year: number; born: boolean } | null;
  link: string;
}

interface Page {
  title: string;
  description?: string;
  /** The text before the first heading. */
  extract?: string;
  fullurl?: string;
  missing?: boolean;
}
interface Found {
  query?: { pages?: Page[] };
}

/** Many names are also plain words, so a page about a musician often has one of these. */
const KINDS = ['DJ', 'musician', 'producer', 'music producer', 'band', 'duo', 'group', 'singer', 'rapper'];
const MUSICIAN =
  /\b(?:dj|djs|disc jockeys?|(?:record|music) producers?|singers?|rappers?|musicians?|singer-songwriters?|songwriters?|composers?|vocalists?|band|(?:music|musical|pop|dance|rock|electronic|house|techno|trance|hip hop|vocal|girl|boy|production|producer|dj)\s+(?:group|duo|trio|project|act|collective|artists?))\b/i;

/** "FISHER" is "Fisher" in an encyclopedia. */
const inTitleCase = (name: string) => name.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (all) => all.toUpperCase());

/** The names of all pages that can be about this artist. */
export function pagesFor(names: string[]): string[] {
  const spellings = [...new Set(names.flatMap((name) => [name, inTitleCase(name)]))].slice(0, 4);
  return spellings.flatMap((name) => [...KINDS.map((kind) => `${name} (${kind})`), name]).filter((title) => !/[[\]{}|#<>]/.test(title));
}

const withoutKind = (title: string) => title.replace(/\s*\([^)]*\)$/, '');

const DANCE = /\b(?:djs?|disc jockeys?|producers?|electronic|dance|house|techno|trance|edm)\b/i;

/**
 * The page about the musician with this name. Null when no page is sure. A different musician can have the same name:
 * then only a page about dance music counts, or the page that has the plain name, which is the one that most people look for.
 */
function choosePage(name: string, pages: Page[]): Page | null {
  const musicians = pages.filter((page) => !page.missing && page.extract && MUSICIAN.test(page.description ?? '') && artistKey(withoutKind(page.title)) === artistKey(name));
  const dance = musicians.filter((page) => DANCE.test(page.description!));
  const [page, other] = dance.length ? dance : musicians.filter((candidate) => candidate.title === withoutKind(candidate.title));
  return page && !other ? page : null;
}

const LONGEST = 700;
/** Brackets with the sounds of a name. */
const PRONUNCIATION = /\s*\([^()]*\[[^\]]*\][^()]*\)/g;
/** Full sentences, up to a length that a person reads in a short time. */
function shorten(text: string): string {
  const [first] = text.split(/\n+/).map((part) => part.replace(PRONUNCIATION, ''));
  if (first.length <= LONGEST) return first;
  const end = first.slice(0, LONGEST).lastIndexOf('. ');
  return end > 0 ? first.slice(0, end + 1) : `${first.slice(0, LONGEST)}…`;
}

export function readText(name: string, { query }: Found): FoundText | null {
  const page = choosePage(name, query?.pages ?? []);
  if (!page) return null;
  const { description = '', extract = '', fullurl } = page;
  const born = /\bborn\b[^)]*?\b((?:18|19|20)\d\d)\b/.exec(`${description}) ${extract}`);
  const formed = /\b(?:formed|founded|established|active since|started)\b[^.]*?\b((?:19|20)\d\d)\b/.exec(extract);
  const year = Number((born ?? formed)?.[1]);
  return {
    about: description.replace(/\s*\([^)]*\d{4}[^)]*\)$/, ''),
    text: shorten(extract.trim()),
    since: year ? { year, born: born != null } : null,
    link: fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
  };
}

const QUESTION = '/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=description%7Cextracts%7Cinfo&exintro=1&explaintext=1&exlimit=20&inprop=url&titles=';

/** `names` are the spellings of one artist. */
export const findText = async (ask: Ask, names: string[]): Promise<FoundText | null> => readText(names[0], (await ask(QUESTION + encodeURIComponent(pagesFor(names).join('|')))) as Found);
