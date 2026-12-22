import { chromium, type Page, type Route } from '@playwright/test';
import { join } from 'node:path';
import type { ExportPlan, ExportRun, Library, Round, Session, SessionInfo, Track, TrackDetail } from '../core/types';

/**
 * Makes the pictures of the README from a running Musicky: npm run pictures -- http://localhost:3000
 * The sound map and the sections are real. Artists, titles, covers and folders are invented, so the pictures show nothing private.
 */
const url = process.argv[2] ?? 'http://localhost:3000';
const folder = join(import.meta.dirname, '../../docs/pictures');

const FIRST = ['Mira', 'Odd', 'Paper', 'Night', 'Lena', 'North', 'Velvet', 'Ivo', 'Glass', 'Slow', 'Hanne', 'Copper', 'Juno', 'Static', 'Elia', 'Second'];
const LAST = ['Halden', 'Harbour', 'Lanterns', 'Okada', 'Ferry', 'Garden', 'Moreau', 'Signal', 'Winters', 'Arcade', 'Lindqvist', 'Tides', 'Sunday', 'Vale', 'Motel', 'Kestrel'];
const START = ['Low', 'Blue', 'Last', 'Open', 'Silver', 'Falling', 'Warm', 'Distant', 'Golden', 'Quiet', 'Electric', 'Hollow', 'Early', 'Neon', 'Salt', 'Wild', 'Amber', 'Broken', 'Second', 'Paper', 'Northern', 'Slow', 'Hidden', 'Velvet', 'Bright', 'Midnight', 'Iron', 'Gentle', 'Lost', 'Crystal', 'Little', 'Heavy'];
const END = ['Water', 'Signals', 'Train', 'Rooms', 'Season', 'Horizon', 'Voltage', 'Letters', 'Garden', 'Motion', 'Tower', 'Echo', 'Coast', 'Machine', 'Summer', 'Static', 'Avenue', 'Mirror', 'Harbour', 'Parade', 'Circuit', 'Weather', 'Satellite', 'Orchard', 'Corner', 'Island', 'Pulse', 'Balcony', 'Traffic', 'Comet', 'Bridge', 'Velocity'];
const VERSION = ['', '', '(Extended Mix)', '(Extended Mix)', '(Dub)', '(Late Edit)', '(Original Mix)', '(Club Mix)'];
const HUES = [12, 28, 44, 158, 190, 208, 334];

/** A number from the text, the same on each run. Each `salt` gives a different one. */
function pick(id: string, salt: number, count: number): number {
  let hash = 2166136261 ^ (salt * 16777619);
  for (const letter of id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return ((hash ^ (hash >>> 15)) >>> 0) % count;
}
const word = (id: string, salt: number, words: string[]) => words[pick(id, salt, words.length)];

const artistOf = (id: string) => `${word(id, 1, FIRST)} ${word(id, 2, LAST)}`;
const titleOf = (id: string) => `${word(id, 3, START)} ${word(id, 4, END)} ${word(id, 5, VERSION)}`.trim();
const fileOf = (id: string) => `${artistOf(id)} - ${titleOf(id)}.mp3`;
const invent = (t: Track): Track => ({ ...t, artist: artistOf(t.id), title: titleOf(t.id), file: fileOf(t.id) });

/** A drawn record sleeve: one or two flat shapes on a flat ground. */
function sleeve(id: string): string {
  const hue = word(id, 6, HUES.map(String));
  const dark = pick(id, 7, 3) > 0;
  const [ground, shape] = dark ? [`hsl(${hue} 28% 17%)`, `hsl(${hue} 58% 62%)`] : [`hsl(${hue} 45% 74%)`, `hsl(${hue} 42% 24%)`];
  const n = 2 + pick(id, 8, 4);
  const each = (draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  const shapes = [
    () => `<circle cx="${30 + pick(id, 9, 40)}" cy="${35 + pick(id, 10, 35)}" r="${18 + pick(id, 11, 16)}"/>`,
    () => each((i) => `<rect x="${12 + (i * 76) / n}" y="${20 + pick(id, 12 + i, 30)}" width="${50 / n}" height="${30 + pick(id, 20 + i, 30)}"/>`),
    () => each((i) => `<circle cx="50" cy="50" r="${10 + (i * 34) / n}" fill="none" stroke="${shape}" stroke-width="${3 + pick(id, 13, 4)}"/>`),
    () => `<path d="M0 ${60 + pick(id, 14, 20)}Q25 ${30 + pick(id, 15, 30)} 50 60T100 ${45 + pick(id, 16, 25)}V100H0Z"/>`,
    () => `<path d="M${15 + pick(id, 17, 20)} 80L${45 + pick(id, 18, 15)} 18L88 80Z"/>`,
  ][pick(id, 19, 5)]();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${ground}"/><g fill="${shape}">${shapes}</g></svg>`;
}

async function hidePrivateData(page: Page) {
  const change = <T>(path: string | RegExp, edit: (data: T) => T) =>
    page.route(path, async (route: Route) => {
      if (route.request().method() === 'DELETE') return route.continue();
      const response = await route.fetch();
      await route.fulfill({ response, json: edit((await response.json()) as T) });
    });
  const names = new Map<string, string>();
  await change<Library>('**/api/library', (library) => {
    library.tracks.forEach((t) => names.set(t.id, titleOf(t.id)));
    return { ...library, tracks: library.tracks.map(invent) };
  });
  await change<TrackDetail>(/\/api\/tracks\/[^/]+$/, (t) => ({ ...t, path: `/Music/${fileOf(t.id)}` }));
  await change<ExportPlan>(/\/api\/sessions\/\d+\/export$/, (plan) => ('changes' in plan ? { ...plan, virtualDjOpen: false, changes: plan.changes.map((c) => ({ ...c, file: fileOf(c.id) })) } : plan));
  await change<ExportRun[]>(/\/export\/runs$/, () => []);
  await change<SessionInfo[]>(/\/api\/sessions$/, (sessions) => (Array.isArray(sessions) ? sessions.map((s, i) => ({ ...s, name: ['Friday club', 'Lake festival', 'Warm-up'][i] ?? s.name })) : sessions));
  await change<Round | null>('**/api/check/round', (round) => round && { ...round, probes: round.probes.map((p, i) => ({ ...p, title: `${artistOf(p.track)} - ${titleOf(p.track)}`, answer: i < 11 ? (p.answer ?? 'yes') : null })) });
  await page.route(/\/cover(\?|$)/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: sleeve(route.request().url().split('/tracks/')[1].split('/')[0]) }));
}

