import { describe, expect, test } from 'vitest';
import { indexArtists, summaryOf } from './artists';
import { logosIn } from './logos';
import { artistKey, learnNames, namesInTitle, splitArtists } from './names';
import type { Track } from './types';

/** The names of a line. A guest has a "+" in front. */
const names = (line: string, library: string[] = []) =>
  splitArtists(line, learnNames([line, ...library])).flatMap(({ text, role }) => (role ? `${role === 'guest' ? '+' : ''}${text}` : []));

test.each([
  ['Keinemusik x Rampa x Adam Port x &ME ft Chuala', ['Keinemusik', 'Rampa', 'Adam Port', '&ME', '+Chuala']],
  ['Polo & Pan', ['Polo & Pan']],
  ['Polo & Pan & Topic', ['Polo & Pan', 'Topic']],
  ['Jack Wins, Mr. Belt & Wezol', ['Jack Wins', 'Mr. Belt & Wezol']],
  ['Topic, Nova Lane & Fisher', ['Topic', 'Nova Lane', 'Fisher']],
  ['Bob Marley & The Wailers', ['Bob Marley & The Wailers']],
  ['Sailor & I, Nova Lane', ['Sailor & I', 'Nova Lane']],
  ['Tones and I vs. The Sponges', ['Tones and I', 'The Sponges']],
  ['Avicii ft Aloe Blacc vs M83 vs Ruta Prime & Ryos', ['Avicii', '+Aloe Blacc', 'M83', 'Ruta Prime', 'Ryos']],
  ['Kassette 9, Oskar Wende, feat, Skylr', ['Kassette 9', 'Oskar Wende', '+Skylr']],
  ['Cesaria Evora , MoBlack featuring. Benja', ['Cesaria Evora', 'MoBlack', '+Benja']],
  ['Lil Nas X ft Billy Ray Cyrus', ['Lil Nas X', '+Billy Ray Cyrus']],
  ['Earth, Wind & Fire', ['Earth, Wind & Fire']],
  ['10,000 Maniacs', ['10,000 Maniacs']],
  ['Th;en; AC/DC', ['Th;en', 'AC/DC']],
  ['', []],
])('the line "%s" has these artists', (line, wanted) => {
  expect(names(line)).toEqual(wanted);
  expect(splitArtists(line).map((part) => part.text).join('')).toBe(line);
});

test('other lines of the library teach what is one name', () => {
  expect(names('Solveig & Tide')).toEqual(['Solveig', 'Tide']);
  expect(names('Solveig & Tide', ['Solveig & Tide, Nova Lane'])).toEqual(['Solveig & Tide']);
  expect(names('Solveig & Tide, Nova Lane', ['Solveig'])).toEqual(['Solveig', 'Tide', 'Nova Lane']);
  expect(names('Alesso & The Chainsmokers', ['The Chainsmokers, Topic'])).toEqual(['Alesso', 'The Chainsmokers']);
  expect(names('Mara and Oskar', ['Mara', 'Oskar'])).toEqual(['Mara', 'Oskar']);
});

test.each([
  ['RÜFÜS DU SOL', 'Rufus du Sol', true],
  ['FISHER (OZ)', 'Fisher', true],
  ['Mr. M!X', 'Mr Mix', true],
  ['The Script', 'Script', true],
  ['Polo & Pan', 'Polo and Pan', true],
  ['Ke$ha', 'Kesha', true],
  ['Hørger', 'Horger', true],
  ['&ME', 'Me', false],
  ['¥$', '$$', false],
])('"%s" and "%s" are the same artist: %s', (one, other, same) => expect(artistKey(one) === artistKey(other)).toBe(same));

test.each([
  ['Untergrund (Original Mix)', []],
  ['Untergrund (Extended Mix) (Clean)', []],
  ['Untergrund (Nova Lane & Topic Extended Remix)', ['remixer Nova Lane & Topic']],
  ["Untergrund (Nova Lane's VIP Mix)", ['remixer Nova Lane']],
  ["Untergrund (Extended Nova Lane 'Sunrise' Edit) [2024]", ['remixer Nova Lane']],
  ['Untergrund (feat. Topic) [Nova Lane 2K24 Club Edit]', ['guest Topic', 'remixer Nova Lane']],
  ['Untergrund (Nova Lane Remix', ['remixer Nova Lane']],
])('the title "%s" names %s', (title, wanted) => expect(namesInTitle(title).map(({ role, text }) => `${role} ${text}`)).toEqual(wanted));

