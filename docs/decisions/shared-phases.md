# Shared sections of a track

Musicky and Bossylights need the same facts about a track: where the bars are, and where each section starts. A light show needs them 100% correct. No analysis reaches that alone. So the person edits the analysis, and each edit must count in both programs.

**State:** the Musicky part is built. Bossylights reads the analysis and both correction tracks, and writes its own one (`crates/song-data` in its repository).

## The idea

Each program has its own **correction track** for a track of the library. The tracks lie on top of the analysis, one above the other. No program changes the track of the other one, and no track is right only because it is newer. **The person decides the order.**

```
 Sources      rules | drop detector | second model | VirtualDJ       machines
                         |  joined by the analysis
 Analysis     intro . . . | buildup | drop . . . . . | breakdown | drop . . .
 Musicky                  |         | drop . . . . . . . |                       person
 Bossylights                                             | breakdown |           person
 ------------------------------------------------------------------------
 Result       intro . . . | buildup | drop . . . . . . . | breakdown | drop . . .
              not confirmed           confirmed . . . . . . . . . .  not confirmed
```

- A correction gives one fact about one part of the track: "from here to here is a drop".
- The person can **edit** a section, or **confirm** that it is correct. Both are corrections.
- The result is calculated each time and never stored. So it cannot be old.

## Where the files are

A program needs only the Musicky folder, by default `~/Library/Application Support/Musicky`. The analysis is in `edm-analysis/`, and the correction tracks of a track are in `corrections/<id>/`. `../song-data.md` lists the files.

A program finds the analysis of a track by its path or by its audio hash. The hash is `audio` in `edm-analysis/index.json`, and `song.audio` in a correction track. It is the same number.

## The rules

1. The sources of a track have a **priority**, for example: Musicky, Bossylights, analysis, VirtualDJ.
2. For each point of the track, the first source by priority that has data there counts.
3. The analysis has data for each point. So a source below the analysis shows in the editor, but it does not count.
4. The beat grid has the same priority. VirtualDJ has only a beat grid. When the person puts it above the analysis, its beat grids count for all tracks without a correction.
5. A new analysis changes only the places where the analysis counts.
6. Corrections are in seconds. Each program puts them on the nearest bar of the beat grid that counts, because the two programs can have different grids. When the person corrects the grid in a program, this program writes the seconds in its own track again, so each border keeps its bar. With half or double the tempo, the borders keep their time.
7. A start or an end of a correction is always a border. A section of the analysis that a correction cuts keeps its name on each side.
8. The corrections never go into the analysis as one more source to join. A machine must not outvote a person. Later, they can teach the analysis.

These rules are the owner model of 2026-12-17 in Bossylights, with a priority of correction tracks in place of one track.

## What the person can do

- **Put a source first**, for one track or for all tracks. Each program has its own priority, because the person can want a different one for the lights. At the start, each program puts its own track first and the other program second. Bossylights then has VirtualDJ before the analysis, by an earlier decision of the owner. Musicky has it after the analysis. So work in one program helps the other one at once.
- **Copy** the track of the other program into the own one, for one section or for the full track. The other correction track stays as it is.
- **Correct**. A correction always goes into the own correction track. When a different source counts there, the program copies what the person sees, puts the own correction track first for this track, and then makes the change. So the person always sees what they did, and it is one step with undo.

## Confirmed

A section with a correction is **confirmed**. A track is confirmed when each section has one. This gives "100% correct" a clear meaning: the person accepted each section, and no new analysis can change it.

- One button, "Confirm the rest", confirms all sections that are left.
- Musicky shows how many tracks of a set are confirmed. So the person can prepare a set before the evening.
- An idea, not decided: Bossylights starts strong effects only in confirmed sections, and stays calm in the others.
- The work is small. A track has 6 to 7 sections, so a set of 14 tracks has about 90. Most need only one key.

## Who does what

| | Musicky | Bossylights |
|---|---|---|
| Analysis | makes it | reads it |
| Sections and beat grid | edits in its own correction track | edits in its own correction track |
| Lights, cues, recordings | nothing | in its own show file, never in the shared correction tracks |
| Sets, links, tags | in its own database | nothing |
| Hidden tag in the MP3 | writes it at an export | nothing |

## In Musicky

- `O` opens the sources of the track in the deck: a row for each source, its data along the track, and its priority. The person changes the priority for this track or for all tracks, and copies a correction track.
- `Y` confirms a section, and goes to the next one. In Build, "Confirm sections" goes through all tracks of the set in this way.
- Undo in Musicky takes back only corrections of Musicky.

## Steps

Each step ends with a proof. All proofs use copies of real tracks.

| Step | Who | Proof |
|---|---|---|
| 1. The format and one file with examples: analysis, tracks, result | both | both programs calculate each result in the file |
| 2. Corrections as parts, confirm, "Confirm the rest" | Musicky | a new analysis changes only the parts without a correction |
| 3. Musicky writes its track, reads the other one, and shows all sources with their priority | Musicky | a correction in the other file shows in the deck in some seconds, without a reload |
| 4. Bossylights reads the analysis and the tracks | Bossylights | the show changes at the sections that Musicky gives |
| 5. The section editor writes the track of Bossylights | Bossylights | step 3 with the real program |
| 6. Both run together | both | one recording: a correction in each program shows in the other one |
| 7. Which tracks of a set are confirmed | Musicky | a set of 14 tracks, from the first look to all confirmed |

## Decisions

| Decision | How it was decided |
|---|---|
| Corrections as parts, not a full list | by information: the full list hides later work of the other program |
| One file for each program | by information: two writers for one file can lose a change |
| Seconds, not bar numbers | by information: the two programs can have different grids |
| The person sets the source priority, for one track or for all. No rule with time | by the owner, 2026-12-23: the programs do not correct each other, and the person selects the most significant track or copies it |
| Each program has its own priority | assumed: the lights can need a different priority. Look at it again after the first real set |
| Corrections do not go into the joining of the sources | by the owner model of 2026-12-17 |
| May Bossylights change the beat grid | open: the owner decides it in Bossylights. The format works with both answers |
