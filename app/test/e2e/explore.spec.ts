import { expect, test, type Page } from '@playwright/test';
import type { Session } from '../../core/types';

/** Each test works in its own new session, so it never sees the changes of a different test. */
test.beforeEach(async ({ page, request }) => {
  const session = (await (await request.post('/api/sessions', { data: { name: 'Explore test' } })).json()) as Session;
  await page.addInitScript((id) => localStorage.setItem('musicky.session', String(id)), session.id);
  await page.goto('/#explore');
  await expect(found(page)).toHaveText('14 tracks');
});

const found = (page: Page) => page.getByRole('region', { name: 'Find tracks' }).getByRole('status');
const tracks = (page: Page) => page.getByRole('listbox', { name: 'Tracks' }).getByRole('option');
const inSet = (page: Page, text: string) => expect(page.getByRole('button', { name: /^Build/ })).toContainText(text);

test('find a track, hear it, put it into the set, and undo', async ({ page }) => {
  await page.getByRole('searchbox', { name: 'Search' }).fill('grusse 121-122');
  await expect(found(page)).toHaveText('1 track');
  await tracks(page).first().click();
  await expect(page.locator('.deck')).toContainText('Ålesund');
  await page.keyboard.press('Enter');
  await inSet(page, '1 in set');
  await page.getByRole('button', { name: 'Remove Ålesund from the set' }).click();
  await inSet(page, '0 in set');
  await page.reload();
  await expect(found(page)).toHaveText('1 track');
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
  await page.getByRole('button', { name: 'All sound groups' }).click();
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
