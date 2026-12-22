# How Musicky is built

Musicky takes a music folder to a finished set in five steps: Collect, Explore, Check, Build, Export.
It runs on one computer, for one person. The words are in `glossary.md`.

## Parts

| Folder | Content | Rule |
|---|---|---|
| `app/core` | Types and calculations | No input, no output, no clock. The browser and the server use the same code. |
| `app/server` | Fastify server, SQLite, MP3 and VirtualDJ files | Each file is one module with a small interface. Only `server.ts` connects them. |
| `app/web` | React app without a UI library | `store.ts` holds the state. Views read it with `useStore` and change it with its functions. |
| `analysis` | Python package that does the ML | It writes result files. The server starts it when it is needed. |

## Data

- The analysis files are the source for beats and sections. QLC+ reads the same folder.
- The MP3 tags are the source for artist, title, key, energy, and hashtags. The hidden tag carries the analysis with the file.
- The database holds a copy of both for speed, and it holds the sessions. Musicky can build the library part again from the files.
- A session is a list of steps. Each step holds the full state after one action. Undo and redo move a pointer. A closed browser loses nothing.
- `apply` in `app/core/session.ts` is the only code that changes a session.

## Writes to files of the person

- Only the Export step writes to MP3 files and to VirtualDJ, and only after a click on Write.
- Each write makes a backup first. Undo restores the bytes.
- MP3 files: Musicky changes only its own frame and the hashtags in the comment. It compares the audio bytes before it replaces the file.
- VirtualDJ must be closed. Musicky adds cues and lists. It does not change the cues of the person.

## Routes

| Route | Result |
|---|---|
| `GET /api/library` | `Library` |
| `GET /api/tracks/:id` | `TrackDetail` |
| `GET /api/tracks/:id/audio` | MP3, with ranges |
| `GET /api/tracks/:id/clip?from&to&clicks` | exact excerpt as WAV |
| `GET /api/tracks/:id/cover` | picture, or 404 |
| `GET, POST /api/sessions`, `GET, PATCH, DELETE /api/sessions/:id` | `SessionInfo[]`, `Session` |
| `POST /api/sessions/:id/actions` `{action, step}`, `/undo`, `/redo` | `Session`, 409 when `step` is old |
| `POST /api/sessions/:id/snapshots` `{name}`, `DELETE .../snapshots/:snapshot` | `Session` |
| `GET /api/sessions/:id/export`, `POST` the same | `ExportPlan`, `ExportRun` |
| `GET /api/sessions/:id/export/runs`, `POST /api/export-runs/:run/undo` | `ExportRun[]`, `ExportRun` |
| `GET /api/check/round`, `POST /api/check/answers/:probe` `{answer}`, `GET /api/check/accuracy` | `Round`, empty, `Accuracy` |
| `GET, POST /api/jobs` `{job, folders}`, `POST /api/jobs/stop` | `JobStatus` |
| `GET /api/folders?path` | `FolderListing` |
| `GET /api/folders/new` | `NewFiles` |
| `GET /api/events` | server-sent `ServerEvent` |

An error has the form `{message}`. The message is for the person.

## Work on it

- `npm run dev` starts Musicky on port 3000. `PORT`, `MUSICKY_HOME`, `MUSICKY_ANALYSIS_DIR`, and `MUSICKY_VIRTUALDJ_DIR` change the places.
- `npm run check` checks types and style. `npm test` runs the unit and server tests. `npm run test:e2e` runs the browser tests.
- `npm run setup:analysis` installs the Python part. `npm run test:analysis` tests it.
- Tests never use the real folders of the person.
