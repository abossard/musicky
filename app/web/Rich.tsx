import { Fragment, type ReactNode } from 'react';

/** A text with parts such as "<b>3 tracks</b>". `parts` says how each one shows, so each language can put them in its own order. */
export function Rich({ text, parts }: { text: string; parts: Record<string, (inside: string) => ReactNode> }) {
  // Split gives three pieces for each part: the text before it, its name, and the text inside.
  const pieces = text.split(new RegExp(`<(${Object.keys(parts).join('|')})>(.*?)</\\1>`));
  return pieces.map((piece, i) => (i % 3 === 1 ? null : <Fragment key={i}>{i % 3 ? parts[pieces[i - 1]](piece) : piece}</Fragment>));
}
