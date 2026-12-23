import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { said } from '../../core/said';
import { songName } from '../../core/songs';
import { padOf } from '../../core/tags';
import type { Action, Library, OneAction, PersonLayer, Session, Track } from '../../core/types';
import { noRealMusic } from '../fixtures/real-library';

/** All tests use real music. A computer without it skips them and says why. */
export const test = base.extend<{ music: void }>({
  music: [
    async ({ request }, use) => {
      base.skip(noRealMusic() != null, noRealMusic() ?? '');
      await forgetPerson(request);
      await use();
    },
    { auto: true },
  ],
});

export const personOf = async (request: APIRequestContext) => ((await (await request.get('/api/person')).json()) as PersonLayer).person;
/** Edits, links, tags and pictures are for all sessions. So each test starts without the ones of a test before it, also when that test failed. */
async function forgetPerson(request: APIRequestContext) {
  const { edits, links, tags, covers, offers, pad } = await personOf(request);
  const [edited, tagged, covered] = [edits, tags, covers].map(Object.keys);
  const offered = Object.keys(offers);
  const actions: OneAction[] = [
    ...(offered.length ? [{ type: 'answerOffers' as const, ids: offered, link: false }] : []),
    ...Object.values(links).map(({ from, to }): OneAction => ({ type: 'unlink', from, to })),
    ...(edited.length ? [{ type: 'edit' as const, edits: Object.fromEntries(edited.map((id) => [id, null])) }] : []),
    ...(tagged.length ? [{ type: 'resetTags' as const, ids: tagged }] : []),
    ...Object.keys(pad).map(Number).map((row): OneAction => ({ type: 'padRow', row, to: padOf({ pad: {} })[row] })),
    ...(covered.length ? [{ type: 'cover' as const, ids: covered, from: 'artwork' as const }] : []),
  ];
  if (actions.length) await act(request, (await newSession(request, 'Start again')).id, { type: 'together', name: said('core_step_nothing'), actions });
}

export const libraryOf = async (request: APIRequestContext) => (await (await request.get('/api/library')).json()) as Library;
/** Songs that a test can find by their title: no other track has this title or a longer one. */
export function clearSongs(tracks: Track[]): Track[] {
  const isIn = (title: string, other: Track) => `${other.title} ${other.artist}`.toLowerCase().includes(title.toLowerCase());
  return tracks.filter((t) => tracks.every((other) => other === t || (!isIn(t.title, other) && songName(other) !== songName(t))));
}
/** A text as a pattern. */
export const exactly = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Each test works in its own new session, so it never sees the changes of a different test. */
export const newSession = async (request: APIRequestContext, name: string) => (await (await request.post('/api/sessions', { data: { name } })).json()) as Session;
export const sessionOf = async (request: APIRequestContext, id: number) => (await (await request.get(`/api/sessions/${id}`)).json()) as Session;

/** One action through the server, as a second window does it. */
export async function act(request: APIRequestContext, session: number, action: Action) {
  const { step } = await sessionOf(request, session);
  const answer = await request.post(`/api/sessions/${session}/actions`, { data: { action, step } });
  expect(answer.ok(), await answer.text()).toBe(true);
}

/** Opens a step of a session. The page stays in the session that the person opens later, also after a reload. */
export async function openStep(page: Page, session: number, step: string) {
  await page.addInitScript((id) => {
    if (!localStorage.getItem('musicky.session')) localStorage.setItem('musicky.session', String(id));
  }, session);
  await page.goto(`/#${step}`);
}

export const step = (page: Page, name: string) => page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: new RegExp(`^${name}`) });
export const inSet = (page: Page, count: number) => expect(step(page, 'Build')).toContainText(`${count} in set`);
/** Find a track in Explore and put it into the set. */
export async function add(page: Page, title: string) {
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  await page.getByRole('button', { name: new RegExp(`^Add ${exactly(title)}`) }).click();
}
