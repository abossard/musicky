# Glossary

**Track**: one MP3 file with its analysis.
**New file**: an MP3 file that has no analysis yet. A second copy of a track is not new.
**Chosen folder**: a folder that the person adds. It means its files and all folders inside it, but not the ones that the person took out.
**Old analysis**: an analysis that an older version made with errors. A new analysis repairs it, and the old one stays in the archive.
**Section**: a part of a track: intro, buildup, drop, breakdown, or outro.
**Phase**: a place in the set, such as starter or peak. A phase is not a part of a track.
**Set**: the songs of the evening, in phases. It contains the route and the songs that are aside.
**Route**: the songs of the set that play, in this order. A set can have many ways, and the route is one of them.
**Aside**: in the set, but not on the route. The song keeps its phase and its place, and it can come back.
**River**: the picture of the set in Build. The phases go from left to right, and the energy goes up. The links are curves, and the route is one strong line. On a phone, time goes down.
**Way**: a song and a song that can come after it, with a link or without one. The number between two phases counts the links that go across.
**Dead end**: a song in the set without a link to a different song of the set. It has a red wall when most songs of the set have a way out. The songs of the last phase need no link.
**Reason**: one of the five parts of a match: key, tempo, sound, energy, voices. It is good, possible, or weak.
**Link**: "this song goes well into that song". The person makes it, for all sessions. It has a rating, and it can say where the first song goes out and where the second one starts.
**Change**: the moment when one song goes into the next one. Both songs play for some bars. Musicky chooses the bars, and the person can move them.
**Change to hear**: a step of the route without a link. Nobody heard it yet. A button in Build goes through all of them.
**Live**: Musicky plays the route by itself, song after song. The person can take any way at the next phrase.
**Trail**: the songs that played in the live mode, in their order. The person can keep it as the route.
**Wish**: what the person wants from the route: its length and its energy line.
**Energy line**: the wished energy over the evening, from the calmest song of the set to the strongest one. It uses the order of the songs, because most energy tags are 6 or 7.
**Strength**: how much energy a song has, from its tag and from its measured power.
**Edit**: what the person corrected about the beat grid or the sections of a track in Musicky. A correction is a change, or a yes to a section that is right. The original stays, and one action brings it back.
**Layer**: one of three places for data, one on top of the other. The source is the analysis, the MP3 tags and VirtualDJ. The layer of the person holds edits, links and tags, for all sessions. The session is the work on one set.
**Correction track**: all corrections of the person for one song that they made in one program. Each program writes only its own one.
**Source**: who says something about the beat grid and the sections of a song: Musicky, a different program, the analysis, or VirtualDJ.
**Order of the sources**: which source counts first. The person sets it for one song or for all songs.
**Checked**: the person changed this section or said yes to it. A song is checked when all its sections are.
**Session**: the work on one set: folders, set, phases, wish. Musicky saves each change.
**Snapshot**: a named state of a session. The person can compare it and return to it.
**Sound map**: a picture where similar tracks are near each other.
**Tag**: a word that the person gave to a song. It is the only kind of group.
**Row**: tags that answer one question, such as "Voice". A row has five places, each with a fixed key.
**Pad**: the strip in Explore with the three rows. It gives words to the chosen tracks, or to the line with the frame.
**Highlight**: the bar where a preview gets interesting. This is the first drop.
**Hidden tag**: the analysis, the edits and the links inside the MP3 file, in a frame that players do not show. A different library can read them.
**Second list**: the list in VirtualDJ with the songs that are aside. Its name is the name of the session and the word "more".
**Stem**: one part of the sound of a track: voice, melody, bass, kick, or hats.
**Curve**: how loud each stem is, 150 times in each second. Without it, a picture shows one step for each bar.
**Voice phrase**: a part of a track where a voice sings without a pause of two beats or more. Quiet rests of other sounds are not a voice phrase.
**Detail**: the large picture of some bars. It moves and zooms.
**Overview**: the small picture of the full track below the detail.
**Clicks**: a short tone on each beat of the beat grid while a track plays, higher on bar 1. The person hears if the grid is correct.
**Guest**: an artist after "ft" in the names of a song.
**Remixer**: the artist who made this version of a song.
**Artwork**: the real picture of a song, from Deezer. Musicky shows it when the file has only a logo or no picture.
**Logo**: the picture of a shop. It is on songs of many different artists, so it says nothing about the song.
**Deck**: the part at the bottom of the screen that shows and plays one track.

The words below come from the analysis.

**Library**:
The reviewer's own collection of tracks the analysis is tuned for: the analysed tracks inside the scope the reviewer chose (`library.json`), or all of them when there is none. Tracks outside stay analysed on disk, and answers already given on them stay Gold, but Review rounds, coverage and the Target look only at the Library.
_Avoid_: dataset, corpus

