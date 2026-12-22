import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { Session } from '../../core/types';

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
  await page.getByRole('button', { name: new RegExp(`^Add ${title}`) }).click();
}
