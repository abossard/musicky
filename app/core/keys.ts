const NOTES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A key in Camelot notation. It reads "8A", "Am", "F#m", "Bb" and "A Minor". Null when the text is not a key. */
export function toCamelot(text: string): string | null {
  const camelot = /^0?([1-9]|1[0-2])([AB])$/i.exec(text.trim());
  if (camelot) return camelot[1] + camelot[2].toUpperCase();
  const musical = /^([A-G])([#♯b♭]?)\s*(m|min|minor|M|maj|major|)$/.exec(text.trim().replace(/^[a-g]/, (c) => c.toUpperCase()).replace(/m(in|aj)/i, (m) => m.toLowerCase()));
  if (!musical) return null;
  const [, note, accidental, mode] = musical;
  const minor = mode === 'm' || mode.startsWith('min');
  const shift = accidental === '' ? 0 : '#♯'.includes(accidental) ? 1 : -1;
  const major = NOTES[note] + shift + (minor ? 3 : 0) + 12;
  return `${((major * 7 + 7) % 12) + 1}${minor ? 'A' : 'B'}`;
}
