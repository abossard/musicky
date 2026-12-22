import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Where Musicky reads and writes. Each place can be changed, so tests use copies. */
export interface Config {
  port: number;
  production: boolean;
  /** Database, cover cache and backups of Musicky. */
  home: string;
  /** Results of the analysis. QLC+ reads the same folder. */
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
  return {
    port: Number(env.PORT ?? 3000),
    production: env.NODE_ENV === 'production',
    home: resolve(env.MUSICKY_HOME ?? join(support, 'Musicky')),
    analysisDir: resolve(env.MUSICKY_ANALYSIS_DIR ?? join(support, 'QLC+', 'edm-analysis')),
    virtualDjDir: resolve(env.MUSICKY_VIRTUALDJ_DIR ?? join(support, 'VirtualDJ')),
    pythonProject: resolve(env.MUSICKY_PYTHON_PROJECT ?? 'analysis'),
    services: env.MUSICKY_SERVICES ? { deezer: `${env.MUSICKY_SERVICES}/deezer`, wikipedia: `${env.MUSICKY_SERVICES}/wikipedia` } : undefined,
  };
}
