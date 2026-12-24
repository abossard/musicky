import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { Track, TrackDetail } from '../../core/types';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { barTime } from '../../core/bars';
import { gridQuestions } from '../../web/deck/grids';
import { clearSongs, libraryOf, newSession, openStep, personOf, test } from './work';

/* The person corrects a track in the deck: its sections and its beat grid. */

const deck = (page: Page) => page.getByRole('region', { name: 'Deck' });
const picture = (page: Page) => page.getByRole('slider', { name: 'Playhead position' });
const editsOf = async (page: Page) => (await personOf(page.request)).edits;
const changed = (page: Page) => deck(page).getByRole('button', { name: /edited by you/ });

/** Drops a track into the deck by its name in the list, without sound. */
async function load(page: Page, title: string) {
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  await page.locator('.result').filter({ hasText: title }).first().click();
  await expect(deck(page).getByRole('heading')).toContainText(title);
  await deck(page).getByRole('button', { name: 'Stop' }).click();
}

/** The sound starts some bars before the first drop, so this start of a section must be the only one near the playhead. */
const trackWithClearDrop = async (request: APIRequestContext) =>
  clearSongs((await libraryOf(request)).tracks).find(({ sections }) => {
    const drop = sections.findIndex((s) => s.label === 'drop');
    return drop > 0 && drop < sections.length - 1 && [sections[drop - 1], sections[drop]].every((s) => s.end - s.start >= 8);
  })!;

/** The person moves the mouse to the right from the playhead, until the arrow says that something can move. 16 bars are in view. */
async function startOfDrop(page: Page) {
  const box = (await picture(page).boundingBox())!;
  const names = 58;
  const bar = (box.width - names) / 16;
  const y = box.y + 60;
  for (let x = box.x + names + (box.width - names) / 3 + 20; x < box.x + box.width; x += 12) {
    await page.mouse.move(x, y);
    if ((await picture(page).evaluate((element) => element.style.cursor)) === 'ew-resize') return { x, y, bar };
  }
  throw new Error('There is no start of a section to the right of the playhead.');
}

test('drag the start of a section, name it with a key, move the beats with keys, and bring the original back', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'A mouse and keys.');
  test.slow();
  const { id } = await newSession(request, `Sections ${Date.now()}`);
  await openStep(page, id, 'explore');
  const track = await trackWithClearDrop(request);
  await load(page, track.title);

  const start = await startOfDrop(page);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 2 * start.bar, start.y, { steps: 6 });
  await page.mouse.up();
  await expect(changed(page)).toHaveText(/Sections edited by you/);
  const drop = track.sections.findIndex((s) => s.label === 'drop');
  const at = track.grid.firstDownbeat + (track.sections[drop].start + 2) * track.grid.period * 4;
  await expect.poll(async () => (await editsOf(page))[track.id]?.sections).toEqual([
    { label: track.sections[drop - 1].label, start: expect.any(Number), end: expect.closeTo(at, 3) },
    { label: 'drop', start: expect.closeTo(at, 3), end: expect.any(Number) },
  ]);
  await deck(page).getByRole('button', { name: 'Stop' }).click();

  await page.keyboard.press('e');
  const row = deck(page).getByRole('group', { name: 'Section', exact: true });
  await page.keyboard.press('5');
  await expect(row.getByRole('button', { name: 'outro' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/#explore/);
  await page.keyboard.press('Escape');
  await expect(row).toHaveCount(0);

  await changed(page).click();
  await expect(changed(page)).toHaveCount(0);
  await expect.poll(async () => (await editsOf(page))[track.id]).toBeUndefined();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(changed(page)).toBeVisible();
  await changed(page).click();

  // Many presses of one key move the beats, also when the list has the focus. They are one step with undo.
  await page.getByRole('listbox', { name: 'Tracks' }).focus();
  await page.keyboard.press('g');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await editsOf(page))[track.id]?.grid?.firstDownbeat).toBeCloseTo(track.grid.firstDownbeat + 0.005, 4);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await editsOf(page))[track.id]).toBeUndefined();
  await page.keyboard.press('Escape');
  // Without an open part of the deck, a number goes to a step again.
  await page.keyboard.press('4');
  await expect(page).toHaveURL(/#build/);
});

