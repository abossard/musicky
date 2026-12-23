import type { Sounds } from '../core/similar';
import type * as T from '../core/types';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** The status of an ApiError when no answer comes back. */
export const NO_ANSWER = 0;
export const noAnswer = () => new ApiError(NO_ANSWER, 'Musicky does not answer. Make sure that it runs on this computer.');

async function call<R>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<R> {
  const [response, text] = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
    .then(async (answer) => [answer, await answer.text()] as const)
    .catch(() => {
      throw noAnswer();
    });
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new ApiError(response.status, data?.message ?? response.statusText);
  return data as R;
}

const get = <R>(path: string) => call<R>('GET', path);
const post = <R>(path: string, body: unknown = {}) => call<R>('POST', path, body);

/** One function per route. docs/architecture.md lists the routes. */
export const api = {
  library: () => get<T.Library>('/library'),
  track: (id: T.TrackId) => get<T.TrackDetail>(`/tracks/${id}`),

  person: () => get<T.PersonLayer>('/person'),

  sounds: () => get<Sounds>('/sounds'),
  artist: (name: string) => get<T.ArtistInfo>(`/artists/${encodeURIComponent(name)}`),
  allowOnline: (allowed: boolean) => post<T.OnlineState>('/online', { allowed }),

  sessions: () => get<T.SessionInfo[]>('/sessions'),
  session: (id: number) => get<T.Session>(`/sessions/${id}`),
  createSession: (name: string, copyOf?: number) => post<T.Session>('/sessions', { name, copyOf }),
  renameSession: (id: number, name: string) => call<T.Session>('PATCH', `/sessions/${id}`, { name }),
  deleteSession: (id: number) => call<void>('DELETE', `/sessions/${id}`),
  act: (id: number, action: T.Action, step: number) => post<T.Changed>(`/sessions/${id}/actions`, { action, step }),
  undo: (id: number, step: number) => post<T.Changed>(`/sessions/${id}/undo`, { step }),
  redo: (id: number, step: number) => post<T.Changed>(`/sessions/${id}/redo`, { step }),
  saveSnapshot: (id: number, name: string) => post<T.Session>(`/sessions/${id}/snapshots`, { name }),
  deleteSnapshot: (id: number, snapshot: number) => call<T.Session>('DELETE', `/sessions/${id}/snapshots/${snapshot}`),

  exportPlan: (id: number) => get<T.ExportPlan>(`/sessions/${id}/export`),
  runExport: (id: number) => post<T.ExportRun>(`/sessions/${id}/export`),
  exportRuns: () => get<T.ExportRun[]>('/export-runs'),
  undoExport: (run: number) => post<T.ExportRun>(`/export-runs/${run}/undo`),

  round: () => get<T.Round | null>('/check/round'),
  answer: (probe: string, answer: string) => post<void>(`/check/answers/${probe}`, { answer }),
  accuracy: () => get<T.Accuracy>('/check/accuracy'),

  startJob: (job: T.JobName, work?: T.JobWork) => post<T.JobStatus>('/jobs', { job, ...work }),
  makeWave: (id: T.TrackId) => post<void>(`/tracks/${id}/wave`),
  stopJob: () => post<T.JobStatus>('/jobs/stop'),
  newFiles: () => get<T.NewFiles>('/folders/new'),
  /** How many new files each chosen folder has. */
  countNew: (choice: T.FolderChoice, signal: AbortSignal) => call<Record<string, number>>('POST', '/folders/count', choice, signal),
  folders: (path?: string) => get<T.FolderListing>(`/folders${path ? `?path=${encodeURIComponent(path)}` : ''}`),
};

/**
 * The fine curves of the stems, for `createWave`. `version` is Track.wave.
 * Null: there are none yet. `api.makeWave` makes them, and a new library with Track.wave says that they are ready.
 */
export async function fetchCurves(id: T.TrackId, version?: string): Promise<ArrayBuffer | null> {
  const answer = await fetch(`/api/tracks/${id}/wave${version ? `?v=${version}` : ''}`).catch(() => null);
  return answer?.ok ? answer.arrayBuffer().catch(() => null) : null;
}

export const audioUrl = (id: T.TrackId) => `/api/tracks/${id}/audio`;
const sizeFor = (pixels: number) => (pixels <= 96 ? 96 : pixels <= 192 ? 192 : 384);
/** The picture in the smallest size that is sharp in a square of `pixels` screen pixels. `version` is Track.cover. */
export const coverUrl = (id: T.TrackId, pixels: number, version: string) => `/api/tracks/${id}/cover?size=${sizeFor(pixels)}&v=${version}`;
export const largeCoverUrl = (id: T.TrackId, version: string) => `/api/tracks/${id}/cover?v=${version}`;
export const artistUrl = (name: string, pixels: number, version: string) => `/api/artists/${encodeURIComponent(name)}/picture?size=${sizeFor(pixels)}&v=${version}`;
/** An exact excerpt, cut by the server. `clicks` adds a click on each beat. */
export const clipUrl = (id: T.TrackId, from: number, to: number, clicks = false) =>
  `/api/tracks/${id}/clip?from=${from.toFixed(3)}&to=${to.toFixed(3)}${clicks ? '&clicks=1' : ''}`;
