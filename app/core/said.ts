import type { m } from '../words/compiled/messages';

type Messages = typeof m;
/** The name of a text in `app/words`. */
export type Key = keyof Messages;
type Values<K extends Key> = NonNullable<Parameters<Messages[K]>[0]>;

/** A text as data: which text, and its values. Only the browser makes the sentence, in the language of the person. */
export interface Said {
  say: Key;
  /** A list of texts becomes "a, b and c". */
  values?: Record<string, Value>;
}
type Value = string | number | Said | (string | Said)[];

export const said = <K extends Key>(say: K, ...[values]: object extends Values<K> ? [] : [values: { [name in keyof Values<K>]: Value }]): Said => ({ say, ...(values && { values }) });
