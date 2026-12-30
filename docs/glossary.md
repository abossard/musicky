# Glossary

Each concept has the word that the screen shows. `words.md` has the rules for the words.

**Track**: one MP3 file with its analysis. The code also says song.
**Copy**: a file of the same track as a different file. The sound is the same, and also the artist, title, length, album, label, year, remixer, genre, key, energy and artwork. Hashtags do not count, and Explore shows the copy with tags. Explore, the Set step and next tracks show one of the copies, and Collect lists them. Each other file is a different track, also a different version of the same song. A file that Musicky cannot read is not a copy.
**New file**: an MP3 file that has no analysis yet. A second copy of a track is not new.
**Selected folder**: a folder that the person adds. It includes its files and all its subfolders, but not the excluded ones. The code says chosen folder.
**Incorrect old analysis**: an analysis with errors from an older version. A new analysis corrects it, and Musicky saves the old one in the archive.
**Section**: a part of a track: intro, buildup, drop, breakdown, or outro.
**Phase**: a part of the set, such as starter or peak. A phase is not a part of a track.
**Set**: the tracks that you play, in their order. The code uses the older name `route` for this order, and its set also contains the crate.
**Set step**: the step of Musicky where you work on the set. The code uses the older name `build`.
**Crate**: the tracks that you bring for this set, but that are not in its order. The phase and the position of a track do not change when it moves to the crate. The code uses the older name `aside`.
**Flow**: the picture of the set in the Set step. The phases are in order from left to right, and tracks with more energy are higher. The links are curves, and the set is one strong line. On a phone, the phases are in order from top to bottom. The code uses the older name `river`.
**Next tracks**: the tracks that mix well after a track, with or without a link. The number between two phases counts the links between them. The code uses the older name `way`.
**No next track**: a track of the set without a link to a following one. It has a red wall when most tracks of the set have a next track. The tracks of the last phase need no link. The code uses the older name `deadEnd`.
**Reason**: one of the five parts of a match: key, tempo, timbre, energy, vocals. It is good, possible, or weak. The code uses the older names `sound` and `voices`.
**Link**: "this track mixes well into that one". The person makes it, for all sessions. It has a rating, and it can have a mix out point and a mix in point.
**Transition**: one track mixes into the next one. Both tracks play for some bars. Musicky selects the bars, and the person can move them. The code uses the older name `change`.
**Transition to preview**: a transition of the set without a link. A button in the Set step previews them one after the other.
**Preview**: play a short part to judge it.
**Play live**: the set plays without a break. The person can select a different next track at the next phrase.
**Played tracks**: the tracks that played live, in their order. The person can save them as the set. The code uses the older name `trail`.
**Energy curve**: the planned energy during the set, from the calmest track of the set to the strongest one. It uses the order of the tracks, because most energy tags are 6 or 7. The code uses the older name energy line.
**Plan set**: find an order for a length and an energy curve. The code uses the older name `wish` for these two values.
**Strength**: how much energy a track has, from its tag and from its measured power.
**Edit**: what the person changed in the beat grid or the sections of a track. The original does not change, and one action restores it. The code also says correction.
**Layer**: one of three places for data, one on top of the other. The source is the analysis, the MP3 tags and VirtualDJ. The layer of the person has the edits, links and tags, for all sessions. The session is the work on one set.
**Correction track**: all edits of the person for one track that they made in one program. Each program writes only its own one.
**Source**: an origin of data about the beat grid and the sections of a track: Musicky, a different program, the analysis, or VirtualDJ.
**Priority**: which source counts first. The person sets it for one track or for all tracks. The code uses the older name order of the sources.
**Confirmed**: the person edited this section or marked it as correct. A track is confirmed when all its sections are. The code uses the older name `checked`.
**Export**: the action that writes your work to MP3 files and VirtualDJ.
**Session**: the work on one set: folders, set, phases, length and energy curve. Musicky saves each change.
**Snapshot**: a named state of a session. The person can compare it and restore it.
**Sound map**: a picture where similar tracks are near each other.
**Timbre**: the color of the sound. The code also says tone.
**Selection**: the tracks that you marked in a list or on the map.
**Tag**: a word for a track. It is the only kind of group. The code also says word.
**Row**: tags that answer one question, such as "Vocals". A row has five slots, each with a fixed key.
**Slot**: one place for a tag in a row. The code uses the older name place.
**Tag pad**: the strip in Explore with the three rows. It adds tags to the selected tracks, or to the line with the frame.
**Highlight**: the bar where a preview starts to be interesting: the first drop.
**Hidden tag**: the analysis, the edits and the links inside the MP3 file, in a frame that players do not show. A different library can read them.
**Crate list**: the list in VirtualDJ with the tracks of the crate. Its name is the name of the session and the word "crate".
**Stem**: one part of the sound of a track: vocals, melody, bass, kick, or hats.
**Curve**: how loud each stem is, 150 times in each second. Without it, a picture shows one step for each bar.
**Vocals**: the voice in a track. A vocal phrase is a part where a voice sings without a pause of two beats or more. Quiet rests of other sounds are not a vocal phrase.
**Vocal clash**: the vocals of two tracks at the same time.
**Detail**: the large picture of some bars. It moves and zooms.
**Overview**: the small picture of the full track below the detail.
**Clicks**: a short tone on each beat of the beat grid while a track plays, higher on the first beat of each bar. With it, the person judges the grid.
**Guest**: an artist after "ft" in the names of a track.
**Remixer**: the artist who made this version of a track.
**Artwork**: the picture of a track. Musicky shows the artwork from Deezer when the file has only a logo or no picture.
**Photo**: the picture of an artist.
**Logo**: the picture of a shop. It is on tracks of many different artists, so it is not the artwork of the track.
**Deck**: the part at the bottom of the screen that shows and plays one track.

The words below come from the analysis.

**Library**:
The reviewer's own collection of tracks the analysis is tuned for: the analysed tracks inside the scope the reviewer chose (`library.json`), or all of them when there is none. Tracks outside stay analysed on disk, and answers already given on them stay Gold, but Review rounds, coverage and the Target look only at the Library.
_Avoid_: dataset, corpus

**Analysis**:
The automatic description of one track (grid, sections, drops, buildups, breakdowns) that Bossylights reads. It never contains Gold.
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
One short, targeted question to the reviewer about a single Claim, played as an excerpt around it. Never a full-track mapping.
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
The first drop of a track when no breakdown and no buildup comes before it. It is intro, and an event `entry` (bar, time) says where the beat comes in so Bossylights can react. It stays a drop only where the track would otherwise have none, or the intro would pass 55 % of the track.
_Avoid_: intro drop

**Buildup**:
An existence Claim: "a buildup exists before this drop". Its start is nominal (8 bars before the drop, marked `nominal`), not an exact-bar Claim, because the reviewer's named starts range from 1 to 14 bars before the drop. The final file carries `bars.ramp`, 0 outside buildups and rising to 1 at the drop.
_Avoid_: buildup start

**Label**:
One of intro, buildup, drop, breakdown, outro. There is no groove: a steady beat part is named by where it sits (intro before the first breakdown, buildup or drop; part of the drop it follows; buildup or breakdown before a drop; outro as the last section). Intro only opens a track, outro only closes it, and the last section is outro only where the beat is still running or the track fades out (else breakdown). An old answer "is:groove" still counts: it means "not the asked label, a steady beat part".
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
