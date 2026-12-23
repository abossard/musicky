import { expect, type Page } from '@playwright/test';
import { withoutCopies } from '../../core/songs';
import type { Library, ServerEvent } from '../../core/types';
import { act, libraryOf, newSession, openStep, personOf, test } from './work';

/* The person gives the tracks their words. */

/** Words that no file of the library has. */
const WORD = 'test floor';
const NEW_NAME = 'test club';

let library: Library;
let session: number;
let songs: Library['tracks'];

test.beforeEach(async ({ page, request }) => {
  library = await libraryOf(request);
  songs = withoutCopies(library.tracks, new Set());
  session = (await newSession(request, 'Tag test')).id;
  await openStep(page, session, 'explore');
  await expect(found(page)).toHaveText(`${songs.length} tracks`);
});

const found = (page: Page) => page.getByRole('region', { name: 'Find tracks' }).getByRole('status');
const rows = (page: Page) => page.getByRole('listbox', { name: 'Tracks' }).getByRole('option');
const line = (page: Page) => page.locator('.result[data-active]');
const pad = (page: Page) => page.getByRole('group', { name: 'Tag pad' });
const place = (page: Page, word: string) => pad(page).getByRole('button', { name: word, exact: true });
const deck = (page: Page) => page.getByRole('region', { name: 'Deck' });
const titleOf = async (page: Page) => (await line(page).locator('.result-name > span').textContent())!;
const taggedWith = async (page: Page, word: string) => Object.values((await personOf(page.request)).tags).filter((tags) => tags.includes(word)).length;

/** A word on the first place, without a song. */
async function putWord(page: Page) {
  await page.keyboard.press('q');
  await page.getByRole('textbox', { name: 'New word' }).fill(`#${WORD}`);
  await page.keyboard.press('Enter');
  await expect(place(page, WORD)).toBeVisible();
}

test('the keys give words to the line with the frame and to the chosen tracks', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keys.');
  await rows(page).first().click();
  await page.keyboard.press('t');
  await expect(pad(page)).toBeVisible();
  expect((await pad(page).boundingBox())!.height).toBeLessThanOrEqual(170);
  await putWord(page);
  expect(await taggedWith(page, WORD)).toBe(0);

  // A key right after Down is for the new line, and this line plays.
  const before = (await line(page).getAttribute('id'))!;
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('q');
  await expect(line(page)).not.toHaveId(before);
  await expect(line(page)).toContainText(WORD);
  await expect(page.locator(`#${before}`)).not.toContainText(WORD);
  const title = await titleOf(page);
  await expect(pad(page)).toContainText(title);
  await expect(deck(page).getByRole('heading')).toContainText(title);
  await expect(line(page)).toHaveAttribute('data-sounds', 'true');
  await expect(place(page, WORD)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('q');
  await expect(line(page)).not.toContainText(WORD);

  // Two chosen tracks: one has the word, then both, then none.
  await page.keyboard.press('q');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(place(page, WORD)).toHaveAttribute('aria-pressed', 'mixed');
  await page.keyboard.press('q');
  await expect.poll(() => taggedWith(page, WORD)).toBe(2);
  await page.keyboard.press('q');
  await expect.poll(() => taggedWith(page, WORD)).toBe(0);
  await page.keyboard.press('q');

  // Rename on all songs, one step with undo. Then the name of the row.
  await place(page, WORD).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename on 2 songs' }).click();
  await page.getByRole('textbox', { name: `New name for ${WORD}` }).fill(NEW_NAME);
  await page.keyboard.press('Enter');
  await expect(place(page, NEW_NAME)).toBeVisible();
  await expect.poll(() => taggedWith(page, NEW_NAME)).toBe(2);
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(place(page, WORD)).toBeVisible();
  await expect.poll(() => taggedWith(page, WORD)).toBe(2);
  await pad(page).getByRole('button', { name: 'In the set', exact: true }).dblclick();
  await page.getByRole('textbox', { name: 'Name of the row' }).fill('When');
  await page.keyboard.press('Enter');
  await expect(pad(page).getByRole('group', { name: 'When' })).toBeVisible();

  // The first Escape clears the choice, the second one closes the pad.
  await page.keyboard.press('Escape');
  await expect(rows(page).and(page.locator('[aria-selected="true"]'))).toHaveCount(0);
  await expect(pad(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pad(page)).toHaveCount(0);
});

test('no tag, without a word, and a list that stays while the pad is open', async ({ page, request }) => {
  const untagged = songs.filter((t) => !t.tags.length);
  const [track] = untagged;
  await act(request, session, { type: 'padRow', row: 0, to: { name: 'In the set', words: [WORD, null, null, null, null] } });
  await act(request, session, { type: 'tag', ids: [track.id], tag: WORD, on: true, before: { [track.id]: [] } });
  await page.reload();
  const left = untagged.length - 1;
  await page.getByRole('button', { name: `No tag ${left}` }).click();
  await expect(found(page)).toHaveText(`${left} tracks`);

  await page.getByRole('button', { name: 'Tag', exact: true }).click();
  await rows(page).first().click();
  await place(page, WORD).click();
  await expect(line(page)).toContainText(WORD);
  await expect(found(page)).toHaveText(`${left} tracks`);
  await pad(page).getByRole('button', { name: 'Close' }).click();
  await expect(found(page)).toHaveText(`${left - 1} tracks`);

  await page.getByRole('group', { name: 'Filters that are on' }).getByRole('button', { name: 'No tag' }).click();
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('group', { name: 'In the set' }).getByRole('button', { name: WORD }).click({ modifiers: ['Alt'] });
  await expect(found(page)).toHaveText(`${songs.length - 2} tracks`);
  await page.getByRole('group', { name: 'Filters that are on' }).getByRole('button', { name: `without ${WORD}` }).click();
  await expect(found(page)).toHaveText(`${songs.length} tracks`);

  await rows(page).filter({ hasText: WORD }).first().click();
  await deck(page).getByRole('button', { name: /^Tags:/ }).click();
  await expect(page.getByRole('dialog', { name: 'Tags' }).getByRole('group', { name: 'In the set' }).getByRole('button', { name: WORD })).toHaveAttribute('aria-pressed', 'true');
});

test('after an analysis with new tracks, one button opens the pad for the tracks without a tag', async ({ page }) => {
  const ended: ServerEvent = { type: 'job', job: { job: 'analyze', running: false, progress: 1, message: '2 new tracks are ready.', failed: false, log: [] } };
  await page.route('**/api/events', (route) => route.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify(ended)}\n\n` }));
  await page.goto('/#collect');
  await page.reload();
  await page.getByRole('button', { name: 'Tag them' }).click();
  await expect(pad(page)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Filters that are on' }).getByRole('button', { name: 'No tag' })).toBeVisible();
  await expect(found(page)).toHaveText(`${songs.filter((t) => !t.tags.length).length} tracks`);
});
