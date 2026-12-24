import { expect } from '@playwright/test';
import { changeGrid, changeSections } from '../../core/edits';
import { newLink } from '../../core/graph';
import type { Track, TrackDetail } from '../../core/types';
import { act, clearSongs, libraryOf, newSession, openStep, test } from './work';

/** Three files with a check of the sound, on a computer that can be busy, in milliseconds. */
const WRITE = 30_000;

test('the plan says what the person changed, the write puts it into the files and into two lists, and undo takes it back', async ({ page, request }) => {
  test.slow();
  const session = await newSession(request, `Export ${Date.now()}`);
  const isSteady = (t: Track) => t.virtualDjGrid != null && Math.abs(t.virtualDjGrid.bpm - t.grid.bpm) < 0.1;
  const [first, second, third, other] = clearSongs((await libraryOf(request)).tracks).filter((t) => isSteady(t) && t.sections.length > 3);
  await act(request, session.id, { type: 'add', ids: [first.id, second.id, third.id], phase: 'peak' });
  await act(request, session.id, { type: 'aside', ids: [third.id], aside: true });
  await act(request, session.id, { type: 'edit', edits: { [first.id]: { grid: changeGrid(first.grid, { beats: 2 }), sections: changeSections(first, { type: 'split', bar: 1, label: 'breakdown' }) } } });
  await act(request, session.id, { type: 'link', link: newLink(first.id, second.id) });

  await act(request, session.id, { type: 'tag', ids: [other.id], tag: 'late night', on: true, before: { [other.id]: other.tags } });

  const tagOf = async () => ((await (await request.get(`/api/tracks/${first.id}`)).json()) as TrackDetail).hiddenTag;
  const before = await tagOf();

  await openStep(page, session.id, 'export');
  const line = (title: string) => page.getByRole('row').filter({ hasText: title });
  await expect(line(first.title)).toContainText('beat grid and 1 section edited by you, 1 link');
  await expect(line(first.title)).not.toContainText('beat grid:');
  await expect(page.getByRole('row', { name: /^Crate/ })).toContainText(`${session.name}, crate`);
  await expect(page.getByRole('row', { name: /^Not in the set/ })).toBeVisible();
  await expect(line(other.title)).toContainText('#late_night');
  await expect(page.getByRole('checkbox', { name: 'Tags outside the set' })).toBeChecked();

  // An answer to an older question is not the plan.
  const answers = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let asked = 0;
  await page.route('**/api/sessions/*/export', async (route) => {
    const { promise } = answers[asked++];
    const response = await route.fetch();
    await promise;
    await route.fulfill({ response });
  });
  const isChecking = page.locator('.export > section');
  await page.getByRole('checkbox', { name: 'Section cues in VirtualDJ' }).uncheck();
  await expect.poll(() => asked).toBe(1);
  await page.getByRole('checkbox', { name: 'Section cues in VirtualDJ' }).check();
  answers[0].resolve();
  await expect.poll(() => asked).toBe(2);
  await expect(isChecking).toHaveAttribute('aria-busy', 'true');
  // The question before the export says that its number is not final.
  await page.getByRole('button', { name: /^Export \d+ tracks$/ }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Checking changes');
  answers[1].resolve();
  await expect(confirm).not.toContainText('Checking changes');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(isChecking).toHaveAttribute('aria-busy', 'false');
  await page.unroute('**/api/sessions/*/export');

  await page.getByRole('checkbox', { name: 'Your beat grids in VirtualDJ' }).check();
  await expect(line(first.title)).toContainText('beat grid: bar 1 is 2 beats later');
  await page.getByRole('button', { name: 'Export 4 tracks' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Export 4 tracks' }).click();
  await expect(page.getByText(/^4 tracks exported\. Open VirtualDJ/)).toContainText(`the crate is in “${session.name}, crate”`, { timeout: WRITE });
  await expect(line(first.title)).toContainText('Up to date');
  expect(await tagOf()).toMatchObject({ musicky: 3, id: first.id, phase: 'peak', from: { grid: 'person', sections: 'person' }, links: [{ to: second.id }] });

  await page.getByRole('button', { name: 'Undo export' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo export' }).click();
  await expect(page.getByText('Files restored.')).toBeVisible({ timeout: WRITE });
  await expect(line(first.title)).toContainText('beat grid and 1 section edited by you');
  expect(await tagOf()).toEqual(before);
  await expect(page.getByText(`4 tracks exported for “${session.name}”, undone`)).toBeVisible();
});
