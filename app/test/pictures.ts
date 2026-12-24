import { chromium, type Page, type Route } from '@playwright/test';
import { join } from 'node:path';
import { changeGrid, changeSections } from '../core/edits';
import { fit } from '../core/fit';
import { linkId, newLink } from '../core/graph';
import { routeOf } from '../core/session';
import { padOf } from '../core/tags';
import { PAD_PLACES, type Action, type ArtistInfo, type Changed, type ExportPlan, type ExportRun, type Library, type OnlineState, type PersonLayer, type Round, type Session, type SessionInfo, type Track, type TrackDetail } from '../core/types';

/**
 * Makes the pictures of the README from a running Musicky: npx tsx app/test/pictures.ts http://localhost:4021
 * It changes the tags, the tag pad and the links, so use a copy of a library. It refuses a library with tags of the person.
 * The sound map and the sections are real. Artists, titles, covers, texts and folders are invented, so the pictures show nothing private.
 * No request goes to a different computer.
 */
const url = process.argv[2];
if (!url) throw new Error('Give the address of a Musicky that runs on a copy of a library: npx tsx app/test/pictures.ts http://localhost:4021');
const folder = process.argv[3] ?? join(import.meta.dirname, '../../docs/pictures');

const FIRST = ['Mira', 'Odd', 'Paper', 'Night', 'Lena', 'North', 'Velvet', 'Ivo', 'Glass', 'Slow', 'Hanne', 'Copper', 'Juno', 'Static', 'Elia', 'Second'];
const LAST = ['Halden', 'Harbour', 'Lanterns', 'Okada', 'Ferry', 'Garden', 'Moreau', 'Signal', 'Winters', 'Arcade', 'Lindqvist', 'Tides', 'Sunday', 'Vale', 'Motel', 'Kestrel'];
const START = ['Low', 'Blue', 'Last', 'Open', 'Silver', 'Falling', 'Warm', 'Distant', 'Golden', 'Quiet', 'Electric', 'Hollow', 'Early', 'Neon', 'Salt', 'Wild', 'Amber', 'Broken', 'Second', 'Paper', 'Northern', 'Slow', 'Hidden', 'Velvet', 'Bright', 'Midnight', 'Iron', 'Gentle', 'Lost', 'Crystal', 'Little', 'Heavy'];
const END = ['Water', 'Signals', 'Train', 'Rooms', 'Season', 'Horizon', 'Voltage', 'Letters', 'Garden', 'Motion', 'Tower', 'Echo', 'Coast', 'Machine', 'Summer', 'Static', 'Avenue', 'Mirror', 'Harbour', 'Parade', 'Circuit', 'Weather', 'Satellite', 'Orchard', 'Corner', 'Island', 'Pulse', 'Balcony', 'Traffic', 'Comet', 'Bridge', 'Velocity'];
const VERSION = ['', '', '(Extended Mix)', '(Extended Mix)', '(Dub)', '(Late Edit)', '(Original Mix)', '(Club Mix)'];
const LABELS = ['North Room', 'Paper Records', 'Tidal Works', 'Low Lamp', 'Second Floor'];
/** The questions before the one in the picture have an answer. */
const ANSWERED = 11;
const HUES = [12, 28, 44, 158, 190, 208, 334];

