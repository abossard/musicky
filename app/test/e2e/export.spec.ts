import { expect } from '@playwright/test';
import { changeGrid, changeSections } from '../../core/edits';
import { newLink } from '../../core/graph';
import type { Action, Track, TrackDetail } from '../../core/types';
import { clearSongs, libraryOf, newSession, openStep, sessionOf, test } from './work';

/** Three files with a check of the sound, on a computer that can be busy, in milliseconds. */
const WRITE = 30_000;

test('the plan says what the person changed, the write puts it into the files and into two lists, and undo takes it back', async ({ page, request }) => {
  test.slow();
  const session = await newSession(request, `Export ${Date.now()}`);
  const act = async (action: Action) => {
    const { step } = await sessionOf(request, session.id);
    await request.post(`/api/sessions/${session.id}/actions`, { data: { action, step } });
  };
  const isSteady = (t: Track) => t.virtualDjGrid != null && Math.abs(t.virtualDjGrid.bpm - t.grid.bpm) < 0.1;
  const [first, second, third] = clearSongs((await libraryOf(request)).tracks).filter((t) => isSteady(t) && t.sections.length > 3);
  await act({ type: 'add', ids: [first.id, second.id, third.id], phase: 'peak' });
  await act({ type: 'aside', ids: [third.id], aside: true });
  await act({ type: 'edit', edits: { [first.id]: { grid: changeGrid(first.grid, { beats: 2 }), sections: changeSections(first, { type: 'split', bar: 1, label: 'breakdown' }) } } });
  await act({ type: 'link', link: newLink(first.id, second.id) });

  await openStep(page, session.id, 'export');
  const line = (title: string) => page.getByRole('row').filter({ hasText: title });
  await expect(line(first.title)).toContainText('beat grid and 1 section changed by you, 1 link');
  await expect(line(first.title)).not.toContainText('beat grid:');
  await expect(page.getByRole('row', { name: /^Aside/ })).toContainText(`${session.name}, more`);

  await page.getByRole('checkbox', { name: 'Your beat grids in VirtualDJ' }).check();
  await expect(line(first.title)).toContainText('beat grid: bar 1 is 2 beats later');
  await page.getByRole('button', { name: 'Write 3 tracks' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Write 3 tracks' }).click();
  await expect(page.getByText(/^3 tracks written\. Now open VirtualDJ/)).toContainText(`aside are in “${session.name}, more”`, { timeout: WRITE });
  await expect(line(first.title)).toContainText('Up to date');
  const tagOf = async () => ((await (await request.get(`/api/tracks/${first.id}`)).json()) as TrackDetail).hiddenTag;
  expect(await tagOf()).toMatchObject({ musicky: 2, from: { grid: 'person', sections: 'person' }, links: [{ to: second.id }] });

  await page.getByRole('button', { name: 'Undo this write' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo this write' }).click();
  await expect(page.getByText('Musicky put the old files back.')).toBeVisible({ timeout: WRITE });
  await expect(line(first.title)).toContainText('beat grid and 1 section changed by you');
  await expect(page.getByText(`3 tracks written for “${session.name}”, undone`)).toBeVisible();
  await act({ type: 'edit', edits: { [first.id]: null } });
  await act({ type: 'unlink', from: first.id, to: second.id });
});
