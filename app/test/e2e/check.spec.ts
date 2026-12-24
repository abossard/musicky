import { expect, type Page } from '@playwright/test';
import { changeGrid } from '../../core/edits';
import { said } from '../../core/said';
import type { Probe, Round, Track } from '../../core/types';
import { act, libraryOf, newSession, step, test } from './work';

/** Questions about real tracks, in the form of the Python service and without it. The answers are in the returned list. */
async function fakeRound(page: Page, tracks: Track[]): Promise<string[]> {
  const answers: string[] = [];
  const withDrop = tracks.filter((t) => t.sections.some((s) => s.label === 'drop')).slice(0, 3);
  const probes = withDrop.map(({ id, title, grid, sections }, i): Probe => {
    const { start: bar } = sections.find((s) => s.label === 'drop')!;
    const at = (n: number) => grid.firstDownbeat + n * grid.period * 4;
    const isLabel = i === 1;
    return {
      id: `p${i}`, track: id, title, bar, confidence: 50, answer: null, tap: !isLabel,
      question: isLabel ? 'label' : 'yesno', kind: isLabel ? 'label' : 'drop', prompt: isLabel ? said('server_question_is_drop') : said('server_question_drop_start'),
      options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'skip', label: "Can't tell" }],
      plays: [{ id: 'main', start: at(bar - 2), end: at(bar + 2), mark: at(bar) }],
    };
  });
  await page.route('**/api/check/round', (route) => route.fulfill({ json: { number: 1, probes } satisfies Round }));
  await page.route('**/api/check/accuracy', (route) => route.fulfill({ status: 503, json: { message: 'No service in this test.' } }));
  await page.route('**/api/check/answers/*', (route) => {
    answers.push(`${route.request().url().split('/').at(-1)} ${route.request().postDataJSON().answer}`);
    return route.fulfill({ status: 204 });
  });
  return answers;
}

test('answer the questions with the keys, hear each one, and go back to change an answer', async ({ page, request, browserName, isMobile }) => {
  const { tracks } = await libraryOf(request);
  const answers = await fakeRound(page, tracks);
  await page.goto('/#check');
  const place = page.getByText(/^Question \d of 3$/);
  /** WebKit without a window does not always get the sound hardware. */
  const expectSound = async () => browserName === 'webkit' || expect(page.getByRole('button', { name: /^Stop/ })).toBeVisible();
  await expect(place).toHaveText('Question 1 of 3');
  await expect(page.getByRole('region', { name: 'Deck' })).toHaveCount(0);

  // A press in the first moment of a question is the second press for the question before it.
  const answer = async (key: string) => {
    await page.waitForTimeout(400);
    await page.keyboard.press(key);
  };
  await page.keyboard.press('Space');
  await expectSound();
  await answer('y');
  await expect(place).toHaveText('Question 2 of 3');
  await expectSound();
  await answer('n');
  await expect(page.getByRole('heading', { name: 'Which section is it?' })).toBeVisible();
  await page.keyboard.press('3');
  await expect(place).toHaveText('Question 3 of 3');
  await expectSound();
  expect(answers).toEqual(['p0 yes', 'p1 is:breakdown']);

  // A screen without a keyboard shows the gestures, not the keys.
  if (!isMobile) {
    await page.keyboard.press('?');
    await expect(page.locator('dialog[open]')).toContainText('Go back to your last answer');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  }

  await page.keyboard.press('ControlOrMeta+z');
  await expect(place).toHaveText('Question 2 of 3');
  await expect(page.getByRole('button', { name: 'No, breakdown' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('4');
  await expect(step(page, 'Build')).toHaveAttribute('aria-current', 'true');
});

test('a different answer that comes fast changes the answer before, and is not lost', async ({ page, request }) => {
  const { tracks } = await libraryOf(request);
  const answers = await fakeRound(page, tracks);
  await page.clock.install({ time: 0 });
  await page.goto('/#check');
  const place = page.getByText(/^Question \d of 3$/);
  await expect(place).toHaveText('Question 1 of 3');
  await page.clock.pauseAt(3_600_000);

  await page.clock.runFor(400);
  await page.keyboard.press('y');
  await page.clock.runFor(450);
  await expect(place).toHaveText('Question 2 of 3');
  await page.keyboard.press('n');
  await expect(place).toHaveText('Question 1 of 3');
  await expect.poll(() => answers).toEqual(['p0 yes', 'p0 no']);
  await page.clock.runFor(450);
  await expect(place).toHaveText('Question 2 of 3');

  // The same, before the screen goes on: the names stay until the person selects one.
  await page.clock.runFor(400);
  await page.keyboard.press('y');
  await page.keyboard.press('n');
  await page.clock.runFor(1000);
  await expect(page.getByRole('heading', { name: 'Which section is it?' })).toBeVisible();
  await expect(place).toHaveText('Question 2 of 3');
});

test('a question is about the analysis, also when the person changed the beat grid', async ({ page, request }) => {
  const { tracks } = await libraryOf(request);
  const answers = await fakeRound(page, tracks);
  const track = tracks.find((t) => t.sections.some((s) => s.label === 'drop'))!;
  const edits = { [track.id]: { grid: changeGrid(track.grid, { bpm: track.grid.bpm / 2 }), sections: [{ label: 'intro' as const, start: 0, end: track.duration }] } };
  await act(request, (await newSession(request, 'Check')).id, { type: 'edit', edits });

  await page.goto('/#check');
  const bars = page.getByRole('slider', { name: /^Start bar/ });
  const { start: drop } = track.sections.find((s) => s.label === 'drop')!;
  await expect(bars).toHaveAttribute('aria-valuenow', String(drop + 1));
  await bars.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await expect.poll(() => answers).toEqual([`p0 bar:${drop + 1}`]);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(bars).toHaveAttribute('aria-valuenow', String(drop + 2));
  const picture = (await bars.boundingBox())!;
  await page.mouse.move(picture.x + picture.width * 0.8, picture.y + picture.height / 2);
  await expect(bars).not.toHaveAttribute('aria-valuenow', String(drop + 2));
  const pointed = Number(await bars.getAttribute('aria-valuenow'));
  await page.waitForTimeout(400);
  await page.mouse.click(picture.x + picture.width * 0.8, picture.y + picture.height / 2);
  await expect.poll(() => answers.at(-1)).toBe(`p0 bar:${pointed - 1}`);
});
