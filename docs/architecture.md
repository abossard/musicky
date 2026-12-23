# How Musicky is built

Musicky takes a music folder to a finished set in five steps: Collect, Explore, Check, Build, Export.
It runs on one computer, for one person. The words are in `glossary.md`.

## Parts

| Folder | Content | Rule |
|---|---|---|
| `app/core` | Types and calculations | No input, no output, no clock. The browser and the server use the same code. |
| `app/server` | Fastify server, SQLite, MP3 and VirtualDJ files | Each file is one module with a small interface. Only `server.ts` connects them. It imports nothing from `app/web`. |
| `app/web` | React app without a UI library | `store.ts` holds the state. Views read it with `useStore` and change it with `act`. `notice.ts` shows a short message. |
| `analysis` | Python package that does the ML | It writes result files. The server starts it when it is needed. |

## Data

- The analysis files are the source for beats and sections. QLC+ reads the same folder. `song-data.md` says what other programs can read.
- The analysis also owns the stems. It takes them from the stem file of VirtualDJ when this file has the whole track, else it separates the track itself. It keeps only their curves, in `waves/<id>.bin`. The job `waves` makes the curves that are missing. A track for which the person presses "Make the full waveform" comes before all others.
- `app/server/grids.ts` puts the beats of the analysis on the kicks: the beat model is 12 ms late. The curves say the exact time for each track. The beats of VirtualDJ need no correction. The result files stay as they are, because QLC+ reads them.
- An analysis works only on what the person chose. `app/core/folderChoice.ts` has the rule: a chosen folder means all in it, and a folder inside it can be out again. The server looks for the new files in the choice, and the job `analyze` gets only the folders where they are. `app/server/newFiles.ts` knows which files are new.
- `analysis/src/edm_analysis/repair.py` has the one rule for an old analysis with errors: a bar has no level, more than 10 seconds of sound have no bars, or the beat grid does not fit the beats that the model heard. When the list `old.json` is missing, the server asks for it one time. The library reads it, and it becomes shorter with each new analysis.
- The job `repair` makes these analyses again. `archive/analysis` keeps each old one. The answers of the person and all edits stay.
- `app/core/edits.ts` puts the sources of a song on top of each other: for each bar, the first source in the order that says something counts. `docs/song-corrections-examples.json` has examples that other programs test too.
- `app/server/corrections.ts` shares the corrections with other programs. It writes only the file of Musicky, as a copy of the database, and it watches the files of the others. `decisions/shared-phases.md` has the idea.
- `speed.json` holds the seconds that one track needed in the last analysis. So the person knows the time before a new one starts.
- `app/server/wholeTrack.ts` adds the bars that an older analysis did not write, up to the end of the sound.
- The MP3 tags are the source for artist, title, key, energy, and hashtags. The hidden tag carries the analysis with the file.
- The server answers at once, and `GET /api/library` waits for the first import. While a file is only in the cloud, Musicky does not read it, because that starts a download.
- The database holds a copy of both for speed, and it holds the sessions. Musicky can build the library part again from the files.
- There are three layers. The source is the library. The layer of the person holds edits, links and tags, one time for all sessions. The session holds folders, phases, set, places to write, and the wish for the route.
- An action is the only way to change something. `apply` in `app/core/session.ts` changes the session, and `applyToPerson` in `app/core/person.ts` changes the layer of the person. An action that does not touch a layer gives back the same object.
- A session is a list of steps. Each step holds the full state of the session after one action, and only the touched entries of the person layer, before and after. Undo and redo move a pointer. A closed browser loses nothing.
- Undo puts an entry of the person layer back only when nobody changed it later. Else the entry stays, and a message says so.
- `app/core/layers.ts` shows the source with the layer of the person on top. A track keeps its object until its own entries change, so 10,000 tracks do not render again.
- `app/web/saving.ts` keeps each change in the browser until the server has it, so a server that is away and a second window lose nothing. The person layer has a version. The server sends each change of it to all windows.
- The set holds the route and the songs that are aside. In an action, a place such as `at` or `to` is a place on the route.
- `app/core/change.ts` decides where one song goes into the next one. The sound, the fit and the pictures use the same place. It looks at the borders of the sections, whole phrases, the voices, the kicks, and the drop of the second song. The person can choose each part of the place, and the link keeps it in seconds.
- `app/core/route.ts` finds the route for a wish, and it knows when each song of a route plays. `app/core/energy.ts` puts the songs of a set in order from calm to strong. In the browser, a worker finds the route, so a drag of the energy line loses no frame.
- `app/core/graph.ts` answers questions about links, and it finds the songs that can come after a song.
- In Build, `views/build/look.ts` holds what the person looks at. `pairs.ts` is what they do with two songs, and `walk.ts` is the way along the route. The river, the list, the ways and the change use them. The two songs of a change are in the store, because the deck shows them.
- `player/live.ts` plays the live mode in phrases of eight bars. Before each phrase it asks where the song goes, so the person can take a way until some seconds before it. `views/build/live/machine.ts` has the steps of the live mode.
- An action can join several changes, such as a link and a new song. This is one step with undo.
- `app/web/wave` draws all pictures of tracks: the deck, a question in Check, the lists, and a change. The upper half is the song, with the voice in front of the melody. The lower half is the beat. The section is the ground. A caller gives plain data and the seconds in view. One hidden canvas on the graphics chip draws all curves. Without the chip or without a curve, the levels of the bars give the same picture in steps.
- `app/web/player.ts` is the one sound output. `player/machine.ts` says what can follow what: silent, loading, playing. Each sound has a number, so a late message of an earlier sound changes nothing. The clicks on the beats are exact: the clock of the browser can be 26 ms wrong in an MP3 file, so a short exact excerpt from the server tells where the file is.
- `app/web/deck` is the work on one track. `editing.ts` is the machine of what is open and what the person holds, `camera.ts` is the machine of the seconds in view, and `changes.ts` says what a change makes of the edit. `surface.ts` connects them with the gestures and the picture, without React.