test('the beats that the person moved with keys are saved before the next track comes', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'Keys.');
  const { id } = await newSession(request, `Nudge ${Date.now()}`);
  await openStep(page, id, 'explore');
  const track = await trackWithClearDrop(request);
  await load(page, track.title);
  await page.getByRole('searchbox', { name: 'Search' }).fill('');
  await page.getByRole('listbox', { name: 'Tracks' }).focus();
  await page.keyboard.press('g');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.locator('.result').filter({ hasNotText: track.title }).first().click();
  await expect(deck(page).getByRole('heading')).not.toContainText(track.title);
  await expect.poll(async () => (await editsOf(page))[track.id]?.grid?.firstDownbeat).toBeCloseTo(track.grid.firstDownbeat + 0.003, 4);
  expect(Object.keys(await editsOf(page))).toEqual([track.id]);
});

test('the deck stays whole when the person holds the playhead and goes to a different step', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'A mouse and keys.');
  const { id } = await newSession(request, `Hold ${Date.now()}`);
  await openStep(page, id, 'explore');
  await load(page, (await trackWithClearDrop(request)).title);
  const box = (await deck(page).locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height - 20, { steps: 4 });
  await page.keyboard.press('3');
  await expect(page).toHaveURL(/#check/);
  await page.mouse.up();
  await expect(page.getByText('Cannot show this part')).toHaveCount(0);
});

test('a drag ends without a change when a different track comes into the deck', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'A mouse and keys.');
  const { id } = await newSession(request, `Drag ${Date.now()}`);
  await openStep(page, id, 'explore');
  const { title } = await trackWithClearDrop(request);
  await load(page, title);
  await page.getByRole('searchbox', { name: 'Search' }).fill('');
  await page.getByRole('listbox', { name: 'Tracks' }).focus();
  const start = await startOfDrop(page);
  await page.mouse.down();
  await page.mouse.move(start.x + start.bar, start.y, { steps: 4 });
  // The key S plays a different track while the person holds the border.
  await page.keyboard.press('s');
  await expect(deck(page).getByRole('heading')).not.toContainText(title);
  await page.mouse.move(start.x + 2 * start.bar, start.y, { steps: 4 });
  await page.mouse.up();
  // The keys of the deck work again, and no track has an edit.
  await page.keyboard.press('g');
  await expect(deck(page).getByRole('group', { name: 'Beat grid', exact: true })).toBeVisible();
  expect(await editsOf(page)).toEqual({});
});

/** Brings the file of VirtualDJ back. */
let back = () => {};
test.afterEach(() => back());

/** The person works in VirtualDJ: the beats of a song move by some seconds. */
async function moveBeats(request: APIRequestContext, songs: [Track, seconds: number][]) {
  const pathOf = async ({ id }: Track) => ((await (await request.get(`/api/tracks/${id}`)).json()) as TrackDetail).path;
  const paths = await Promise.all(songs.map(([track]) => pathOf(track)));
  const database = join(paths[0].split('/Music/')[0], 'VirtualDJ/database.xml');
  const old = readFileSync(database, 'utf8');
  const parts = old.split(/(?= <Song )/).map((song) => {
    const at = paths.findIndex((path) => song.startsWith(` <Song FilePath="${path.replace(/&/g, '&amp;').replace(/'/g, '&apos;')}"`));
    if (at < 0) return song;
    const phase = Number(/ Phase="([^"]*)"/.exec(song)![1]);
    return song.replace(/ Phase="[^"]*"/, ` Phase="${phase + songs[at][1]}"`);
  });
  back = () => writeFileSync(database, old);
  writeFileSync(database, parts.join(''));
}

