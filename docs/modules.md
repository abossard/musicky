# Narrow and deep

A module hides much behind a small interface. These rules apply to all code of Musicky.

## Modules

- An interface has few functions, and each one does a complete job. One to five functions are normal. More than seven need a reason in the file.
- The interface uses the words of the glossary. It does not show how the inside works: no caches, no file formats, no library types, no order of calls that the caller must know.
- One decision lives in one module. When a format, a limit or a rule changes, only one file changes.
- A module that only passes calls on goes away.
- An error that a module can handle does not leave the module. An error that the person must know is a `UserError` with a plain sentence.
- Imports go in one direction: `web` and `server` use `core`. `core` uses nothing. `web` and `server` know each other only through the routes and the types.

## Data, calculations, actions

- **Data** is plain and immutable.
- **Calculations** are pure functions. They live in `core`, or next to their view. They have the tests.
- **Actions** touch the world: files, sound, network, time, screen. They are thin, and they live at the edge.

## State machines

What can be in more than two states has an explicit machine. No groups of flags such as `loading` and `playing` and `failed`.

```ts
type State = { is: 'silent' } | { is: 'loading'; id: TrackId } | { is: 'playing'; id: TrackId; since: number };
type Event = { type: 'play'; id: TrackId } | { type: 'ready'; at: number } | { type: 'stop' };
/** Pure. An event that does not fit the state changes nothing. */
function next(state: State, event: Event): State
```

- `next` is a calculation, and a table test shows each allowed step.
- A thin action layer compares the old state with the new state and does the work.
- Machines: the player, a gesture, a drag in a list, the connection to the server, a job, an export, a question in Check.

## Layers: nothing gets lost

| Layer | Content | Who changes it |
|---|---|---|
| Source | the analysis, the MP3 tags, VirtualDJ | never Musicky, except Export after a click on Write |
| Person | edits of beat grid and sections, links, tags, names of groups | the person, for all sessions |
| Session | folders, set, route, phases | the person, for one session |

- Musicky shows the source with the layers on top. `withEdit` in `core/edits.ts` is an example.
- Each changed value shows that it is changed, and one action brings the original back.
- Each change is one step with undo, also after a restart.
