import type { FastifyInstance } from 'fastify';
import type { Action, Session, SessionInfo } from '../core/types';
import type { Database } from './database';

export interface Sessions {
  list(): SessionInfo[];
  get(id: number): Session;
  create(name: string, copyOf?: number): Session;
  rename(id: number, name: string): Session;
  delete(id: number): void;
  /** `step` is the step that the browser knows. A different step in the database means that another window made a change: error 409. */
  act(id: number, action: Action, step: number): Session;
  undo(id: number): Session;
  redo(id: number): Session;
  saveSnapshot(id: number, name: string): Session;
  deleteSnapshot(id: number, snapshot: number): Session;
}

export function createSessions(_db: Database): Sessions {
  throw new Error('not built yet');
}

export function registerSessions(_server: FastifyInstance, _sessions: Sessions) {}
