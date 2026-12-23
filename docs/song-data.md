# Song data for other programs

This page says what a different program can read from Musicky about a song: what is there today, and what is not there yet.

## Today: one file for each song

- The folder is `~/Library/Application Support/QLC+/edm-analysis/final`. Each analyzed song has one file, `<id>.json`. `MUSICKY_ANALYSIS_DIR` can change the folder.
- `../index.json` gives the path, the title and the length in seconds for each `<id>`.
- The files are there when Musicky does not run. Musicky writes a new file beside the old one and then replaces it, so a reader never sees half a file.
- `schema` is the version of the format, now `qlcplus-edm-final/3`. A new version adds fields and keeps the known ones. `analyzer` is the version of the analysis, such as `2.5.3`.

```json
{
  "schema": "qlcplus-edm-final/3",
  "analyzer": "2.5.3",
  "track": { "path": "/Music/Example.mp3", "title": "Example", "sha256": "..." },
  "grid": { "bpm": 124.0, "period": 0.483871, "beats_per_bar": 4, "first_downbeat": 0.512, "confidence": 93 },
  "sections": [
    { "label": "drop", "start_bar": 40, "end_bar": 72, "start": 77.931, "end": 139.867, "confidence": 91, "label_confidence": 96, "sources": ["rules"], "energy": 8 }
  ],
  "events": [{ "kind": "drop", "bar": 40, "time": 77.931, "confidence": 91, "sources": ["rules"] }],
  "bars": { "energy": [0.715], "ramp": [0.0], "ramp_unsure": true }
}
```

| Field | Meaning |
|---|---|
| Times | seconds from the start of the sound, as `ffmpeg` decodes it |
| `grid` | one steady tempo for the full song, always with 4 beats in a bar. `period` is the time of one beat |
| Bars | the first bar is 0. Musicky shows it as bar 1. `end_bar` is not in the section |
| `label` | `intro`, `buildup`, `drop`, `breakdown`, `outro` |
| `kind` | `drop`, `buildup`, `breakdown`, `lift`, `entry`, `vocal_in`, `vocal_out` |
| `confidence` | percent. 50 means that the analysis does not know |
| `bars.energy` | how loud each bar is, from 0 to 1 |

## What a reader must know

- **The beats are about 12 ms late**, and 0 to 25 ms for most songs. Musicky corrects this for each song when it reads the file. The file stays as it is, because QLC+ reads it.
- **Buildups are not sure.** The analysis puts each one 8 bars before its drop (`nominal`). In the last check, only 3 of 11 were correct.
- **Corrections of the person are not in these files.** They are in the database of Musicky, and Export writes them into the hidden tag of the MP3 file. A new analysis does not change them.
- **Some old analyses have errors.** `../old.json` has their ids until the person analyzes them again. Musicky writes this list at its first start with the library.
- `sha256` belongs to the full file at the first analysis. A program that changes a tag changes the hash of the file, but not the `<id>`. So use the path from `index.json` to find a song.

## The hidden tag

An MP3 file that Export wrote has an ID3 frame `GEOB` with the name `Musicky`. It holds compressed JSON (gzip) with the corrected grid, the corrected sections, the events and the energy. `musicky` is its version, now 2. The type is `HiddenTag` in `app/core/types.ts`.

## Proposed: corrections that two programs share

This part is a proposal. Nothing of it is built yet.

Two programs can have an editor for the sections and the beat grid of a song. Both show the same corrections.

- The analysis files stay as they are. Only the analysis writes them.
- The corrections are in `~/Library/Application Support/Musicky/corrections/<id>/`. They are the work of the person, so they are not in the folder of the analysis, which Musicky can make again.
- **Each program writes only its own file** there, `musicky.json` or `<program>.json`, and reads all files. So no program can lose a change of the other one, and no lock is necessary.
- A program writes a new file and renames it over its old one. All programs watch the folder.

```json
{
  "schema": "musicky-corrections/1",
  "program": "musicky",
  "song": { "id": "0123456789abcdef", "audio": "...", "path": "/Music/Example.mp3", "seconds": 312.4 },
  "grid": { "at": "2026-12-23T07:30:00.000Z", "value": { "bpm": 124.0, "period": 0.483871, "first_downbeat": 0.5 } },
  "sections": { "at": "2026-12-23T07:31:00.000Z", "value": [{ "label": "intro", "start": 0.0 }, { "label": "drop", "start": 77.919 }] }
}
```

- There are two parts: `grid` and `sections`. For each part, the newest `at` of all files counts. The older one stays in the file of its program.
- `value` is `null` when the person goes back to the analysis. A part that is missing says nothing.
- `sections` has the start of **all** sections of the song, in order. A section ends where the next one starts. To move one border changes two sections, so single sections cannot come from two programs.
- Starts are in seconds, because a bar number means a different place after a change of the grid. A program puts each start on the nearest bar.
- `audio` is the SHA-256 of the MPEG audio frames, without the tags and without a first Xing, Info or VBRI frame. It can be missing while the song is only in the cloud. With it, a program finds a song again after the file moved.
- A program does not write when it finds a `schema` that it does not know.
- Only Musicky writes the hidden tag, and only at an Export.

## Not there yet

- A list of beats for a song with a changing tempo.
