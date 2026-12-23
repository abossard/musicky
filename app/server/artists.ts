import type { FastifyInstance } from 'fastify';
import { indexArtists, type Artist } from '../core/artists';
import { sameName } from '../core/names';
import type { ArtistInfo, Library } from '../core/types';
import { versionOf, type ArtworkStore } from './artwork';
import type { Covers } from './covers';
import { findArtist, type FoundArtist } from './deezer';
import type { Events } from './events';
import type { LibraryStore } from './library';
import type { Online } from './online';
import { said } from '../core/said';
import { UserError } from './userError';
import { findText } from './wikipedia';

/** So many songs are enough to find the artist. */
const SONGS_TO_ASK = 3;
/** New artwork comes to the screen in groups, because each time the browser loads the library again. */
const SHOW_EVERY = 12_000;
const TRY_AGAIN = 5 * 60_000;

/** Pictures and texts about the artists, and the permission to ask for them. `search` looks for the missing artwork, and it returns at once. */
export function registerArtists(server: FastifyInstance, library: LibraryStore, online: Online, artwork: ArtworkStore, covers: Covers, events: Events) {
  let open = 0;
  const state = () => ({ type: 'online' as const, allowed: online.allowed(), open });

  let last: { library: Library; find: ReturnType<typeof indexArtists>['find'] } | null = null;
  function artistOf(name: string): Artist {
    const now = library.read();
    if (last?.library !== now) last = { library: now, find: indexArtists(now.tracks).find };
    const artist = last.find(name);
    if (!artist) throw new UserError(said('server_no_track_by', { name }), 404);
    return artist;
  }

  /** A song of the library tells which artist it is, also when more artists have the name. */
  async function pictureOf({ key, name, songs }: Artist): Promise<FoundArtist | null | undefined> {
    const own = songs.filter((song) => song.role !== 'remixer').sort((a, b) => Number(!!b.track.release?.isrc) - Number(!!a.track.release?.isrc));
    for (const { track } of own.slice(0, SONGS_TO_ASK)) {
      const song = await artwork.about(track);
      const found = song?.artists.find((other) => other.picture && sameName(other.name, name));
      if (found) return found;
    }
    return online.ask('deezer', `artist ${key}`, (ask) => findArtist(ask, name));
  }

  async function infoOf(name: string): Promise<ArtistInfo> {
    const artist = artistOf(name);
    const [found, text] = await Promise.all([pictureOf(artist), online.ask('wikipedia', artist.key, (ask) => findText(ask, [artist.name]))]);
    return {
      picture: found?.picture ? { version: versionOf(found.picture), source: 'Deezer', link: found.link } : null,
      text: text ? { ...text, source: 'Wikipedia' } : null,
      complete: found !== undefined && text !== undefined,
    };
  }

  let searching: Promise<void> | null = null;
  /** New songs came during a search, so it runs again at its end. */
  let isAgain = false;
  function search() {
    if (!online.allowed()) return;
    if (searching) return void (isAgain = true);
    let shown = Date.now();
    let before = 0;
    searching = artwork
      .search(library.read().tracks, (left, found) => {
        open = left;
        events.send(state());
        if (found === before || (left && Date.now() - shown < SHOW_EVERY)) return;
        [shown, before] = [Date.now(), found];
        void library.refresh().catch(() => {});
      })
      .then((complete) => {
        searching = null;
        if (isAgain) {
          isAgain = false;
          search();
        } else if (!complete) setTimeout(search, TRY_AGAIN).unref();
      });
  }

  server.get<{ Params: { name: string } }>('/api/artists/:name', (request) => infoOf(request.params.name));
  server.get<{ Params: { name: string }; Querystring: { size?: string; v?: string } }>('/api/artists/:name/picture', async (request, reply) => {
    const found = await pictureOf(artistOf(request.params.name));
    if (!found?.picture) return reply.code(204).send();
    const data = await online.picture(found.picture);
    const version = versionOf(found.picture);
    const small = data && (await covers.get(version, Number(request.query.size), async () => ({ mime: 'image/jpeg', data })));
    if (!data) return reply.code(204).send();
    if (request.query.v === version) reply.header('cache-control', 'private, max-age=31536000, immutable');
    return reply.type('image/jpeg').send(small?.data ?? data);
  });
  server.post<{ Body: { allowed: boolean } }>('/api/online', { schema: { body: { type: 'object', required: ['allowed'], properties: { allowed: { type: 'boolean' } } } } }, async (request) => {
    online.allow(request.body.allowed);
    if (!request.body.allowed) open = 0;
    events.send(state());
    search();
    return state();
  });
  return { state, search };
}
