import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Where Musicky reads and writes. Each place can be changed, so tests use copies. */
export interface Config {
  port: number;
  production: boolean;
  /** All data of Musicky: database, cover cache, backups, corrections and the analysis. */
  home: string;
  /** Results of the analysis. Bossylights reads them in the Musicky folder. */
  analysisDir: string;
  /** Folder with the database.xml and MyLists of VirtualDJ. */
  virtualDjDir: string;
  /** The Python project that does the ML. */
  pythonProject: string;
  /** Tests have their own services for pictures and texts. Missing: the real ones. */
  services?: { deezer: string; wikipedia: string };
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const support = join(homedir(), 'Library', 'Application Support');
  const home = resolve(env.MUSICKY_HOME ?? join(support, 'Musicky'));
  return {
    port: Number(env.PORT ?? 3000),
    production: env.NODE_ENV === 'production',
    home,
    analysisDir: resolve(env.MUSICKY_ANALYSIS_DIR ?? join(home, 'edm-analysis')),
    virtualDjDir: resolve(env.MUSICKY_VIRTUALDJ_DIR ?? join(support, 'VirtualDJ')),
    pythonProject: resolve(env.MUSICKY_PYTHON_PROJECT ?? 'analysis'),
    services: env.MUSICKY_SERVICES ? { deezer: `${env.MUSICKY_SERVICES}/deezer`, wikipedia: `${env.MUSICKY_SERVICES}/wikipedia` } : undefined,
  };
}
