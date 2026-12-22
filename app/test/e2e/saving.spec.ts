import { expect, test } from '@playwright/test';
import { add, inSet, newSession, openStep, sessionOf } from './work';

const ACTIONS = '**/api/sessions/*/actions';

test('changes wait while the server does not answer, and nothing is lost', async ({ page, request }) => {
  const { id } = await newSession(request, 'Server away');
  await openStep(page, id, 'explore');
  await page.route(ACTIONS, (route) => route.abort());
  await add(page, 'Untergrund');
  await add(page, 'Morning Ferry');
  await expect(page.getByRole('alert')).toContainText('2 changes are not saved yet');
  await inSet(page, 2);

  await page.unroute(ACTIONS);
  await expect(page.getByRole('status').filter({ hasText: 'All changes are saved' })).toBeVisible();
  await inSet(page, 2);
  expect((await sessionOf(request, id)).state.set).toHaveLength(2);
});

test('two windows with one session show each change at once', async ({ page, context, request }) => {
  const { id } = await newSession(request, 'Live windows');
  const other = await context.newPage();
  await openStep(page, id, 'explore');
  await openStep(other, id, 'explore');
  await inSet(other, 0);
  await add(page, 'Untergrund');
  await inSet(other, 1);
  await add(other, 'Morning Ferry');
  await inSet(page, 2);
  await page.getByRole('button', { name: /^Undo/ }).click();
  await inSet(other, 1);
});

test('a window that missed a change keeps the changes of both', async ({ page, context, request }) => {
  const { id } = await newSession(request, 'Two windows');
  const other = await context.newPage();
  await other.route('**/api/events', (route) => route.abort());
  await openStep(page, id, 'explore');
  await openStep(other, id, 'explore');
  await inSet(other, 0);
  await add(page, 'Untergrund');
  await inSet(page, 1);
  await add(other, 'Morning Ferry');
  await expect(other.getByText('changed in a different window')).toBeVisible();
  await inSet(other, 2);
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
  await add(page, 'Untergrund');
  await expect(page.getByRole('button', { name: /^Session Slow second/ })).toBeVisible();
  await expect.poll(async () => (await sessionOf(request, first.id)).state.set.length).toBe(1);
  await expect(page.getByRole('button', { name: /^Session Slow second/ })).toBeVisible();
  await inSet(page, 0);
});
