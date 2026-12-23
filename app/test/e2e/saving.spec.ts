import { expect } from '@playwright/test';
import { add, clearSongs, inSet, libraryOf, newSession, openStep, sessionOf, test } from './work';

test.skip(({ isMobile }) => isMobile, 'The size of the screen changes nothing here.');

const ACTIONS = '**/api/sessions/*/actions';
let one: string;
let other: string;
test.beforeEach(async ({ request }) => void ([one, other] = clearSongs((await libraryOf(request)).tracks).map((t) => t.title)));

test('changes wait while the server does not answer, and nothing is lost', async ({ page, request }) => {
  const { id } = await newSession(request, 'Server away');
  await openStep(page, id, 'explore');
  await page.route(ACTIONS, (route) => route.abort());
  await add(page, one);
  await add(page, other);
  await expect(page.getByRole('alert')).toContainText('2 changes not saved yet');
  await inSet(page, 2);

  await page.unroute(ACTIONS);
  await expect(page.getByRole('status').filter({ hasText: 'All changes are saved' })).toBeVisible();
  await inSet(page, 2);
  expect((await sessionOf(request, id)).state.set).toHaveLength(2);
});

test('two windows with one session show each change at once', async ({ page, context, request }) => {
  const { id } = await newSession(request, 'Live windows');
  const second = await context.newPage();
  await openStep(page, id, 'explore');
  await openStep(second, id, 'explore');
  await inSet(second, 0);
  await add(page, one);
  await inSet(second, 1);
  await add(second, other);
  await inSet(page, 2);
  await page.getByRole('button', { name: /^Undo/ }).click();
  await inSet(second, 1);
});

test('a window that missed a change keeps the changes of both', async ({ page, context, request }) => {
  const { id } = await newSession(request, 'Two windows');
  const second = await context.newPage();
  await second.route('**/api/events', (route) => route.abort());
  await openStep(page, id, 'explore');
  await openStep(second, id, 'explore');
  await inSet(second, 0);
  await add(page, one);
  await inSet(page, 1);
  await add(second, other);
  await expect(second.getByText('Another window changed this session')).toBeVisible();
  await inSet(second, 2);
  await expect.poll(async () => (await sessionOf(request, id)).state.set.length).toBe(2);
});

test('a change while a different session opens stays in its own session', async ({ page, request }) => {
  const first = await newSession(request, 'Slow first');
  const second = await newSession(request, 'Slow second');
  await openStep(page, first.id, 'explore');
  const later = (wait: number) => (route: { continue(): Promise<void> }) => new Promise((done) => setTimeout(done, wait)).then(() => route.continue());
  await page.route(`**/api/sessions/${second.id}`, later(500));
  await page.route(ACTIONS, later(500));
  await page.getByRole('button', { name: /^Session Slow first/ }).click();
  await page.getByRole('button', { name: /^Slow second/ }).first().click();
  await add(page, one);
  await expect(page.getByRole('button', { name: /^Session Slow second/ })).toBeVisible();
  await expect.poll(async () => (await sessionOf(request, first.id)).state.set.length).toBe(1);
  await expect(page.getByRole('button', { name: /^Session Slow second/ })).toBeVisible();
  await inSet(page, 0);
});