## The river

- `River.tsx` in `app/web/views/build/river` is the only interface. It gets the set, the links and the focus, and it says what the person did. It changes nothing itself.
- `content.ts`, `layout.ts`, `camera.ts`, `focus.ts` and `hand.ts` are calculations with table tests. `focus.ts` and `hand.ts` are the two state machines. `stage.ts` connects them with the canvas and the gestures, and `painter.ts` draws one frame.
- The same set always gives the same layout. The route and the links in a phase go on in time, and no cover is on another one.

## Writes to files of the person

- Only the Export step writes to MP3 files and to VirtualDJ, and only after a click on Write.
- Each write makes a backup first. Undo restores the bytes. The last write goes back first. For a file that did not go back, the undo can run again.
- Musicky keeps the last 30 backups and all backups of the last 30 days. The next start removes what a crash left beside the files.
- MP3 files: Musicky changes only its own frame and the hashtags in the comment. It compares the audio bytes before it replaces the file.
- A write also puts the changed tags of the songs that are not in the set into their files: only the comment and the hidden tag. The phase that an earlier write put into the hidden tag stays.
- An export has explicit states: planned, writing, done, undone, failed. `app/core/exportRun.ts` has the steps between them.
- VirtualDJ must be closed. Musicky adds cues and lists. It does not change the cues of the person. A list that the person changed in VirtualDJ stays, and the next write makes a list with a number after its name.
- The route is the list with the name of the session. The songs that are aside are in a second list, "<session>, more".
- Beat grids go to VirtualDJ only when the person selects it, and only the ones that the person changed or took from VirtualDJ. A beat grid that came from VirtualDJ goes back without a change.
- When VirtualDJ saved its files after an export, undo takes only the cues, the beat grids and the lists of Musicky out of them.

## The hidden tag

- `app/server/hiddenTag.ts` knows its form. It is a compressed JSON file in the ID3 tag, with the type `HiddenTag`. The version is 3. Musicky also reads the versions 1 and 2.
- It holds the beat grid, the sections, the levels, the phase and the tags. `from` says who decided the beat grid and the sections. `links` holds the songs that this one goes well into.
- A new library reads the edits and the links out of the tags. So the work of the person travels with the files to a different computer. What the person has in the database always wins, and Musicky takes each tag only one time.

## Pictures and texts from the internet

