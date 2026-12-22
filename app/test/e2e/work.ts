import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { songName } from '../../core/songs';
import type { Library, Session, Track } from '../../core/types';
import { noRealMusic } from '../fixtures/real-library';

/** All tests use real music. A computer without it skips them and says why. */
export const test = base.extend<{ music: void }>({
  music: [
    async ({}, use) => {
      base.skip(noRealMusic() != null, noRealMusic() ?? '');
      await use();
    },
    { auto: true },
  ],
});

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