const browser = await chromium.launch({ channel: 'chromium', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

async function open(width: number, height: number, touch = false): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  await hidePrivateData(page);
  await page.addInitScript((id) => localStorage.setItem('musicky.session', String(id)), session.id);
  await page.goto(`${url}/#explore`);
  await page.locator('.sound-map canvas').first().waitFor();
  return page;
}

const goTo = (page: Page, step: string) => page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: step }).click();
/** The covers come from this script, so a short wait is enough. */
const settle = (page: Page, ms = 1000) => page.waitForTimeout(ms);
/** The first question needs the Python service, which starts slowly. */
const settleOn = async (page: Page, step: string) => {
  if (step === 'Check') await page.getByRole('region', { name: 'Question' }).waitFor({ timeout: 90_000 });
  await settle(page, step === 'Check' ? 1800 : 1000);
};
const save = (page: Page, name: string) => page.screenshot({ path: join(folder, `${name}.jpg`), type: 'jpeg', quality: 88 });

const session = (await (await fetch(`${url}/api/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Friday club' }) })).json()) as Session;
try {
  const page = await open(1440, 900);
  await goTo(page, 'Build');
  await page.getByRole('button', { name: 'Draft a set for me' }).click();
  await page.getByRole('button', { name: /Hear the change/ }).first().waitFor();
  await page.mouse.move(330, 75);
  await settle(page);
  await save(page, 'build');

  await goTo(page, 'Explore');
  await settle(page);
  const map = (await page.locator('.sound-map').boundingBox())!;
  await page.mouse.click(map.x + map.width * 0.62, map.y + map.height * 0.46);
  await page.mouse.move(map.x + map.width * 0.4, map.y + map.height * 0.58, { steps: 6 });
  await settle(page, 1500);
  await save(page, 'explore');
  await page.keyboard.press('Space');

  for (const step of ['Check', 'Export', 'Collect']) {
    await goTo(page, step);
    await page.mouse.move(330, 60);
    await settleOn(page, step);
    await save(page, step.toLowerCase());
  }

  const phone = await open(390, 844, true);
  for (const step of ['Explore', 'Build', 'Check']) {
    await goTo(phone, step);
    await settleOn(phone, step);
    await save(phone, `phone-${step.toLowerCase()}`);
  }
} finally {
  await browser.close();
  await fetch(`${url}/api/sessions/${session.id}`, { method: 'DELETE' });
}