let count = 0;
const song = (artist: string, title: string, more: Partial<Track> = {}) =>
  ({ id: `${count++}`, artist, title, key: '8A', duration: 200, grid: { bpm: 124, period: 0.48, firstDownbeat: 0, confidence: null }, tags: [], ...more }) as Track;

describe('the artists of a library', () => {
  const library = [
    song('NOVA LANE', 'Paper Moons', { grid: { bpm: 122, period: 0.49, firstDownbeat: 0, confidence: null }, release: { label: 'Harbour', album: 'Moons', year: 2021 } }),
    song('Nóva Lane, Topic', 'Glasshouse', { key: '4A', release: { label: 'harbour', year: 2024 } }),
    song('Nóva Lane, Topic', 'Glasshouse (Radio Edit)'),
    song('Topic', 'Ferry (Nova Lane Vegas Edit)'),
    song('Mara', 'Ferry (Nova Lane Remix)'),
    song('Mara', 'Tide (Ruta Prime The Days Edit)'),
    song('Mara', 'Tide (Ruta Prime Shiver Edit)', { release: { remixer: 'Ruta Prime' } }),
  ];
  const artists = indexArtists(library);

  test('all spellings and all roles come together', () => {
    const artist = artists.find('nova lane')!;
    // Two spellings with the same use: the one with the accent wins.
    expect(artist.name).toBe('Nóva Lane');
    expect(artist.songs.map((s) => s.role)).toEqual(['artist', 'artist', 'artist', 'remixer', 'remixer']);
    expect(artists.find('Ruta Prime')!.songs).toHaveLength(2);
    expect(artists.creditsOf(library[3])).toEqual([{ key: 'topic', name: 'Topic', role: 'artist' }, { key: 'novalane', name: 'Nova Lane', role: 'remixer' }]);
    expect(artists.find('Nobody')).toBeUndefined();
  });

  test('the summary counts what is usual', () => {
    expect(summaryOf(artists.find('Nova Lane')!, artists)).toMatchObject({
      bpm: { low: 122, high: 124 },
      years: { first: 2021, last: 2024 },
      keys: [{ name: '8A', count: 4 }, { name: '4A', count: 1 }],
      labels: [{ name: 'Harbour', count: 2 }],
      albums: [{ name: 'Moons', count: 1 }],
      together: [{ name: 'Topic', count: 3 }, { name: 'Mara', count: 1 }],
    });
  });

  test('a copy of a file does not count as one more track with an artist', () => {
    const files = library.map((t) => ({ ...t, sound: t.id }));
    const twice = indexArtists([...files, { ...files[1], id: 'copy' }]);
    expect(summaryOf(twice.find('Nova Lane')!, twice).together).toEqual([{ name: 'Topic', count: 3 }, { name: 'Mara', count: 1 }]);
  });

  test.each([
    ['nova', ['Nóva Lane']],
    ['lane', ['Nóva Lane']],
    ['ová', []],
    ['n', []],
  ])('the search for "%s" finds %s', (text, wanted) => expect(artists.search(text, 3).map((a) => a.name)).toEqual(wanted));
});

const four = ['Nova Lane', 'Topic', 'Mara', 'Fisher'];
test.each([
  ['a logo on songs of four artists', four.map((artist, i) => song(artist, `Song ${i}`, { cover: 'x' })), ['x']],
  ['a logo with the name of the shop as album on some songs', four.map((artist, i) => song(artist, `Song ${i}`, { cover: 'x', release: { album: i ? 'Shop' : undefined } })), ['x']],
  ['the picture of a collection', four.map((artist, i) => song(artist, `Song ${i}`, { cover: 'x', release: { album: 'Best of 2025' } })), []],
  ['one album of one artist', four.map((guest, i) => song(`Nova Lane ft ${guest}`, `Song ${i}`, { cover: 'x' })), []],
  ['four versions of one song', four.map((guest) => song(`Nova Lane vs ${guest}`, `Moons (${guest} Edit)`, { cover: 'x' })), []],
  ['three songs', four.slice(1).map((artist, i) => song(artist, `Song ${i}`, { cover: 'x' })), []],
])('%s', (_, tracks, logos) => expect([...logosIn(tracks)]).toEqual(logos));
