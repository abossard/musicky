import { describe, expect, test } from 'vitest';
import { applyToPerson, EMPTY_PERSON } from './person';
import { inPadOrder, matchesWords, padOf, placeWord, removeWord, renameWord, spellingOf, wordsOf } from './tags';
import type { Action, Person, Track } from './types';

const track = (id: string, ...tags: string[]) => ({ id, tags }) as Track;
const tracks = [track('a', 'peak', 'vocal'), track('b', 'Peak time'), track('c', 'vocal', 'voice')];
const person: Person = { ...EMPTY_PERSON, pad: { 0: { name: 'In the set', words: ['peak', null, null, null, null] }, 2: { name: 'Voice', words: ['vocal', 'voice', null, null, null] } } };
const pad = padOf(person);

test('the pad has three rows with five places, also before the person changes it', () => {
  expect(padOf(EMPTY_PERSON).map((r) => [r.name, r.words])).toEqual(['In the set', 'Sound', 'Voice'].map((name) => [name, [null, null, null, null, null]]));
});

test.each([
  ['  #female   voice ', 'female voice'],
  ['PEAK', 'peak'],
  ['New', 'New'],
  [' # ', ''],
])('the spelling of "%s" is "%s"', (word, spelled) => expect(spellingOf(word, ['peak'])).toBe(spelled));

test('each word has its number of songs', () => expect([...wordsOf(tracks)]).toEqual([['peak', 1], ['vocal', 2], ['Peak time', 1], ['voice', 1]]));

test('words are in the order of the pad, the others come last', () => expect(inPadOrder(['x', 'voice', 'a', 'peak'], pad)).toEqual(['peak', 'voice', 'x', 'a']));

/** The words of the songs and of the pad after the action. */
function after(action: Action) {
  const next = applyToPerson(person, action);
  return { songs: tracks.map((t) => (next.tags[t.id] ?? t.tags).join()), pad: padOf(next).map((r) => r.words.filter(Boolean).join()) };
}

test.each<[string, Action, string[], string[]]>([
  ['rename', renameWord(tracks, pad, 'vocal', 'sung'), ['peak,sung', 'Peak time', 'voice,sung'], ['peak', '', 'sung,voice']],
  ['rename to a word that exists joins the two', renameWord(tracks, pad, 'vocal', 'Voice'), ['peak,voice', 'Peak time', 'voice'], ['peak', '', 'voice']],
  ['rename only upper and lower case', renameWord(tracks, pad, 'peak', 'Peak'), ['vocal,Peak', 'Peak time', 'vocal,voice'], ['Peak', '', 'vocal,voice']],
  ['remove', removeWord(tracks, pad, 'vocal'), ['peak', 'Peak time', 'voice'], ['peak', '', 'voice']],
  ['a word moves to a new place', placeWord(pad, 1, 0, 'peak'), ['peak,vocal', 'Peak time', 'vocal,voice'], ['', 'peak', 'vocal,voice']],
  ['clear a place', placeWord(pad, 2, 0, null), ['peak,vocal', 'Peak time', 'vocal,voice'], ['peak', '', 'voice']],
])('%s', (_, action, songs, rows) => expect(after(action)).toEqual({ songs, pad: rows }));

describe('filter', () => {
  const song = { tags: ['peak', 'female voice', 'loved'], genres: ['Tech House'] };
  const rows = padOf({ pad: { 0: { name: 'In the set', words: ['peak', 'release', null, null, null] }, 2: { name: 'Voice', words: ['female voice', 'male voice', null, null, null] } } });
  test.each<[string[], string[], boolean]>([
    [[], [], true],
    [['peak', 'release'], [], true],
    [['release'], [], false],
    [['peak', 'female voice'], [], true],
    [['peak', 'male voice'], [], false],
    [['loved', 'Tech House'], [], true],
    [['loved', 'gone'], [], false],
    [[], ['loved'], false],
    [['peak'], ['male voice'], true],
  ])('%j without %j: %s', (words, without, matches) => expect(matchesWords(song, { words, without }, rows)).toBe(matches));
});
