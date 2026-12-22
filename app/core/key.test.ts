import { expect, test } from 'vitest';
import { toCamelot } from './key';

test.each([
  ['8A', '8A'], ['08a', '8A'], [' 12B ', '12B'],
  ['Am', '8A'], ['C', '8B'], ['F#m', '11A'], ['F#', '2B'], ['Ebm', '2A'], ['G#', '4B'], ['A#m', '3A'],
  ['A Minor', '8A'], ['Gb Major', '2B'], ['D# Minor', '2A'], ['Cb', '1B'], ['Bbmin', '3A'], ['B', '1B'], ['Bb', '6B'],
  ['13A', null], ['o', null], ['', null], [null, null],
])('%s is %s', (text, camelot) => expect(toCamelot(text)).toBe(camelot));