- Musicky asks Deezer and Wikipedia only after the person says yes one time, and there is a switch to turn it off. Only `app/server/online.ts` sends requests to other computers. They hold names of artists and songs and the number of a recording, and nothing about the person.
- Each answer stays in the database, and each picture in the home folder of Musicky. Without network, or when a service does not answer, the screen shows what the library knows, without an error.
- `app/core/names.ts` has all rules for the names of artists. `app/core/artists.ts` collects all tracks of an artist, also as a guest or a remixer.
- `app/core/logos.ts` finds pictures that are on songs of many different artists: the logo of a shop. Such a file shows the real artwork when Deezer has the same recording or the same song. The file does not change, and the person can show its picture again.

## Routes

| Route | Result |
|---|---|
| `GET /api/library` | `Library` |
| `GET /api/tracks/:id` | `TrackDetail` |
| `GET /api/tracks/:id/audio` | MP3, with ranges |
| `GET /api/tracks/:id/wave?v` | the curves of the five stems, 150 values for each second. `analysis/src/edm_analysis/waves.py` describes the bytes. With `v`, which is `Track.wave`, the browser keeps them. 404 when there are none yet |
| `POST /api/tracks/:id/wave` | starts the analysis for these curves. A `wave` event says that they are ready, or what the problem is |
| `GET /api/tracks/:id/clip?from&to&clicks&shift` | exact excerpt as WAV. `clicks=1` adds a click on each beat, `shift` moves the strong click by this number of beats |
| `GET /api/tracks/:id/cover?size&v` | picture, or an empty answer (204) when there is none. `size` is 96, 192 or 384 pixels, without it the picture has its full size. With `v`, which is `Track.cover` or the picture in the file, the browser keeps it |
| `GET /api/artists/:name`, `GET /api/artists/:name/picture?size&v` | `ArtistInfo`: what Deezer and Wikipedia say, and the picture |
| `POST /api/online` `{allowed}` | `OnlineState`: may Musicky ask other computers |
| `GET, POST /api/sessions`, `GET, PATCH, DELETE /api/sessions/:id` | `SessionInfo[]`, `Session` |
| `POST /api/sessions/:id/actions` `{action, step}`, `/undo` `{step}`, `/redo` `{step}` | `Changed`: the session, the news of the person layer, and what undo left as it is. 409 when `step` is old |
| `GET /api/sounds` | the measured sound of each song, from `map.json`: 41 numbers. Empty without a map of the present version. The browser asks only when the person needs it, and again after the library changes |
| `GET /api/person` | `PersonLayer`: edits, links and tags for all sessions, with a version |
| `POST /api/sessions/:id/snapshots` `{name}`, `DELETE .../snapshots/:snapshot` | `Session` |
| `GET /api/sessions/:id/export`, `POST` the same | `ExportPlan`, `ExportRun` |
| `GET /api/export-runs`, `POST /api/export-runs/:run/undo` | `ExportRun[]` of all sessions, `ExportRun` |
| `GET /api/check/round`, `POST /api/check/answers/:probe` `{answer}`, `GET /api/check/accuracy` | `Round`, empty, `Accuracy` |
| `GET, POST /api/jobs` `{job, folders, without, tracks}`, `POST /api/jobs/stop` | `JobStatus`. `analyze` needs `folders`, and `without` takes folders inside them out. `repair` needs `tracks` |
| `GET /api/folders?path` | `FolderListing`: the folders in it, with all MP3 files and the new ones. After 0.4 seconds it stops to count, and `all` is false |
| `GET /api/folders/new` | `NewFiles` |
| `POST /api/folders/count` `{folders, without}` | the number of new files for each chosen folder, by path |
| `GET /api/events` | server-sent `ServerEvent`. A new connection gets the present versions of the library and the person layer, and the job, at once |

An error has the form `{message}`. The message is for the person.

## Work on it

- `npm start` builds the page and starts Musicky on port 3000. This is the way to use it. `npm run dev` is the way to change it: the page follows each change of the code. `PORT`, `MUSICKY_HOME`, `MUSICKY_ANALYSIS_DIR`, and `MUSICKY_VIRTUALDJ_DIR` change the places.
- `npm run check` checks types and style. `npm test` runs the unit and server tests. `npm run test:e2e` runs the browser tests.
- `npm run setup:analysis` installs the Python part. `npm run test:analysis` tests it.
- Tests never use the real folders of the person.
