# Track data for other programs

This page says what a different program can read from Musicky about a track: what is there today, and what is not there yet.

## The Musicky folder

All data of Musicky is in one folder. Its default is `~/Library/Application Support/Musicky`, and `MUSICKY_HOME` can change it. A program that knows this folder knows all paths:

| Path in the Musicky folder | Content |
|---|---|
| `edm-analysis/index.json` | the list of the analyzed tracks |
| `edm-analysis/final/<id>.json` | the analysis of a track, for other programs |
| `edm-analysis/<id>.json` | the raw analysis of a track |
| `corrections/<id>/` | the corrections of a track, one file for each program |

- `MUSICKY_ANALYSIS_DIR` can put the analysis in a different folder. A program that knows only the Musicky folder then does not find the analysis.
- QLC+ has its own folder, `~/Library/Application Support/QLC+/edm-analysis`. Musicky does not write there.

## The list of the tracks

`index.json` has one entry for each `<id>`: `path`, `title`, `duration` (the length in seconds), `bpm`, `filename_bpm`, `sections`, `drops` and `audio`.

`audio` is the audio hash of the file, the same number as `song.audio` in a correction file (see below). It does not change when a program writes a tag or a person renames the file. An entry has no `audio` when the file was not on this Mac: it was gone, or it was only in the cloud. It also has none when the file at the path had a different sound. The next analysis job adds the number when it can.

## One file for each track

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
| `grid` | one steady tempo for the full track, always with 4 beats in a bar. `period` is the time of one beat |
| Bars | the first bar is 0. Musicky shows it as bar 1. `end_bar` is not in the section |
| `label` | `intro`, `buildup`, `drop`, `breakdown`, `outro` |
| `kind` | `drop`, `buildup`, `breakdown`, `lift`, `entry`, `vocal_in`, `vocal_out` |
| `confidence` | percent. 50 means that the analysis does not know |
| `bars.energy` | how loud each bar is, from 0 to 1 |

The raw analysis in `edm-analysis/<id>.json` has more. Its `bars.levels` has one value for each bar, from 0 to 1, for `loud`, `kick`, `hihat`, `bass`, `instruments` and `vocal`. A value can be `NaN` in an old analysis with errors. Its bars are the bars of the file above. Its `schema` is `qlcplus-edm-analysis/1`.

## What a reader must know

- **The beats are about 12 ms late**, and 0 to 25 ms for most tracks. Musicky corrects this for each track when it reads the file. The file stays as it is. Bossylights corrects the 12 ms itself.
- **Buildups are not sure.** The analysis puts each one 8 bars before its drop (`nominal`). In the last check, only 3 of 11 were correct.
- **Edits of the person are not in these files.** They are in the database of Musicky, and Export writes them into the hidden tag of the MP3 file. A new analysis does not change them.
- **Some old analyses have errors.** `edm-analysis/old.json` has their ids until the person analyzes them again. Musicky writes this list at its first start with the library.
- `sha256` belongs to the full file at the first analysis. A program that changes a tag changes the hash of the file, but not the `<id>`. So use `path` or `audio` from `index.json` to find a track.

## The hidden tag

An MP3 file that Export wrote has an ID3 frame `GEOB` with the name `Musicky`. It holds compressed JSON (gzip) with the corrected grid, the corrected sections, the events and the energy. `sound` is the start of the `song.audio` number of the file that the tag was written for (see below). A file with a different sound is a different track. `musicky` is its version, now 3. The type is `HiddenTag` in `app/core/types.ts`.

## Correction tracks

Musicky writes and reads these files. `decisions/shared-phases.md` has the idea, the rules and the steps.

- The edits of a person are in `corrections/<id>/` in the Musicky folder, not in `edm-analysis`, which Musicky can make again.
- Each program writes only its own file there, `musicky.json` or `bossylights.json`, and reads both. It writes a new file and renames it over its old one. Both watch the folder.

```json
{
  "schema": "song-corrections/1",
  "program": "musicky",
  "saved": "2026-12-23T07:31:00.000Z",
  "song": { "id": "0123456789abcdef", "audio": "...", "path": "/Music/Example.mp3", "seconds": 312.4 },
  "grid": { "bpm": 124.0, "period": 0.483871, "first_downbeat": 0.5 },
  "sections": [{ "start": 77.919, "end": 139.855, "label": "drop" }]
}
```

| Field | Meaning |
|---|---|
| `song.audio` | the SHA-256 of the MPEG audio frames: without the ID3v2, ID3v1 and APEv2 tags, without zero bytes after the first tag, and without a first frame that has the word Xing, Info or VBRI in its first 200 bytes. It finds the track again after the file moved. It is missing while the file is only in the cloud |
| `grid` | missing when the person did not decide it in this program. `first_downbeat` can be any bar 1 of the track. The first bar is the bar 1 that is nearest to the first bar of the analysis, in the file |
| `sections` | only the sections that the person edited or confirmed in this program, in order. They do not overlap |
| `start`, `end` | seconds. The reader puts them on the nearest bar, and exactly between two bars on the later one |
| `label` | `intro`, `buildup`, `drop`, `breakdown` or `outro` |

- A program can add its own fields. A reader ignores fields that it does not know.
- A program does not read a file with a `schema` that it does not know, and it never writes the file of a different program.
- When no edits remain, the program deletes its file.
- The source priority is not in these files. Each program has its own.
- `song-corrections-examples.json` has examples: an analysis, the correction tracks in their order, and the result. Each program must calculate the same results.

## Not there yet

- A list of beats for a track with a changing tempo.
