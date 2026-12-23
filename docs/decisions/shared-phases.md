# Shared phases of a song

Musicky and Bossylights need the same facts about a song: where the bars are, and where each phase starts. A light show needs them 100% correct. No analysis reaches that alone. So the person corrects the analysis, and each correction must count in both programs.

**State:** a plan. Nothing of it is built yet.

## The idea

Each program has its own **correction track** for a song. The tracks lie on top of the analysis, one beside the other. No program changes the track of the other one.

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
- The person can **change** a part, or **confirm** that the analysis is right there. Both are corrections.
- The result is calculated each time and never stored. So it cannot be old.

## The rules

1. Where a correction exists, it counts. In all other places, the analysis counts.
2. When both tracks speak about the same place, the newer correction counts there. It is one person, and this is the last thing that they said. The older one stays in its track, and both show in the editor.
3. A new analysis changes only the places without a correction.
4. The beat grid is one more part of the track. The newest grid of a person counts, else the one of the analysis.
5. Corrections are in seconds. Each program puts them on the nearest bar, because a bar number means a different place after a change of the grid.
6. The corrections never go into the analysis as one more source to join. A machine must not outvote a person. Later, they can teach the analysis.

These rules are the owner model of 2026-12-17 in Bossylights, with two tracks in place of one.

## Checked

A part with a correction is **checked**. A song is checked when each part has one. This gives "100% correct" a clear meaning: the person said yes to each part, and no new analysis can change it.

- One button, "The rest is right", confirms all parts that are left.
- Musicky shows how many songs of a set are checked. So the person can prepare a set before the evening.
- Bossylights can start strong effects only in checked parts, and stay calm in the others.
- The work is small. A song has 6 to 7 phases, so a set of 14 songs has about 90. Most need only one key.

## Who does what

| | Musicky | Bossylights |
|---|---|---|
| Analysis | makes it | reads it |
| Phases and beat grid | corrects in its own track | corrects in its own track |
| Lights, cues, recordings | nothing | in its own show file, never in the shared tracks |
| Sets, links, tags | in its own database | nothing |
| Hidden tag in the MP3 | writes it at an Export | nothing |

## Changes in Musicky

- Today, one moved border stores the start of **all** sections. So a later analysis cannot improve the other parts, and a second program cannot add anything. A correction becomes one part with a start and an end.
- New: confirm a part, and "The rest is right".
- The deck shows the correction track of Bossylights, and who said what.
- Undo in Musicky takes back only corrections of Musicky.
- No library has real corrections yet, so nothing must be converted.

## Steps

Each step ends with a proof. All proofs use copies of real songs.

| Step | Who | Proof |
|---|---|---|
| 1. The format and one file with examples: analysis, tracks, result | both | both programs calculate each result in the file |
| 2. Corrections as parts, confirm, "The rest is right" | Musicky | a new analysis changes only the parts without a correction |
| 3. Musicky writes its track, reads the other one, and shows both | Musicky | a correction in the other file shows in the deck in one second, without a reload |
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
| At the same place, the newer correction counts | assumed: it is one person. Look at it again after the first real set |
| Corrections do not go into the joining of the sources | by the owner model of 2026-12-17 |
| May Bossylights change the beat grid | open: the owner decides it in Bossylights. The format works with both answers |
