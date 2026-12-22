/* The names of artists. Shops, programs and people write them in many ways. All rules for them are here. */

/** What a person did for a song. A guest is after "ft". */
export type Role = 'artist' | 'guest' | 'remixer';

/** A part of a line of artists. The parts together are the line. Without a role, it is only a sign between two names. */
export interface NamePart {
  text: string;
  role?: Role;
}

/** Letters that are not a plain letter with an accent. */
const LETTERS: Record<string, string> = { ß: 'ss', ø: 'o', æ: 'ae', ł: 'l', đ: 'd' };
/** The same text with only the letters of a simple keyboard: "Kølsch" becomes "kolsch". */
export const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßøæłđ]/g, (letter) => LETTERS[letter]);

/** What a shop adds when two artists have the same name: a country such as "(UK)", or "(ofc)". */
const SHOP_MARK = /\s*\((?:\p{L}{2,3}|official)\)$/iu;
const SIGNS: Record<string, string> = { $: 's', '¥': 'y', '€': 'e' };

/** A library asks for the same few thousand names again and again. */
const keys = new Map<string, string>();
const MANY = 50_000;

/** Two spellings of the same artist have the same key: "RÜFÜS DU SOL" and "Rufus Du Sol", "Topic (DE)" and "Topic". */
export function artistKey(name: string): string {
  let key = keys.get(name);
  if (key === undefined) {
    if (keys.size > MANY) keys.clear();
    keys.set(name, (key = makeKey(name)));
  }
  return key;
}

function makeKey(name: string): string {
  const words = plain(name.replace(SHOP_MARK, '').trim())
    .replace(/(^|\s)[&+](?=\s|\p{L})/gu, '$1and ')
    .replace(/^the\s+/, '')
    .replace(/(?<=\p{L})!(?=\p{L})/gu, 'i')
    .replace(/[$¥€]/g, (sign) => SIGNS[sign]);
  return words.replace(/[^\p{L}\p{N}]/gu, '') || plain(name).trim();
}

/**
 * The same artist, or a longer form of the name: Deezer still says "RÜFÜS" on the songs of "RÜFÜS DU SOL".
 * Use it only when something else also says that it is the same artist, such as the title of a song.
 */
export function sameName(one: string, other: string): boolean {
  const [short, long] = [artistKey(one), artistKey(other)].sort((a, b) => a.length - b.length);
  return short === long || (short.length >= 5 && long.startsWith(short));
}

/** Artists with a sign between two names in their own name. A line of artists cannot tell it. Bands with "& The" need no entry. */
const PAIRS = new Set(
  [
    '49th & Main', 'Above & Beyond', 'Alaia & Gallo', 'Aly & Fila', 'Amine Edge & DANCE', 'Angus & Julia Stone', 'Axwell & Ingrosso', 'Blank & Jones', 'Block & Crown', 'Camo & Krooked',
    'Chase & Status', 'Dan + Shay', 'Dimitri Vegas & Like Mike', 'Earth, Wind & Fire', 'Eli & Fur', 'Faul & Wad', 'Faul & Wad Ad', 'Gabriel & Dresden', 'Gamper & Dadoni', 'Hall & Oates',
    'Illyus & Barrientos', 'Jack & Jack', 'Kruder & Dorfmeister', 'Kyau & Albert', 'Layo & Bushwacka!', 'Lucas & Steve', 'Macklemore & Ryan Lewis', 'Marcus & Martinus', 'Matrix & Futurebound',
    'Merk & Kremont', 'Milk & Sugar', 'Mr. Belt & Wezol', 'Mumford & Sons', 'Nico & Vinz', 'Parkah & Durzo', 'Phats & Small', 'Polo & Pan', 'Prok & Fitch', 'Simon & Garfunkel',
    'Sultan & Shepard', 'Sunnery James & Ryan Marciano', 'Super8 & Tab', 'Tom & Collins', 'Tube & Berger', 'Tyler, The Creator',
  ].map(artistKey),
);

const WORDS = String.raw`(?:ft|feat|featuring|with|vs|versus|pres|presents)\.?(?=[\s,])|[x×](?=\s+(?!(?:ft|feat|featuring|vs|x)\b))|[/|](?=\s)`;
/** Between two artists. Shops also write ", feat,". */
const SEPARATOR = new RegExp(String.raw`(?:\s*(?:,(?!\d)|;(?=\s))|\s+(?:${WORDS}))+\s*`, 'giu');
/** Between two artists, or in the name of one: "Fred & Skrillex", "Polo & Pan". */
const JOINER = /(\s+(?:&|\+|and)\s+)/i;
const GUEST = /\b(?:ft|feat|featuring|with)\b/i;
const NEXT_SONG = /\b(?:vs|versus)\b/i;

interface Piece extends NamePart {
  /** Between commas, so a joiner in it is a part of the name: "Solveig & Tide, Nova Lane". */
  inList?: boolean;
}

