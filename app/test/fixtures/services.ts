import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A song that the test services know. */
export interface KnownSong {
  artists: string[];
  title: string;
  isrc?: string;
}

/** Deezer and Wikipedia for the tests: the same form of answers, only about the songs that the test names. No test asks the internet. */
export interface TestServices {
  /** The setting that makes the server ask here. */
  env: { MUSICKY_SERVICES: string };
  know(songs: KnownSong[]): void;
  asked: { path: string; agent: string | undefined }[];
  close(): Promise<void>;
}

/** Each song has this length here, in seconds. A file with a different length is a different version of the song. */
export const LENGTH = 180;

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQSJkPAAGmAS07mhVFAAAAAElFTkSuQmCC', 'base64');

export async function startServices(): Promise<TestServices> {
  const asked: TestServices['asked'] = [];
  let known: KnownSong[] = [];
  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url!);
    asked.push({ path, agent: request.headers['user-agent'] });
    if (path.startsWith('/pictures/')) return response.setHeader('content-type', 'image/png').end(PNG);
    response.setHeader('content-type', 'application/json').end(JSON.stringify(answerTo(path)));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const place = (kind: string, name: string) => `${address}/${kind}/${encodeURIComponent(name)}`;
  const artist = (name: string) => ({ name, link: place('artist', name), picture_xl: place('pictures', name) });
  const song = ({ artists, title }: KnownSong) => ({
    title, duration: LENGTH, link: place('track', title), artist: artist(artists[0]), contributors: artists.map(artist), album: { title, cover_xl: place('pictures', title) },
  });
  const page = (name: string) => ({ title: `${name} (DJ)`, description: 'DJ and producer (born 1990)', extract: `${name} (born 1990) is a DJ in a test.`, fullurl: place('wiki', name) });

  function answerTo(path: string): unknown {
    const [, isrc] = /^\/deezer\/track\/isrc:(.*)$/.exec(path) ?? [];
    const recording = known.find((s) => s.isrc && s.isrc === isrc);
    if (recording) return song(recording);
    if (isrc) return { error: { type: 'DataException', message: 'no data', code: 800 } };
    if (path.startsWith('/deezer/')) {
      // A question has the first artist and the title without its version.
      const [, words = ''] = /[?&]q=(.*)$/.exec(path) ?? [];
      return { data: known.filter(({ artists: [first], title }) => words.startsWith(`${first} `) && title.startsWith(words.slice(first.length + 1))).map(song) };
    }
    const names = new Set(known.flatMap((s) => s.artists).filter((name) => path.includes(`${name} (DJ)`)));
    return { query: { pages: [{ title: 'Nobody', missing: true }, ...[...names].map(page)] } };
  }

  return {
    env: { MUSICKY_SERVICES: address },
    know: (songs) => void (known = songs),
    asked,
    close: () => new Promise((done) => {
      server.closeAllConnections();
      server.close(() => done());
    }),
  };
}
