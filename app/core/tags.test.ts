import { describe, expect, test } from 'vitest';
import { applyToPerson, EMPTY_PERSON } from './person';
import { said } from './said';
import { inPadOrder, keepWord, matchesWords, offeredWords, refuseWord, padOf, placeWord, removeWord, renameWord, spellingOf, wordsOf, withOneSpelling } from './tags';
import type { Action, Person, Track } from './types';

const track = (id: string, ...tags: string[]) => ({ id, tags }) as Track;
const tracks = [track('a', 'peak', 'vocal'), track('b', 'Peak time'), track('c', 'vocal', 'voice')];
const person: Person = { ...EMPTY_PERSON, pad: { 0: { name: 'In the set', words: ['peak', null, null, null, null] }, 2: { name: 'Voice', words: ['vocal', 'voice', null, null, null] } } };
const pad = padOf(person);

test('the pad has three rows with five places, also before the person changes it', () => {
  expect(padOf(EMPTY_PERSON).map((r) => [r.name, r.words])).toEqual([said('core_row_set'), said('core_row_sound'), said('core_row_vocals')].map((name) => [name, [null, null, null, null, null]]));
});

test.each([
  ['  #female   voice ', 'female voice'],
  ['PEAK', 'peak'],
  ['New', 'New'],
  [' # ', ''],
  // The same letters with accents as two codes, from a paste or from a file.
  ['u\u0308berliebe', '\u00dcberliebe'],
  ['Cafe\u0301', 'Caf\u00e9'],
])('the spelling of "%s" is "%s"', (word, spelled) => expect(spellingOf(word, ['peak', '\u00dcberliebe'])).toBe(spelled));

test('each word has its number of songs', () => expect([...wordsOf(tracks)]).toEqual([['peak', 1], ['vocal', 2], ['Peak time', 1], ['voice', 1]]));

test('two spellings of a word become the one that most songs have, and a song has each word one time', () => {
  const written = [['Dark', 'warm'], ['dark'], ['dark', 'Dark'], ['warm']].map((tags) => ({ tags }));
  const songs = withOneSpelling(written);
  expect(songs.map((s) => s.tags)).toEqual([['dark', 'warm'], ['dark'], ['dark'], ['warm']]);
  expect(songs[3]).toBe(written[3]);
  // The spelling of the person counts more than the one of most files.
  expect(withOneSpelling(written, ['Dark']).map((s) => s.tags)).toEqual([['Dark', 'warm'], ['Dark'], ['Dark'], ['warm']]);
  expect(withOneSpelling([{ tags: ['Cafe\u0301', 'Caf\u00e9'] }, { tags: ['cafe\u0301'] }]).map((s) => s.tags)).toEqual([['Caf\u00e9'], ['Caf\u00e9']]);
});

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

const offered = (id: string, words: string[], ...tags: string[]) => ({ ...track(id, ...tags), virtualDj: { words } });
const songs = [offered('a', ['Peak', 'dark']), offered('b', ['peak']), offered('c', ['PEAK', 'peak'], 'peak'), offered('d', ['dark']), track('e'), offered('f', ['Caf\u00e9']), offered('g', ['cafe\u0301'])];

test.each<[string, Person['answered'], string[]]>([
  ['a word of a tag is no offer', {}, ['Caf\u00e9 fg', 'dark ad', 'Peak ab']],
  ['an answer takes the offer of one song', { a: ['peak'], d: ['dark'] }, ['Caf\u00e9 fg', 'dark a', 'peak b']],
])('words from VirtualDJ: %s', (_, answered, expected) => {
  expect(offeredWords(songs, { answered }).map((o) => `${o.word} ${o.songs.map((s) => s.id).join('')}`)).toEqual(expected);
});

test.each<[string, Action, string[], string]>([
  ['keep', keepWord(songs.slice(0, 2), 'Peak', 'Peak', ['peak']), ['peak', 'peak'], 'peak'],
  ['keep as a different word', keepWord(songs.slice(0, 2), 'Peak', '#top ', []), ['top', 'top'], 'peak'],
  ['refuse', refuseWord(songs.slice(0, 2), 'Peak'), ['', ''], 'peak'],
])('an offer: %s', (_, action, tags, answered) => {
  const next = applyToPerson(EMPTY_PERSON, action);
  expect(['a', 'b'].map((id) => (next.tags[id] ?? []).join())).toEqual(tags);
  expect(next.answered).toEqual({ a: [answered], b: [answered] });
});
