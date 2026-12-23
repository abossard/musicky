# Shared phases of a song

Musicky and Bossylights need the same facts about a song: where the bars are, and where each phase starts. A light show needs them 100% correct. No analysis reaches that alone. So the person corrects the analysis, and each correction must count in both programs.

**State:** the Musicky part is built. The Bossylights part is a plan.

## The idea

Each program has its own **correction track** for a song. The tracks lie on top of the analysis, one above the other. No program changes the track of the other one, and no track is right only because it is newer. **The person decides the order.**

```
 Sources      rules | drop detector | second model | VirtualDJ       machines
                         |  joined by the analysis
 Analysis     intro . . . | buildup | drop . . . . . | breakdown | drop . . .
 Musicky                  |         | drop . . . . . . . |                       person
 Bossylights                                             | breakdown |           person
 ------------------------------------------------------------------------
 Result       intro . . . | buildup | drop . . . . . . . | breakdown | drop . . .
              not checked             checked . . . . . . . . . . . .  not checked
```

- A correction says one thing about one part of the song: "from here to here is a drop".
- The person can **change** a part, or **confirm** that it is right. Both are corrections.
- The result is calculated each time and never stored. So it cannot be old.

## The rules

1. The sources of a song have an **order**, for example: Musicky, Bossylights, analysis, VirtualDJ.
2. For each place in the song, the first source in the order that says something there counts.
3. The analysis says something about each place. So a source below the analysis shows in the editor, but it does not count.
4. The beat grid has the same order. VirtualDJ has only a beat grid. When the person puts it above the analysis, its beat grids count for all songs without a correction.
5. A new analysis changes only the places where the analysis counts.
6. Corrections are in seconds. Each program puts them on the nearest bar of the beat grid that counts, because the two programs can have different grids. When the person corrects the grid in a program, this program writes the seconds in its own track again, so each border keeps its bar. With half or double the tempo, the borders keep their time.
7. A start or an end of a correction is always a border. A section of the analysis that a correction cuts keeps its name on each side.
8. The corrections never go into the analysis as one more source to join. A machine must not outvote a person. Later, they can teach the analysis.

These rules are the owner model of 2026-12-17 in Bossylights, with an order of tracks in place of one track.

## What the person can do

- **Put a source first**, for one song or for all songs. Each program has its own order, because the person can want a different one for the lights. At the start, each program puts its own track first and the other program second. Bossylights then has VirtualDJ before the analysis, by an earlier decision of the owner. Musicky has it after the analysis. So work in one program helps the other one at once.
- **Copy** the track of the other program into the own one, for one section or for the full song. The other track stays as it is.
- **Correct**. A correction always goes into the own track. When a different source counts there, the program copies what the person sees, puts the own track first for this song, and then makes the change. So the person always sees what they did, and it is one step with undo.

## Checked

A part with a correction is **checked**. A song is checked when each part has one. This gives "100% correct" a clear meaning: the person said yes to each part, and no new analysis can change it.

- One button, "The rest is right", confirms all parts that are left.
- Musicky shows how many songs of a set are checked. So the person can prepare a set before the evening.
- An idea, not decided: Bossylights starts strong effects only in checked parts, and stays calm in the others.
- The work is small. A song has 6 to 7 phases, so a set of 14 songs has about 90. Most need only one key.

## Who does what

| | Musicky | Bossylights |
|---|---|---|
| Analysis | makes it | reads it |
| Phases and beat grid | corrects in its own track | corrects in its own track |
| Lights, cues, recordings | nothing | in its own show file, never in the shared tracks |
| Sets, links, tags | in its own database | nothing |
| Hidden tag in the MP3 | writes it at an Export | nothing |

## In Musicky

- `O` opens the sources of the song in the deck: a row for each source, what it says along the song, and its place in the order. The person changes the order for this song or for all songs, and copies a track.
- `Y` says that a section is right, and goes to the next one. In Build, "Check the sections" goes through all songs of the set in this way.
- Undo in Musicky takes back only corrections of Musicky.

## Steps

Each step ends with a proof. All proofs use copies of real songs.

| Step | Who | Proof |
|---|---|---|
| 1. The format and one file with examples: analysis, tracks, result | both | both programs calculate each result in the file |
| 2. Corrections as parts, confirm, "The rest is right" | Musicky | a new analysis changes only the parts without a correction |
| 3. Musicky writes its track, reads the other one, and shows all sources with their order | Musicky | a correction in the other file shows in the deck in some seconds, without a reload |
| 4. Bossylights reads the analysis and the tracks | Bossylights | the show changes phase where Musicky says |
| 5. The phase editor writes the track of Bossylights | Bossylights | step 3 with the real program |
| 6. Both run together | both | one recording: a correction in each program shows in the other one |
| 7. Which songs of a set are checked | Musicky | a set of 14 songs, from the first look to all checked |

## Decisions

| Decision | How it was decided |
|---|---|
| Corrections as parts, not a full list | by information: the full list hides later work of the other program |
| One file for each program | by information: two writers for one file can lose a change |
| Seconds, not bar numbers | by information: the two programs can have different grids |
| The person decides the order of the sources, for one song or for all. No rule with time | by the owner, 2026-12-23: the programs do not correct each other, and the person selects the most significant track or copies it |
| Each program has its own order | assumed: the lights can need a different order. Look at it again after the first real set |
| Corrections do not go into the joining of the sources | by the owner model of 2026-12-17 |
| May Bossylights change the beat grid | open: the owner decides it in Bossylights. The format works with both answers |
