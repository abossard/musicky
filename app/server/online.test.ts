import { expect, test } from 'vitest';
import { chooseArtist, chooseSong, findSong, type Song } from './deezer';
import { pagesFor, readText } from './wikipedia';

/* Real answers of Deezer and Wikipedia, only with the fields that Musicky reads. No test uses the network. */

const picture = (kind: string, name: string) => `https://cdn-images.dzcdn.net/images/${kind}/${name}/1000x1000-000000-80-0-0.jpg`;
const track = (artist: string, title: string, duration: number, album: string, contributors?: string[]) => ({
  title, duration, link: `https://www.deezer.com/track/${title.length}${duration}`,
  artist: { name: artist, link: 'https://www.deezer.com/artist/1', picture_xl: picture('artist', 'a1') },
  contributors: contributors?.map((name) => ({ name, link: 'https://www.deezer.com/artist/2', picture_xl: picture('artist', '') })),
  album: { title: album, cover_xl: picture('cover', album.replace(/\W/g, '')) },
});
const RUFUS = [
  track('RÜFÜS', 'In the Moment (Adriatique Remix)', 250, 'In the Moment (Adriatique Remix)'),
  track('RÜFÜS', 'In the Moment (Adriatique Extended Remix)', 312, 'In the Moment (Adriatique Extended Remix)'),
  track('RÜFÜS', 'In the Moment', 278, 'Inhale / Exhale'),
];
const LEVELS = [
  track('Avicii', 'Levels (Radio Edit)', 201, 'Birthday party 2020'),
  track('Avicii', 'Levels (Original Version)', 339, 'Levels'),
  track('Avicii', 'Levels (Skrillex Remix)', 281, 'Levels (Remixes)'),
];
const MEMORIES = [track('David Guetta', 'Memories (feat. Kid Cudi)', 210, 'One Love')];
const BETTER = [
  track('The Karaoke Channel', 'Better Off Alone (Radio Edit) [In the Style of Alice Deejay]', 174, 'Karaoke'),
  track('Alice Deejay', 'Better Off Alone', 214, 'Better Off Alone'),
];
const song = (artist: string, title: string, duration: number): Song => ({ artist, title, duration });

test.each([
  ['the same remix and length', song('RUFUS DU SOL', 'In The Moment (Adriatique Remix) (Extended Mix)', 312), RUFUS, 'recording', 'In the Moment (Adriatique Extended Remix)'],
  ['the same remix with a different length', song('RUFUS DU SOL', 'In The Moment (Adriatique Remix) (Clean)', 340), RUFUS, 'song', 'In the Moment (Adriatique Remix)'],
  ['an edit by somebody: the artwork of the song', song('RUFUS DU SOL', 'In The Moment (Nova Lane Bootleg)', 200), RUFUS, 'song', 'Inhale / Exhale'],
  ['the single is better than a collection', song('Avicii', 'Levels (Nova Lane Edit) (Clean)', 180), LEVELS, 'song', 'Levels'],
  ['a guest in the title of the answer', song('Kid Cudi vs Nova Lane', 'Memories (Bootleg)', 180), MEMORIES, 'song', 'One Love'],
  ['a karaoke version is a different song', song('Alice Deejay', 'Better Off Alone (Original Mix)', 174), BETTER, 'song', 'Better Off Alone'],
  ['two songs in one', song('Avicii vs Nova Lane', 'Levels vs Moons (Bootleg)', 200), LEVELS, null, undefined],
  ['a different artist', song('Nova Lane', 'Levels', 201), LEVELS, null, undefined],
])('%s', (_, wanted, answers, same, album) => {
  const found = chooseSong(wanted, answers);
  expect([found?.same ?? null, found?.album]).toEqual([same, album]);
});

