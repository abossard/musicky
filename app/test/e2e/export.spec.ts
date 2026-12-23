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
  await expect(line(first.title)).toContainText('beat grid and 1 section changed by you, 1 link');
  await expect(line(first.title)).not.toContainText('beat grid:');
  await expect(page.getByRole('row', { name: /^Aside/ })).toContainText(`${session.name}, more`);
  await expect(page.getByRole('row', { name: /^Not in the set/ })).toBeVisible();
  await expect(line(other.title)).toContainText('#late_night');
  await expect(page.getByRole('checkbox', { name: 'Tags of songs that are not in the set' })).toBeChecked();

  await page.getByRole('checkbox', { name: 'Your beat grids in VirtualDJ' }).check();
  await expect(line(first.title)).toContainText('beat grid: bar 1 is 2 beats later');
  await page.getByRole('button', { name: 'Write 4 tracks' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Write 4 tracks' }).click();
  await expect(page.getByText(/^4 tracks written\. Now open VirtualDJ/)).toContainText(`aside are in “${session.name}, more”`, { timeout: WRITE });
  await expect(line(first.title)).toContainText('Up to date');
  expect(await tagOf()).toMatchObject({ musicky: 3, id: first.id, phase: 'peak', from: { grid: 'person', sections: 'person' }, links: [{ to: second.id }] });

  await page.getByRole('button', { name: 'Undo this write' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo this write' }).click();
  await expect(page.getByText('Musicky put the old files back.')).toBeVisible({ timeout: WRITE });
  await expect(line(first.title)).toContainText('beat grid and 1 section changed by you');
  expect(await tagOf()).toEqual(before);
  await expect(page.getByText(`4 tracks written for “${session.name}”, undone`)).toBeVisible();
});