test('go through the beat grids that are different in VirtualDJ: take one, keep one, take all with a different bar 1', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'Keys.');
  test.slow();
  const questions = async () => gridQuestions((await libraryOf(request)).tracks, {});
  // In some real songs, VirtualDJ has a different beat grid already. They are also in the list.
  const real = await questions();
  const [first, second, third] = clearSongs((await libraryOf(request)).tracks).filter((t) => t.virtualDjGrid && !real.some(({ track }) => track.id === t.id));
  await moveBeats(request, [[first, 2 * first.grid.period], [second, second.grid.period], [third, 0.05]]);
  const all = real.length + 3;
  await expect.poll(async () => (await questions()).length, { timeout: 20_000 }).toBe(all);
  const now = await questions();
  const otherBar1 = now.filter(({ kind }) => kind === 'bar 1').length;

  const { id } = await newSession(request, `Beat grids ${Date.now()}`);
  await openStep(page, id, 'collect');
  await page.getByRole('button', { name: `Beat grids: ${all} tracks differ in VirtualDJ` }).click();
  const list = page.getByRole('list', { name: /different VirtualDJ beat grid/ });
  const rows = list.getByRole('listitem');
  await expect(rows).toHaveCount(all);
  const row = (track: Track) => list.locator(`[data-id="${track.id}"]`);
  await expect(row(first)).toContainText('bar 1 is 2 beats later');
  await expect(row(second)).toContainText('bar 1 is 1 beat later');
  await expect(row(third)).toContainText(/all beats \d+ ms later/);
  // The letters in the name of a snapshot are not decisions.
  await page.getByRole('button', { name: /^Snapshots/ }).click();
  await page.keyboard.type('vk');
  await expect(page.getByRole('textbox', { name: /snapshot/ })).toHaveValue('vk');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: `Use VirtualDJ for all ${otherBar1} with a different bar 1` }).click();
  await expect(rows.filter({ hasText: 'Use Musicky' })).toHaveCount(all - otherBar1);
  await expect.poll(async () => Object.values(await editsOf(page)).filter((edit) => edit.grid?.source === 'virtualdj').length).toBe(otherBar1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows.filter({ hasText: 'Use Musicky' })).toHaveCount(all);

  // After each decision, the next track in the list comes. The strongest difference is first.
  const next = now[now.findIndex(({ track }) => track.id === first.id) + 1].track;
  await row(first).getByRole('button', { name: /^Preview/ }).click();
  await expect(row(first)).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('v');
  await expect(row(first).getByRole('button', { name: 'Use Musicky' })).toHaveCount(0);
  await expect(row(next)).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('k');
  await expect(row(next).getByRole('button', { name: 'Use Musicky' })).toHaveCount(0);
  await expect(changed(page)).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'to decide' })).toHaveText(`${all - 2} of ${all} tracks to decide`);

  await page.getByRole('button', { name: 'Back to Collect' }).click();
  await page.getByRole('button', { name: /^Beat grids: \d+ tracks? differs? in VirtualDJ$/ }).click();
  await expect(rows).toHaveCount(all - 2);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => Object.values(await editsOf(page)).some((edit) => edit.grid)).toBe(false);
});

test('the corrections of a different program show at once, the person decides which source counts, and one key says that a section is right', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'A mouse and keys.');
  test.slow();
  const { id } = await newSession(request, `Sources ${Date.now()}`);
  await openStep(page, id, 'explore');
  const track = clearSongs((await libraryOf(request)).tracks).find(({ sections }) => sections.length > 3 && sections[1].label !== 'outro')!;
  await load(page, track.title);
  const { path } = (await (await request.get(`/api/tracks/${track.id}`)).json()) as TrackDetail;
  const folder = join(path.split('/Music/')[0], 'home/corrections', track.id);
  const ownFile = join(folder, 'musicky.json');
  const own = () => (existsSync(ownFile) ? (JSON.parse(readFileSync(ownFile, 'utf8')) as { sections: { label: string }[] }).sections.map((s) => s.label) : null);
  const { start, end } = track.sections[1];
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'bossylights.json'), JSON.stringify({ schema: 'song-corrections/1', sections: [{ start: barTime(track.grid, start), end: barTime(track.grid, end), label: 'outro' }] }));

  await page.keyboard.press('o');
  const sources = deck(page).getByRole('group', { name: 'Sources' });
  const other = sources.getByRole('listitem', { name: 'Bossylights' });
  await expect(other).toContainText('1 section');
  await expect(sources.getByRole('status')).toHaveText(`1 of ${track.sections.length} sections confirmed`);
  await other.getByRole('button', { name: 'Lower the priority of Bossylights' }).click();
  await expect(other).toContainText('ignored');
  await expect(sources.getByRole('status')).toHaveText(`0 of ${track.sections.length} sections confirmed`);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(sources.getByRole('status')).toHaveText(`1 of ${track.sections.length} sections confirmed`);
  await other.getByRole('button', { name: 'Copy to Musicky' }).click();
  await expect.poll(own).toEqual(['outro']);

  // One key for each section.
  await page.keyboard.press('Escape');
  await page.keyboard.press('e');
  const row = deck(page).getByRole('group', { name: 'Section', exact: true });
  for (let i = 0; i < track.sections.length; i++) await page.keyboard.press('ArrowUp');
  for (let i = 0; i < track.sections.length; i++) await page.keyboard.press('y');
  await expect(row.getByRole('button', { name: 'Confirm' })).toHaveAttribute('aria-pressed', 'true');
  await expect(deck(page).getByRole('button', { name: 'Confirmed', exact: true })).toBeVisible();
  await expect.poll(own).toEqual(track.sections.map((s, i) => (i === 1 ? 'outro' : s.label)));

  rmSync(join(folder, 'bossylights.json'));
  await changed(page).click();
  await expect(changed(page)).toHaveCount(0);
});