test('the number of the recording is the first question, and a wrong number leads to the search', async () => {
  const asked: string[] = [];
  const ask = (answers: Record<string, unknown>) => async (path: string) => {
    asked.push(path);
    return Object.entries(answers).find(([start]) => path.startsWith(start))![1];
  };
  const wanted = { ...song('RUFUS DU SOL', 'In The Moment (Adriatique Remix) (Extended Mix)', 312), isrc: 'USRE12500081' };
  expect(await findSong(ask({ '/track/isrc:USRE12500081': RUFUS[1] }), wanted)).toMatchObject({ same: 'recording', cover: expect.stringContaining('IntheMomentAdriatiqueExtendedRemix'), artists: [{ name: 'RÜFÜS' }] });
  const none = { error: { type: 'DataException', message: 'no data', code: 800 } };
  expect(await findSong(ask({ '/track': none, '/search': { data: [] } }), wanted)).toBeNull();
  expect(await findSong(ask({ '/track': MEMORIES[0], '/search': { data: RUFUS } }), wanted)).toMatchObject({ same: 'recording' });
  expect(asked[2]).toBe('/search?limit=15&q=RUFUS%20DU%20SOL%20In%20The%20Moment');
});

test('Deezer has a grey picture for an unknown artist, and more than one artist with a name', () => {
  const artist = (name: string, nb_fan: number, image = 'x1') => ({ name, nb_fan, link: 'https://www.deezer.com/artist/3', picture_xl: picture('artist', image) });
  expect(chooseArtist('HUGEL', [artist('Hugel', 90), artist('HUGEL', 210_000), artist('Hugel & Friends', 900_000)])).toMatchObject({ name: 'HUGEL', picture: picture('artist', 'x1') });
  expect(chooseArtist('Levi', [artist('Levi', 4000), artist('LEVI', 3000)])).toBeNull();
  expect(chooseArtist('Levi', [artist('Levi', 4000, '')])).toMatchObject({ picture: null });
});

const page = (title: string, description: string | undefined, extract = `${title} is known.`) => ({ title, description, extract, fullurl: `https://en.wikipedia.org/wiki/${title}` });
const FISHER = [
  page('Fisher', 'Topics referred to by the same term'),
  page('Fisher (band)', 'American band'),
  page('Fisher (musician)', 'Australian music producer and DJ (born 1985)', 'Paul Nicholas Fisher (born 5 November 1985), known by the stage name Fisher, is an Australian music producer.\nHe was a surfer.'),
];

test.each([
  ['Fisher', FISHER, { about: 'Australian music producer and DJ', since: { year: 1985, born: true }, link: 'https://en.wikipedia.org/wiki/Fisher (musician)', text: expect.stringMatching(/producer\.$/) }],
  ['RUFUS DU SOL', [page('Rüfüs Du Sol', 'Australian alternative dance group', 'Rüfüs Du Sol is a group from Sydney. It was formed in 2010.')], { since: { year: 2010, born: false } }],
  ['Topic', [page('Topic (DJ)', 'German DJ and producer (born 1992)', 'Tobias Topic (German: [toˈbiːas ˈtoːpɪtʃ]; born 23 March 1992) is a German DJ.')], { text: 'Tobias Topic is a German DJ.', since: { year: 1992, born: true } }],
  ['Rihanna', [page('Rihanna', 'Barbadian singer (born 1988)')], { about: 'Barbadian singer', since: { year: 1988, born: true } }],
  ['Amari', [page('Amari (group)', 'American band')], null],
  ['Fisher', FISHER.slice(0, 2), null],
  ['&ME', [page('&Me', '2013 Belgian film')], null],
  ['Rebuke', [page('Rebuke', undefined), { title: 'Rebuke (DJ)', missing: true }], null],
  ['Nova Lane', [], null],
])('the page about %s', (name, pages, wanted) => {
  const found = readText(name, { query: { pages } });
  if (wanted) expect(found).toMatchObject(wanted);
  else expect(found).toBeNull();
});

test('one question asks for all pages that a name can have', () => {
  expect(pagesFor(['HUGEL'])).toEqual(expect.arrayContaining(['HUGEL', 'Hugel (DJ)', 'Hugel (musician)']));
  expect(pagesFor(['A|B', 'C#']).length).toBe(0);
});
