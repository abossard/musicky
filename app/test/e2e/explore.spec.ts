import { expect, type Page } from '@playwright/test';
import { plain } from '../../core/names';
import { withoutCopies } from '../../core/songs';
import type { Library, Session, SessionInfo } from '../../core/types';
import { clearSongs, exactly, libraryOf, test } from './work';

let library: Library;
/** Each song only one time, as the list shows them. */
let count: number;

/** Each test works in its own new session, so it never sees the changes of a different test. */
test.beforeEach(async ({ page, request }) => {
  const session = (await (await request.post('/api/sessions', { data: { name: 'Explore test' } })).json()) as Session;
  await page.addInitScript((id) => localStorage.setItem('musicky.session', String(id)), session.id);
  library = await libraryOf(request);
  count = withoutCopies(library.tracks, new Set()).length;
  await page.goto('/#explore');
  await expect(found(page)).toHaveText(`${count} tracks`);
});

const found = (page: Page) => page.getByRole('region', { name: 'Find tracks' }).getByRole('status');
const tracks = (page: Page) => page.getByRole('listbox', { name: 'Tracks' }).getByRole('option');
const playButton = (page: Page) => page.getByRole('region', { name: 'Deck' }).getByRole('button', { name: /^(Play|Stop)$/ });
const inSet = (page: Page, text: string) => expect(page.getByRole('button', { name: /^Build/ })).toContainText(text);

test('find a track, hear it, put it into the set, and undo', async ({ page }) => {
  // The search needs no accents, and it knows a tempo.
  const { artist, title, grid } = clearSongs(library.tracks).find((t) => plain(t.artist) !== t.artist.toLowerCase())!;
  await page.getByRole('searchbox', { name: 'Search' }).fill(`${plain(artist).split(',')[0]} ${Math.floor(grid.bpm) - 1}-${Math.ceil(grid.bpm) + 1}`);
  await expect(found(page)).toHaveText('1 track');
  // From the search to the set without the pointer.
  await page.keyboard.press('Enter');
  await expect(page.locator('.deck')).toContainText(title);
  await expect(playButton(page)).toHaveText('Stop');
  await page.keyboard.press('Enter');
  await inSet(page, '1 in set');
  await page.getByRole('button', { name: `Remove ${title} from the set` }).click();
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
  const { tracks: all } = library;
  const [track] = clearSongs(all);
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
  await page.getByRole('button', { name: `Add ${count} to the set` }).click();
  await inSet(page, `${count} in set`);
});

test('rename, split and merge a sound group, each with one undo', async ({ page }) => {
  const group = (name: string) => page.getByRole('list', { name: 'Sound groups' }).getByRole('button', { name: new RegExp(`^${exactly(name)}`) });
  const change = async (name: string, action: string) => {
    await group(name).hover();
    await page.getByRole('button', { name: `Change the group ${name}` }).click();
    await page.locator('[popover]:popover-open').getByRole('button', { name: action, exact: true }).click();
  };
  await page.getByRole('button', { name: 'Filter' }).click();
  const groups = page.getByRole('list', { name: 'Sound groups' }).getByRole('listitem');
  const [first, second] = library.groups.map((g) => g.name);
  const start = library.groups.length;
  await expect(groups).toHaveCount(start);

  await change(first, 'Rename');
  await page.getByRole('textbox', { name: `New name for ${first}` }).fill('Basement');
  await page.keyboard.press('Enter');
  await expect(group('Basement')).toBeVisible();

  await change('Basement', 'Split in two');
  await expect(groups).toHaveCount(start + 1);
  await expect(group('Basement, ')).toBeVisible();

  await change(second, 'Basement');
  await expect(groups).toHaveCount(start);

  for (const count of [start + 1, start]) {
    await page.getByRole('button', { name: /^Undo/ }).click();
    await expect(groups).toHaveCount(count);
  }
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(group(first)).toBeVisible();
});