/** A number from the text, the same on each run. Each `salt` gives a different one. */
function pick(id: string, salt: number, count: number): number {
  let hash = 2166136261 ^ (salt * 16777619);
  for (const letter of id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return ((hash ^ (hash >>> 15)) >>> 0) % count;
}
const word = (id: string, salt: number, words: string[]) => words[pick(id, salt, words.length)];

const oneArtist = (id: string, salt: number) => `${word(id, salt, FIRST)} ${word(id, salt + 1, LAST)}`;
/** Some songs have two artists, so the artists have friends. */
const artistOf = (id: string) => (pick(id, 30, 4) ? oneArtist(id, 1) : `${oneArtist(id, 1)} & ${oneArtist(id, 31)}`);
const titleOf = (id: string) => `${word(id, 3, START)} ${word(id, 4, END)} ${word(id, 5, VERSION)}`.trim();
const fileOf = (id: string) => `${artistOf(id)} - ${titleOf(id)}.mp3`;

/** One folder for each month, the newest first. */
function foldersOf(tracks: Track[]): Map<string, string> {
  const names = [...new Set(tracks.map((t) => t.folder))].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return new Map(names.map((name, i) => [name, `${2026 - Math.floor((i + 2) / 12)}-${String(12 - ((i + 2) % 12)).padStart(2, '0')}`]));
}
const invent = (t: Track, folder: string): Track => ({
  ...t, folder, artist: artistOf(t.id), title: titleOf(t.id), file: fileOf(t.id), cover: 'drawn', artwork: undefined, tags: [], virtualDj: undefined,
  release: { album: titleOf(t.id).replace(/ \(.*/, ''), label: word(t.id, 33, LABELS), year: 2022 + pick(t.id, 34, 5) },
});

const infoOf = (name: string): ArtistInfo => ({
  picture: { version: 'drawn', source: 'Deezer', link: 'https://www.deezer.com' },
  text: {
    about: 'Invented electronic duo',
    text: `${name} is an invented artist, because this picture must not show the music of a real person. In your library, a short text from Wikipedia stands here: where the artist comes from, and what made the sound known.`,
    since: { year: 2014, born: false }, source: 'Wikipedia', link: 'https://en.wikipedia.org',
  },
  complete: true,
});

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

/** A drawn head in front of a flat ground. */
function portrait(name: string): string {
  const hue = word(name, 6, HUES.map(String));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl(${hue} 34% 30%)"/><circle cx="${70 + pick(name, 9, 12)}" cy="26" r="13" fill="hsl(${hue} 60% 66%)"/><g fill="hsl(${hue} 30% 12%)"><circle cx="46" cy="46" r="17"/><path d="M12 100C14 72 30 66 46 66S78 72 80 100Z"/></g></svg>`;
}

async function hidePrivateData(page: Page) {
  const change = <T>(path: string | RegExp, edit: (data: T) => T) =>
    page.route(path, async (route: Route) => {
      if (route.request().method() === 'DELETE') return route.continue();
      const response = await route.fetch();
      await route.fulfill({ response, json: edit((await response.json()) as T) });
    });
  await change<Library>('**/api/library', (library) => {
    const folders = foldersOf(library.tracks);
    return { ...library, tracks: library.tracks.map((t) => invent(t, folders.get(t.folder)!)) };
  });
  await change<TrackDetail>(/\/api\/tracks\/[^/]+$/, (t) => ({ ...t, path: `/Music/${fileOf(t.id)}` }));
  await change<ExportPlan>(/\/api\/sessions\/\d+\/export$/, (plan) => ('changes' in plan ? { ...plan, virtualDj: 'closed', changes: plan.changes.map((c) => ({ ...c, file: fileOf(c.id) })), outside: plan.outside.map((c) => ({ ...c, file: fileOf(c.id) })) } : plan));
  await change<ExportRun[]>('**/api/export-runs', () => []);
  await change<SessionInfo[]>(/\/api\/sessions$/, (sessions) => (Array.isArray(sessions) ? sessions.map((s, i) => ({ ...s, name: ['Friday club', 'Lake festival', 'Warm-up'][i] ?? s.name })) : sessions));
  await change<Round | null>('**/api/check/round', (round) => round && { ...round, probes: round.probes.map((p, i) => ({ ...p, title: `${artistOf(p.track)} - ${titleOf(p.track)}`, answer: i < ANSWERED ? (p.answer ?? 'yes') : null })) });
  const svg = (body: string) => ({ contentType: 'image/svg+xml', body });
  const artistIn = (address: string) => decodeURIComponent(address.split('/artists/')[1].split(/[/?]/)[0]);
  await page.route(/\/api\/artists\/[^/]+$/, (route) => route.fulfill({ json: infoOf(artistIn(route.request().url())) }));
  await page.route(/\/api\/artists\/[^/]+\/picture/, (route) => route.fulfill(svg(portrait(artistIn(route.request().url())))));
  await page.route('**/api/online', (route) => route.abort());
  const online: { type: 'online' } & OnlineState = { type: 'online', allowed: true, open: 0 };
  await page.route('**/api/events', (route) => route.fulfill({ contentType: 'text/event-stream', body: `retry: 1000000\ndata: ${JSON.stringify(online)}\n\n` }));
  await page.route(/\/cover(\?|$)/, (route) => route.fulfill(svg(sleeve(route.request().url().split('/tracks/')[1].split('/')[0]))));
}

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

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
/** The questions and the numbers beside them need the Python service, which starts slowly. */
const settleOn = async (page: Page, step: string) => {
  if (step === 'Check') {
    await page.getByRole('region', { name: 'Question' }).waitFor({ timeout: 90_000 });
    await page.getByText('Comparing your answers').waitFor({ state: 'detached', timeout: 90_000 });
  }
  if (step === 'Export') await page.locator('.plan').waitFor();
  await settle(page, step === 'Check' ? 1800 : 1000);
};
const save = (page: Page, name: string) => page.screenshot({ path: join(folder, `${name}.jpg`), type: 'jpeg', quality: 88 });

const ask = async <T>(path: string, body?: unknown) =>
  (await (await fetch(`${url}/api${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)).json()) as T;

const { person } = await ask<PersonLayer>('/person');
const { tags, pad } = person;
if (Object.keys(tags).length || Object.values(pad).some(({ words }) => words.some(Boolean))) throw new Error('This library has tags. Use a copy without tags, because this script removes them.');

const session = await ask<Session>('/sessions', { name: 'Friday club' });
const present = () => ask<Session>(`/sessions/${session.id}`);
const act = async (action: Action) => ask<Changed>(`/sessions/${session.id}/actions`, { action, step: (await present()).step });

async function routeNow(tracks: Track[]) {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  return routeOf((await present()).state.set).map((s) => ({ ...s, track: byId.get(s.id)! }));
}

/** The song of the route where the voice sings most. */
const withVoice = (tracks: Track[]) => tracks.toSorted((a, b) => (b.vocals ?? 0) - (a.vocals ?? 0))[0];

/** The page waits for the curves of the first picture of a track, so the server makes them before. */
async function makeCurves(ids: string[]) {
  for (const id of ids) {
    await fetch(`${url}/api/tracks/${id}/wave`, { method: 'POST' });
    for (let i = 0; i < CURVE_TRIES && !(await fetch(`${url}/api/tracks/${id}/wave`)).ok; i++) await new Promise((done) => setTimeout(done, 1000));
  }
}
const CURVE_TRIES = 60;

/** Songs beside the route, links between them, and two edits: the work of some evenings. It returns the actions that take it away again, because links and edits stay for all sessions. */
async function workOnSet(tracks: Track[]): Promise<Action[]> {
  const route = await routeNow(tracks);
  const free = new Set(tracks.filter((t) => t.x != null && t.energy != null && !t.missing && !route.some((s) => s.id === t.id)));
  const links = route.slice(1).flatMap((s, i) => (i % 3 === 2 ? [] : [newLink(route[i].id, s.id)]));
  for (const [i, { track, phase }] of route.entries()) {
    if (i % 2 || !route[i + 2]) continue;
    const next = route[i + 2].track;
    const cost = (t: Track) => fit(track, t).cost + fit(t, next).cost;
    const [aside] = [...free].sort((a, b) => cost(a) - cost(b));
    free.delete(aside);
    await act({ type: 'add', ids: [aside.id], phase, aside: true });
    links.push(newLink(track.id, aside.id), newLink(aside.id, next.id));
  }
  for (const link of links) await act({ type: 'link', link: { ...link, rating: ((pick(linkId(link.from, link.to), 1, 3) + 1) as 1 | 2 | 3) } });
  const [first, second] = route.map((s) => s.track);
  await act({ type: 'edit', edits: { [first.id]: { sections: changeSections(first, { type: 'split', bar: 4, label: 'breakdown' }) }, [second.id]: { grid: changeGrid(second.grid, { beats: 2 }) } } });
  return [...links.map(({ from, to }): Action => ({ type: 'unlink', from, to })), { type: 'edit', edits: { [first.id]: null, [second.id]: null } }];
}

/** The words on the pad, with the chance that a song has them, from 0 to 9. */
const PAD: { name: string; words: [string, number][] }[] = [
  { name: 'Moment', words: [['starter', 1], ['buildup', 3], ['peak', 3], ['release', 2], ['closer', 1]] },
  { name: 'Sound', words: [['dark', 3], ['melodic', 4], ['heavy bass', 3], ['driving', 2], ['warm', 2]] },
  { name: 'Vocals', words: [['female', 3], ['male', 2], ['no vocals', 3]] },
];

/** Words on most songs. It returns the actions that take them away again. */
async function giveWords(tracks: Track[]): Promise<Action[]> {
  const before = Object.fromEntries(tracks.map((t) => [t.id, []]));
  const row = ({ name, words }: (typeof PAD)[number]) => ({ name, words: Array.from({ length: PAD_PLACES }, (_, i) => words[i]?.[0] ?? null) });
  for (const [i, { name, words }] of PAD.entries()) {
    await act({ type: 'padRow', row: i, to: row({ name, words }) });
    for (const [w, [tag, chance]] of words.entries()) await act({ type: 'tag', ids: tracks.filter((t) => pick(t.id, 60 + i * 5 + w, 10) < chance).map((t) => t.id), tag, on: true, before });
  }
  return [{ type: 'resetTags', ids: tracks.map((t) => t.id) }, ...PAD.map((_, i): Action => ({ type: 'padRow', row: i, to: padOf({ pad: {} })[i] }))];
}

let takeAway: Action[] = [];
try {
  const { tracks } = await ask<Library>('/library');
  const draft = await open(1440, 900);
  await goTo(draft, 'Set');
  await draft.getByText(/^\d+ tracks, /).waitFor();
  await draft.getByRole('button', { name: 'Create set' }).click();
  while (!(await present()).state.set.length) await settle(draft, 300);
  await draft.context().close();
  takeAway = await workOnSet(tracks);
  takeAway.push(...(await giveWords(tracks)));

  const route = (await routeNow(tracks)).map((s) => s.track);
  const star = withVoice(route);
  const round = await ask<Round | null>('/check/round');
  await makeCurves([route[0].id, star.id, ...(round ? [round.probes[ANSWERED].track] : [])]);

  const page = await open(1440, 900);
  await goTo(page, 'Set');
  await settle(page, 3000);
  await save(page, 'build');

  for (const step of ['Check', 'Collect', 'Export']) {
    await goTo(page, step);
    await page.mouse.move(330, 60);
    await settleOn(page, step);
    await save(page, step.toLowerCase());
  }

  await page.getByRole('button', { name: titleOf(star.id) }).first().click();
  await settle(page, 5000);
  await page.keyboard.press('Space');
  await page.mouse.move(330, 60);
  await settle(page);
  const deck = (await page.getByRole('region', { name: 'Deck' }).boundingBox())!;
  await page.screenshot({ path: join(folder, 'deck.jpg'), type: 'jpeg', quality: 88, clip: deck });

  await goTo(page, 'Explore');
  await settle(page);
  const map = (await page.locator('.sound-map').boundingBox())!;
  await page.mouse.move(map.x + map.width * 0.4, map.y + map.height * 0.58, { steps: 6 });
  await settle(page, 1500);
  await save(page, 'explore');

  await page.mouse.move(330, 60);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('t');
  await settle(page, 1500);
  await page.keyboard.press('Space');
  await settle(page);
  await save(page, 'tags');
  await page.keyboard.press('Escape');

  const songs = Map.groupBy(tracks, (t) => oneArtist(t.id, 1));
  const [[artist]] = [...songs].sort(([, a], [, b]) => b.length - a.length);
  await page.mouse.move(330, 60);
  await page.evaluate((name) => dispatchEvent(new CustomEvent('musicky:artist', { detail: name })), artist);
  await settle(page, 1500);
  await save(page, 'artist');

  const phone = await open(390, 844, true);
  for (const [step, name] of [['Explore', 'explore'], ['Set', 'build'], ['Check', 'check']]) {
    await goTo(phone, step);
    await settleOn(phone, step);
    await save(phone, `phone-${name}`);
  }
} finally {
  await browser.close();
  for (const action of takeAway) await act(action);
  await fetch(`${url}/api/sessions/${session.id}`, { method: 'DELETE' });
}
