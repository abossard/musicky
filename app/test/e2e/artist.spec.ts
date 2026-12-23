import { expect, type Page } from '@playwright/test';
import { indexArtists } from '../../core/artists';
import { artistKey } from '../../core/names';
import { LENGTH } from '../fixtures/services';
import { logosIn } from '../../core/logos';
import type { Track } from '../../core/types';
import { toScreen, WHOLE } from '../../web/views/explore/camera';
import { clearSongs, inSet, libraryOf, newSession, openStep, test } from './work';

/* The server asks a service of the tests, never the internet. `fixtures/services.ts` has the answers. */

const page_ = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
/** The list shows only the rows on the screen, so the search brings the track there. */
async function find(page: Page, title: string) {
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  return page.locator('.result', { hasText: title }).first();
}
/** A click anywhere on a row plays the track, also on the name of the artist. The name in the deck opens the page. */
async function openArtistOf(page: Page, track: Track, name: string) {
  await (await find(page, track.title)).getByText(track.artist).click();
  const deck = page.getByRole('region', { name: 'Deck' });
  await expect(deck).toContainText(track.title);
  await deck.getByRole('button', { name: 'Stop', exact: true }).click();
  await deck.getByRole('button', { name, exact: true }).click();
}

test('from a name to all tracks of the artist, to the set, and to the map', async ({ page, request, isMobile }) => {
  const { tracks } = await libraryOf(request);
  const artists = indexArtists(tracks);
  const namesOf = (track: Track) => artists.lineOf(track).filter((part) => part.role).map((part) => part.text);
  /** With own songs and with remixes for others. */
  const isBusy = (name: string) => {
    const { songs } = artists.find(name)!;
    return songs.length > 2 && songs.length < 12 && songs.some((s) => s.role === 'remixer');
  };
  // A song of this artist together with somebody else. In a short line of artists, all names are in view in the list.
  const own = clearSongs(tracks).toSorted((a, b) => a.artist.length - b.artist.length).find((t) => namesOf(t).length > 1 && namesOf(t).some(isBusy))!;
  const written = namesOf(own).find(isBusy)!;
  const { name, songs } = artists.find(written)!;
  const other = artists.find(namesOf(own).find((text) => text !== written)!)!;

  await openStep(page, (await newSession(request, 'Artist test')).id, 'explore');
  await openArtistOf(page, own, written);
  const artist = page_(page, name);
  await expect(artist).toContainText(`${songs.length} tracks`);
  await expect(artist.locator('.artist-song-play')).toHaveCount(songs.length);
  await expect(artist).toContainText('Remixes and edits');

  await artist.getByRole('button', { name: `Play the drop of ${own.title}` }).click();
  await expect(page.locator('.deck')).toContainText(own.title);
  await artist.getByRole('button', { name: `Add ${songs.length} to the set` }).click();
  await inSet(page, songs.length);
  await expect(artist.getByRole('button', { name: 'All are in the set' })).toBeDisabled();

  await artist.getByRole('button', { name: other.name }).last().click();
  await expect(page_(page, other.name)).toContainText(`${other.songs.length} track`);
  await page.getByRole('button', { name: 'Back' }).click();
  await artist.getByRole('button', { name: 'Show on the map' }).click();
  await expect(artist).toHaveCount(0);
  // The search before is gone.
  const found = page.getByRole('region', { name: 'Find tracks' }).getByRole('status');
  await expect(found).toHaveText(`${songs.length} tracks`);
  await page.getByRole('group', { name: 'Filters that are on' }).getByRole('button', { name }).click();
  await expect(found).toHaveText(`${tracks.length} tracks`);

  await page.getByRole('searchbox', { name: 'Search' }).fill(name.toLowerCase());
  await page.getByRole('list', { name: 'Artists that match' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(artist).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(artist).toHaveCount(0);

  if (isMobile) return; // A finger has no pointer that can rest on a dot.
  await page.getByRole('searchbox', { name: 'Search' }).fill('');
  const alone = tracks.find((t) => tracks.every((o) => o === t || Math.hypot(o.x! - t.x!, o.y! - t.y!) > 0.05) && t.x! > 0.2 && t.x! < 0.8 && t.y! > 0.2 && t.y! < 0.8)!;
  const map = page.getByRole('img', { name: /Sound map/ });
  const at = toScreen(WHOLE, (await map.boundingBox())!, { x: alone.x!, y: alone.y! });
  await map.hover({ position: { x: at.x - 40, y: at.y } });
  await map.hover({ position: at });
  const [credit] = artists.creditsOf(alone);
  await page.locator('.hover-card').getByRole('button', { name: credit.name, exact: true }).click();
  await expect(page_(page, artists.find(credit.name)!.name)).toBeVisible();
});

test('pictures and texts come after a yes, and the picture of the file can come back', async ({ page, request }) => {
  test.slow();
  await request.post('/api/online', { data: { allowed: false } });
  const { tracks } = await libraryOf(request);
  const artists = indexArtists(tracks);
  // The file of this song has only the logo of a shop. The file name has the same artist and title as the tag.
  const logos = logosIn(tracks);
  const track = clearSongs(tracks).find((t) => logos.has(t.cover!) && !t.release?.isrc && Math.abs(t.duration - LENGTH) > 10 && artistKey(t.file).startsWith(artistKey(t.artist)))!;
  const [credit] = artists.creditsOf(track);
  const { name } = artists.find(credit.name)!;
  await openStep(page, (await newSession(request, 'Online test')).id, 'explore');
  await openArtistOf(page, track, credit.name);
  const artist = page_(page, name);
  await expect(artist).toContainText('Musicky does not ask for pictures and texts.');
  await artist.getByRole('button', { name: 'Turn on' }).click();
  await expect(artist).toContainText('It sends only the names of artists and songs');
  await artist.getByRole('button', { name: 'Yes, ask them' }).click();
  await expect(artist).toContainText('DJ and producer, born in 1990');
  await expect(artist.getByRole('link', { name: 'Wikipedia' })).toBeVisible();
  const portrait = artist.getByRole('img', { name });
  await expect.poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await artist.getByRole('button', { name: 'Close' }).click();

  await (await find(page, track.title)).click();
  const cover = page.locator('.deck').getByRole('button', { name: 'Show the picture and the album' });
  await cover.click();
  const large = page.getByRole('dialog', { name: track.title });
  await expect(large).toContainText('from Deezer, a different version of this song', { timeout: 40_000 });
  const versionInDeck = () => cover.locator('img').getAttribute('src');
  const artwork = await versionInDeck();
  await large.getByRole('button', { name: 'Use the one in the file' }).click();
  await expect(large).toContainText('from the file');
  await large.getByRole('button', { name: 'Close' }).click();
  await expect.poll(versionInDeck).not.toBe(artwork);
  await page.getByRole('button', { name: 'Undo: show the picture of the file' }).click();
  await expect.poll(versionInDeck).toBe(artwork);
});
