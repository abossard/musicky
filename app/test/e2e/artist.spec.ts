import { expect, test, type Page } from '@playwright/test';
import type { Library } from '../../core/types';
import { toScreen, WHOLE } from '../../web/views/explore/camera';
import { inSet, newSession, openStep } from './work';

/* The server asks a service of the tests, never the internet. `fixtures/services.ts` has the answers. */

const page_ = (page: Page, name: string) => page.getByRole('dialog', { name });
/** The list shows only the rows on the screen, so the search brings the track there. */
async function find(page: Page, title: string) {
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  return page.locator('.result', { hasText: title });
}

test('from a name to all tracks of the artist, to the set, and to the map', async ({ page, request, isMobile }) => {
  await openStep(page, (await newSession(request, 'Artist test')).id, 'explore');
  await (await find(page, 'Signal Loss')).getByRole('button', { name: 'Kassette 9', exact: true }).click();
  const artist = page_(page, 'Kassette 9');
  // The own track, the one together with a different artist, and the remix.
  await expect(artist).toContainText('3 tracks');
  await expect(artist.getByRole('listitem')).toHaveCount(3);
  await expect(artist).toContainText('Remixes and edits');
  await expect(artist).toContainText('Kellerraum');

  await artist.getByRole('button', { name: 'Play the drop of Untergrund (Original Mix)' }).click();
  await expect(page.locator('.deck')).toContainText('Untergrund');
  await artist.getByRole('button', { name: 'Add 3 to the set' }).click();
  await inSet(page, 3);
  await expect(artist.getByRole('button', { name: 'All are in the set' })).toBeDisabled();

  await artist.getByRole('button', { name: 'Ruta Prime' }).last().click();
  await expect(page_(page, 'Ruta Prime')).toContainText('2 tracks');
  await page.getByRole('button', { name: 'Back' }).click();
  await artist.getByRole('button', { name: 'Show on the map' }).click();
  await expect(artist).toHaveCount(0);
  // The search before is gone.
  await expect(page.getByRole('region', { name: 'Find tracks' }).getByRole('status')).toHaveText('3 tracks');
  await page.getByRole('group', { name: 'Filters that are on' }).getByRole('button', { name: 'Kassette 9' }).click();
  await expect(page.getByRole('region', { name: 'Find tracks' }).getByRole('status')).toHaveText('14 tracks');

  await page.getByRole('searchbox', { name: 'Search' }).fill('juno');
  await page.getByRole('list', { name: 'Artists that match' }).getByRole('button', { name: /^Juno Hale/ }).click();
  await expect(page_(page, 'Juno Hale')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page_(page, 'Juno Hale')).toHaveCount(0);

  if (isMobile) return; // A finger has no pointer that can rest on a dot.
  await page.getByRole('searchbox', { name: 'Search' }).fill('');
  const { tracks } = (await (await request.get('/api/library')).json()) as Library;
  const { x, y } = tracks.find((t) => t.title === 'Rooftop Runner')!;
  const map = page.getByRole('img', { name: /Sound map/ });
  const box = (await map.boundingBox())!;
  const at = toScreen(WHOLE, box, { x: x!, y: y! });
  await map.hover({ position: { x: at.x - 40, y: at.y } });
  await map.hover({ position: at });
  await page.locator('.hover-card').getByRole('button', { name: 'Copper Finch' }).click();
  await expect(page_(page, 'Copper Finch')).toBeVisible();
});

test('pictures and texts come after a yes, and the picture of the file can come back', async ({ page, request }) => {
  await request.post('/api/online', { data: { allowed: false } });
  await openStep(page, (await newSession(request, 'Online test')).id, 'explore');
  await (await find(page, 'Hold The Line')).getByRole('button', { name: 'Juno Hale' }).click();
  const artist = page_(page, 'Juno Hale');
  await expect(artist).toContainText('Musicky does not ask for pictures and texts.');
  await artist.getByRole('button', { name: 'Turn on' }).click();
  await expect(artist).toContainText('It sends only the names of artists and songs');
  await artist.getByRole('button', { name: 'Yes, ask them' }).click();
  await expect(artist).toContainText('Invented DJ and producer, born in 1990');
  await expect(artist.getByRole('link', { name: 'Wikipedia' })).toBeVisible();
  const portrait = artist.getByRole('img', { name: 'Juno Hale' });
  await expect.poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await artist.getByRole('button', { name: 'Close' }).click();

  // The file of this song has no picture.
  await (await find(page, 'Glasshouse')).click();
  const cover = page.locator('.deck').getByRole('button', { name: 'Show the picture and the album' });
  await expect(cover.locator('img')).toBeVisible({ timeout: 20_000 });
  await cover.click();
  const large = page.getByRole('dialog', { name: 'Glasshouse' });
  await expect(large).toContainText('from Deezer, a different version of this song');
  await large.getByRole('button', { name: 'Show no picture' }).click();
  await expect(large).toContainText('This track has no picture.');
  await large.getByRole('button', { name: 'Close' }).click();
  await expect(cover.locator('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo: show the picture of the file' }).click();
  await expect(cover.locator('img')).toBeVisible();
});
