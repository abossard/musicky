const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Any common spelling of a key ("Gb Major", "F#m", "4a") in Camelot notation ("2B", "11A", "4A"), or null. */
export function toCamelot(text: string | null | undefined): string | null {
  const word = (text ?? '').trim();
  const camelot = /^0?([1-9]|1[0-2])([AB])$/i.exec(word);
  if (camelot) return camelot[1] + camelot[2].toUpperCase();
  const name = /^([A-G])([#♯b♭]?)\s*(m|min|minor|maj|major)?$/i.exec(word);
  if (!name) return null;
  const minor = /^m(in(or)?)?$/i.test(name[3] ?? '') && name[3] !== 'M';
  const sharp = { '': 0, '#': 1, '♯': 1, b: -1, '♭': -1 }[name[2].toLowerCase()] ?? 0;
  const major = PITCH[name[1].toUpperCase()] + sharp + (minor ? 3 : 0);
  return `${((((major * 7 + 7) % 12) + 12) % 12) + 1}${minor ? 'A' : 'B'}`;
}

/** The hue of each number of the Camelot circle, from 1 to 12. Neighbour keys have neighbour colours. */
const HUE = [175, 145, 115, 90, 65, 40, 15, 345, 315, 285, 255, 215];

/** The colour of a key as CSS. Minor keys (A) are darker than major keys (B). Dark text is easy to read on each of them. */
export function keyColour(key: string | null): string {
  const camelot = /^(\d+)([AB])$/.exec(key ?? '');
  if (!camelot) return '#b5ae9c';
  return `oklch(${camelot[2] === 'A' ? '0.7 0.12' : '0.82 0.115'} ${HUE[Number(camelot[1]) - 1]})`;
}
