import { expect, test, type Page } from '@playwright/test';
import type { Library, Session, SessionInfo } from '../../core/types';

/** Each test works in its own new session, so it never sees the changes of a different test. */
test.beforeEach(async ({ page, request }) => {
  const session = (await (await request.post('/api/sessions', { data: { name: 'Explore test' } })).json()) as Session;
  await page.addInitScript((id) => localStorage.setItem('musicky.session', String(id)), session.id);
  await page.goto('/#explore');
  await expect(found(page)).toHaveText('14 tracks');
});

const found = (page: Page) => page.getByRole('region', { name: 'Find tracks' }).getByRole('status');
const tracks = (page: Page) => page.getByRole('listbox', { name: 'Tracks' }).getByRole('option');
const playButton = (page: Page) => page.getByRole('region', { name: 'Deck' }).getByRole('button', { name: /^(Play|Stop)$/ });
const inSet = (page: Page, text: string) => expect(page.getByRole('button', { name: /^Build/ })).toContainText(text);

test('find a track, hear it, put it into the set, and undo', async ({ page }) => {
  await page.getByRole('searchbox', { name: 'Search' }).fill('grusse 121-122');
  await expect(found(page)).toHaveText('1 track');
  // From the search to the set without the pointer.
  await page.keyboard.press('Enter');
  await expect(page.locator('.deck')).toContainText('Ålesund');
  await expect(playButton(page)).toHaveText('Stop');
  await page.keyboard.press('Enter');
  await inSet(page, '1 in set');
  await page.getByRole('button', { name: 'Remove Ålesund from the set' }).click();
  await inSet(page, '0 in set');
  await page.reload();
  await expect(found(page)).toHaveText('1 track');
});

test('the drops go on from a track in the list, and Enter adds the track after a click on a button', async ({ page, isMobile }) => {
  await page.getByRole('button', { name: 'Play the drops' }).click();
  await expect(tracks(page).and(page.locator('[data-sounds]'))).toBeInViewport();
  await page.getByRole('button', { name: 'Next drop' }).click();
  const row = page.locator('.result:not([data-sounds])').first();
  const title = (await row.locator('.result-name span').textContent())!;
  await row.click();
  await expect(page.locator('.deck')).toContainText(title);
  await expect(page.getByRole('button', { name: 'Stop the drops' })).toBeVisible();
  // The second click of a double click does not stop the sound.
  await page.getByRole('button', { name: 'Stop the drops' }).click();
  await row.dblclick();
  await expect(playButton(page)).toHaveText('Stop');
  if (isMobile) return;
  await page.getByRole('button', { name: 'Surprise me' }).click();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Added: /)).toBeVisible();
  await inSet(page, '1 in set');
  await expect(playButton(page)).toHaveText('Stop');
});

test('a filter that hides a track says so, and one click shows it', async ({ page, request }) => {
  const { tracks: all } = (await (await request.get('/api/library')).json()) as Library;
  const [track] = all;
  const other = all.find((t) => t.folder !== track.folder)!.folder;
  const [session] = (await (await request.get('/api/sessions')).json()) as SessionInfo[];
  const { step } = (await (await request.get(`/api/sessions/${session.id}`)).json()) as Session;
  await request.post(`/api/sessions/${session.id}/actions`, { data: { action: { type: 'scope', folders: [other] }, step } });
  await page.reload();
  await page.getByRole('searchbox', { name: 'Search' }).fill(track.title);
  await expect(found(page)).toHaveText('0 tracks');
  await expect(page.getByRole('button', { name: `Folder ${other}` })).toBeVisible();
  await page.getByRole('button', { name: /^Show \d+ tracks? from all music$/ }).click();
  await expect(tracks(page).filter({ hasText: track.title }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: `Folder ${other}` })).toHaveCount(0);
});

test('a line around the map chooses all tracks for the set', async ({ page }) => {
  await page.getByRole('button', { name: 'Draw a line around tracks' }).click();
  const map = (await page.getByRole('img', { name: /Sound map/ }).boundingBox())!;
  const corners = [[4, 60], [map.width - 4, 60], [map.width - 4, map.height - 4], [4, map.height - 4]];
  await page.mouse.move(map.x + 4, map.y + 60);
  await page.mouse.down();
  for (const [x, y] of corners) await page.mouse.move(map.x + x, map.y + y, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Add 14 to the set' }).click();
  await inSet(page, '14 in set');
});

test('rename, split and merge a sound group, each with one undo', async ({ page }) => {
  const group = (name: string) => page.getByRole('list', { name: 'Sound groups' }).getByRole('button', { name: new RegExp(`^${name}`) });
  const change = async (name: string, action: string) => {
    await group(name).hover();
    await page.getByRole('button', { name: `Change the group ${name}` }).click();
    await page.locator('[popover]:popover-open').getByRole('button', { name: action, exact: true }).click();
  };
  await page.getByRole('button', { name: 'Filter' }).click();
  const groups = page.getByRole('list', { name: 'Sound groups' }).getByRole('listitem');
  await expect(groups).toHaveCount(3);

  await change('Dark techno', 'Rename');
  await page.getByRole('textbox', { name: 'New name for Dark techno' }).fill('Basement');
  await page.keyboard.press('Enter');
  await expect(group('Basement')).toBeVisible();

  await change('Basement', 'Split in two');
  await expect(groups).toHaveCount(4);
  await expect(group('Basement, ')).toBeVisible();

  await change('Calm melodies', 'Basement');
  await expect(groups).toHaveCount(3);

  for (const count of [4, 3]) {
    await page.getByRole('button', { name: /^Undo/ }).click();
    await expect(groups).toHaveCount(count);
  }
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(group('Dark techno')).toBeVisible();
});