/** The line at its clear separators. */
function pieces(line: string): Piece[] {
  if (PAIRS.has(artistKey(line))) return [{ text: line, role: 'artist' }];
  const result: Piece[] = [];
  let role: Role = 'artist';
  let at = 0;
  const name = (text: string, inList: boolean) => text && result.push({ text, role, inList });
  for (const { 0: sign, index } of line.matchAll(SEPARATOR)) {
    if (!index) continue;
    name(line.slice(at, index), sign.trim() === ',');
    result.push({ text: sign });
    if (GUEST.test(sign)) role = 'guest';
    else if (NEXT_SONG.test(sign)) role = 'artist';
    at = index + sign.length;
  }
  name(line.slice(at), false);
  return result;
}

/** What the library teaches about names: `alone` stand alone somewhere, `pairs` are one name with a joiner. */
export interface KnownNames {
  alone: ReadonlySet<string>;
  pairs: ReadonlySet<string>;
}
export const NO_NAMES: KnownNames = { alone: new Set(), pairs: new Set() };

const isPair = (left: string, joiner: string, right: string, inList: boolean, { alone, pairs }: KnownNames): boolean => {
  const [a, b, both] = [left, right, left + joiner + right].map(artistKey);
  if (PAIRS.has(both) || pairs.has(both) || a === b || b === 'i') return true;
  if (/and/i.test(joiner)) return !(alone.has(a) && alone.has(b));
  if (/^the\s/i.test(right)) return !alone.has(b);
  return inList && !alone.has(a) && !alone.has(b);
};

/** Splits a line of artists into names and the signs between them. */
export function splitArtists(line: string, known: KnownNames = NO_NAMES): NamePart[] {
  const parts: NamePart[] = [];
  for (const { text, role, inList = false } of pieces(line)) {
    if (!role) {
      parts.push({ text });
      continue;
    }
    const [first, ...rest] = text.split(JOINER);
    const onlyTwo = rest.length === 2;
    let name = first;
    for (let i = 0; i < rest.length; i += 2) {
      const [joiner, next] = [rest[i], rest[i + 1]];
      if (isPair(name, joiner, next, inList && onlyTwo, known)) name += joiner + next;
      else {
        parts.push({ text: name, role }, { text: joiner });
        name = next;
      }
    }
    parts.push({ text: name, role });
  }
  return parts;
}

/** Reads all lines of the library, so that a name that stands alone in one line helps with a different line. */
export function learnNames(lines: Iterable<string>): KnownNames {
  const all = [...new Set(lines)].flatMap((line) => pieces(line).filter((part) => part.role));
  const alone = new Set(all.filter(({ text }) => !JOINER.test(text)).map(({ text }) => artistKey(text)));
  const pairs = new Set<string>();
  for (const { text, inList = false } of all) {
    const [left, joiner, right, more] = text.split(JOINER);
    if (right && !more && inList && isPair(left, joiner, right, inList, { alone, pairs })) pairs.add(artistKey(text));
  }
  return { alone, pairs };
}

/** The last word of "(Nova Lane Extended Remix)" says that somebody made a new version. */
const VERSION = /\b(?:remix|rmx|rework|bootleg|edit|mix|mashup|flip|reboot|blend|refix)\b/i;
/** Words for a version, not for a person. Also what is after a quote or a possessive: "Nova Lane 'Sunrise' Edit", "Nova Lane's VIP Mix". */
const VERSION_WORDS =
  /^(?:(?:the|original|extended|radio|club|short|long|full|clean|dirty|explicit|instrumental|dub|vip|intro|outro|break|acapella|main|album|single|festival|tribal|afro|tech|deep|house|techno|\d{4}|private|personal|official|show|after|slam)\s+)+|(?:\s+(?:original|extended|radio|club|dub|vip|break|jump off|slam|intro|outro|in|acapella|rave|personal|private|show|after|tech house|afro house|techno|house|festival|\d{4}|2k\d\d|v\d))+$|\s*(?:['"’]s?\s|['"‘’“]).*$/gi;

const NO_MAKER = /^(?:original|extended|radio|club|clean|dirty|dub|vip|intro|break|short|disco|vocal|tribal|main|\d{4})$/i;

/** The names in the brackets of a title: guests and makers of the version. A name can still have words of the version at its end. */
export function namesInTitle(title: string): { text: string; role: Role }[] {
  return [...title.matchAll(/[([]([^()[\]]+)/g)].flatMap(([, words]): { text: string; role: Role }[] => {
    const guest = /^(?:ft|feat|featuring|with)\.?\s+(.+)$/i.exec(words);
    if (guest) return [{ text: guest[1].trim(), role: 'guest' }];
    const version = VERSION.exec(words);
    const maker = version && words.slice(0, version.index).trim().replace(VERSION_WORDS, '').trim();
    return maker && !NO_MAKER.test(maker) ? [{ text: maker, role: 'remixer' }] : [];
  });
}