**Analysis**:
The automatic description of one track (grid, sections, drops, buildups, breakdowns) that QLC+ reads. It never contains Gold.
_Avoid_: final, metadata

**Claim**:
One thing the Analysis asserts about a track: its beat grid and bar 1, a drop, buildup or breakdown start, or a section label at a bar.
_Avoid_: prediction, marker

**Confidence**:
The Analysis's own estimate, in percent, that a Claim is on the exact bar (or, for a label, right). It is part of every Claim. Calibrated: Claims at 95% are exact about 95% of the time.
_Avoid_: score, certainty, sure/unsure

**Gold**:
The reviewer's answers to Probes. It is training and scoring data only, never runtime data.
_Avoid_: correction, rating, ground truth

**Silver reference**:
A hint from another tool (VirtualDJ break markers, Mixed In Key energy cues) used to estimate accuracy without the reviewer. Not truth.
_Avoid_: reference, label

**Theory**:
A stated guess about where the analysis is right or wrong for some kind of track, e.g. "drops in this Style are found one bar late". Each Theory is tested by a set of Probes.
_Avoid_: hypothesis, finding

**Probe**:
One short, targeted question to the reviewer about a single Claim, played as an excerpt around it. Never a full-song mapping.
_Avoid_: rating, review task

**Review round**:
One cycle of answering a set of Probes the system chose to test its Theories, then retuning on all Gold so far and re-running the Library.
_Avoid_: training round, batch

**Fresh accuracy**:
The share of Claims the reviewer accepts on a Review round's new tracks, judged against the Analysis from before that round's tuning. The honest measure of how good the analysis is.
_Avoid_: test score

**Gold accuracy**:
The share of Claims the current Analysis gets right across all Gold so far. Flattered by tuning on the same tracks; used to catch regressions.
_Avoid_: training score

**Style**:
A group of tracks that is shown to need its own settings or Candidate. Styles emerge from Gold; they are not taken from genre tags.
_Avoid_: genre

**Candidate**:
One competing way to produce a kind of Claim: a rule set, a model trained on Gold, or a pretrained model. Candidates are compared on Gold.
_Avoid_: algorithm, model

**Fusion**:
How the Analysis's sections and events are made from the rules and the Candidates' outputs: drops from the best evidence, a buildup before each drop, labels from what the evidence supports. Each fused Claim lists the Candidates that put it on its exact bar (`sources`). Without Candidate output the Fusion falls back to the rules. The rules' own output stays available as source "rules", the Fusion as source "fused".
_Avoid_: ensemble, merge

**Lift**:
A step inside a drop: a drop that directly follows a drop is the same drop, so the later detector or EDMFormer hit is an event of kind `lift` (bar, time, sources), not a section start and not a drop Claim.
_Avoid_: second drop

**First beat entry**:
The first drop of a track when no breakdown and no buildup comes before it. It is intro, and an event `entry` (bar, time) says where the beat comes in so QLC+ can react. It stays a drop only where the track would otherwise have none, or the intro would pass 55 % of the track.
_Avoid_: intro drop

**Buildup**:
An existence Claim: "a buildup exists before this drop". Its start is nominal (8 bars before the drop, marked `nominal`), not an exact-bar Claim, because the reviewer's named starts range from 1 to 14 bars before the drop. The final file carries `bars.ramp`, 0 outside buildups and rising to 1 at the drop.
_Avoid_: buildup start

**Label**:
One of intro, buildup, drop, breakdown, outro. There is no groove: a steady beat part is named by where it sits (intro before the first breakdown, buildup or drop; part of the drop it follows; buildup or breakdown before a drop; outro as the last section). Intro only opens a track, outro only closes it, and the last section is outro only where the beat is still running or the song fades out (else breakdown). An old answer "is:groove" still counts: it means "not the asked label, a steady beat part".
_Avoid_: groove, part type

**Energy**:
The level of a section, 1 to 10: its mean loudness against the loudest section of the track (10). The final file also carries the loudness per bar (`bars.energy`, 0 to 1) so the level inside a long section can be followed.
_Avoid_: intensity, loudness rank

**Reviewer error rate**:
The assumed share (10 %) of the reviewer's answers that are wrong, so even a perfect source reads about 0.9 on Gold. Exact rates on Gold are reported as observed and as read under this rate; the Target itself is not changed.
_Avoid_: noise, tolerance

**Target**:
The point where Review rounds stop: on fresh Probes, Claims at 95% Confidence or more are exact at least 95% of the time, and at least 70% of all Claims reach 95% Confidence.
_Avoid_: goal, threshold

## Relationships

- A **Review round** tests one or more **Theories** through **Probes**, produces **Gold**, and a new **Analysis** for every track in the **Library**
- The **Analysis** is the **Fusion** of the rules and the **Candidates**' outputs
- Each **Probe** asks about one **Claim**
- **Gold** judges **Claims**; it never flows into an **Analysis**
