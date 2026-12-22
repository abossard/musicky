import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Deezer and Wikipedia for the tests: the same form of answers, only for invented artists. */
export interface TestServices {
  /** The setting that makes the server ask here. */
  env: { MUSICKY_SERVICES: string };
  asked: { path: string; agent: string | undefined }[];
  close(): Promise<void>;
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQSJkPAAGmAS07mhVFAAAAAElFTkSuQmCC', 'base64');

export async function startServices(): Promise<TestServices> {
  const asked: TestServices['asked'] = [];
  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url!);
    asked.push({ path, agent: request.headers['user-agent'] });
    if (path.startsWith('/pictures/')) return response.setHeader('content-type', 'image/png').end(PNG);
    response.setHeader('content-type', 'application/json').end(JSON.stringify(answerTo(path)));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const artist = (name: string) => ({ name, link: `${address}/artist/${name}`, picture_xl: `${address}/pictures/${name.replace(/\W/g, '')}` });
  const song = (names: string[], title: string) => ({
    title, duration: 180, link: `${address}/track/${title.replace(/\W/g, '')}`, artist: artist(names[0]), contributors: names.map(artist),
    album: { title, cover_xl: `${address}/pictures/${title.replace(/\W/g, '')}` },
  });
  function answerTo(path: string): unknown {
    if (path === '/deezer/track/isrc:ZZTST2500001') return song(['Juno Hale', 'Amari Stone'], 'Hold The Line');
    if (path.startsWith('/deezer/track/')) return { error: { type: 'DataException', message: 'no data', code: 800 } };
    if (path.endsWith('q=Lantern Road Glasshouse')) return { data: [song(['Lantern Road'], 'Glasshouse')] };
    if (path.startsWith('/deezer/')) return { data: [], total: 0 };
    const isJuno = path.includes('Juno Hale (DJ)');
    const page = { title: 'Juno Hale (DJ)', description: 'Invented DJ and producer (born 1990)', extract: 'Juno Hale (born 1990) is an invented DJ from a small town at the sea.', fullurl: `${address}/wiki/Juno_Hale` };
    return { query: { pages: [{ title: 'Juno Hale', missing: true }, ...(isJuno ? [page] : [])] } };
  }

  return {
    env: { MUSICKY_SERVICES: address },
    asked,
    close: () => new Promise((done) => {
      server.closeAllConnections();
      server.close(() => done());
    }),
  };
}
