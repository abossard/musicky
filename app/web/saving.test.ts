import { expect, test, vi } from 'vitest';
import { api, ApiError } from './api';
import { createSaving } from './saving';
import { m } from './words';

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), api: { person: vi.fn(), session: vi.fn() } }));

test('a window whose session a different window deleted shows a message', async () => {
  vi.mocked(api.person).mockResolvedValue({ version: 0, person: { edits: {}, links: {}, tags: {}, covers: {}, orders: {}, offers: {}, pad: {}, answered: {} } });
  vi.mocked(api.session).mockRejectedValue(new ApiError(404, 'gone'));
  const events = { onWork: vi.fn(), onNews: vi.fn(), onGone: vi.fn() };
  const saving = createSaving(events);
  await saving.open(async () => ({ id: 1, name: 'Friday', step: 0, tracks: 0, updated: '', undo: null, redo: null, snapshots: [], state: { scope: { folders: [] }, phases: [], set: [], targets: {} } }) as never);
  await saving.onSessionNews({ id: 1, step: 1 });
  expect(events.onGone).toHaveBeenCalled();
  expect(events.onNews).toHaveBeenCalledWith(m.core_session_deleted());
});
