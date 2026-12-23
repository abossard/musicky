# How the person sorts the library

The owner, 2026-12-23: "I don't want songs to be autolinked or grouped by you or Musicky. This should happen more through the user that curates the library, but it might offer tools to find similarities or matching songs."

**State:** built. How well "Sounds like" finds tracks needs the ear of the owner: `sound-map.md` has the measured values.

## The rule

- No track gets a tag, a link or a position in a set without an action of the person.
- Musicky shows facts and finds tracks. A list of similar tracks saves nothing.
- Data about a track from a file or a different program is an **offer**. It is not a tag or a link of the person until they keep it.

## Four things to learn

1. **Tag**: a word for a track. It is the only kind of group.
2. **Row**: tags that answer one question, such as "Moment", "Sound" or "Vocals". A row has five slots, each with a fixed key.
3. **Suggested tracks**: "Next tracks" (can follow this track) and "Sounds like". Each line gives the reasons.
4. **Offer**: a dashed tag or a link from VirtualDJ or from a file.

## The tag pad

- `T` or the button "Tag" opens the pad below the list and the map in Explore. It has three rows with five slots each, on the keys Q W E R T, A S D F G and Z X C V B, by their position on the keyboard.
- The keys work on the selected tracks. Without a selection, they work on the line with the frame, never on the track in the deck. The head of the pad shows which: "Track: <title>" or "12 selected".
- Down and Up go to the next track and play its drop. No track changes by itself.
- A press adds the tag, a second press removes it. For many tracks: all get it, and when all have it, all lose it. A slot is half filled when only some of the selected tracks have the tag.
- The list keeps its order and its tracks while the pad is open, so a track with a new tag does not jump away.
- An empty slot asks for a tag. The menu of a slot (right click or hold) replaces the tag, clears the slot, renames the tag on all tracks, or removes it from all tracks. A new name that exists already joins the two tags.
- Upper and lower case are the same tag. The spelling that exists counts.
- A tag without a slot stays a tag. "Add tag" finds it.
- Digits, Space, Left, Right and Enter keep their usual meaning. Escape first clears the selection, then closes the pad.

## Find

- The filters show the tags in their rows. Tags of one row mean "one of these", and different rows mean "all of these". Tags without a slot must all be there.
- "No tag" shows the untagged tracks. Its count is the work that is left.
- "without" hides tracks with a tag (Option and click, or hold).

## Suggested tracks

- "Next tracks" is the calculation that Build uses: key, tempo, timbre, energy and vocals.
- "Sounds like" compares the measured sound of the tracks: timbre of the loud and the quiet parts, how much it changes, and the levels of vocals, melody, bass, kick and hats. Tempo and key are only facts on the line, they hide nothing. Several start tracks are possible, then the nearest start track counts.
- "Suggest a group" selects similar tracks without a tag. They are only selected, on the map and in the list. The person deselects some, and adds a tag or not. "Other tracks" shows the next group.

## Offers

- **Tags from VirtualDJ**: the fields User1 and User2. A strip in Explore shows each one with the number of tracks. A click shows the tracks. "Keep on 41 tracks" makes it a tag, "Reject tag" hides it. A kept or rejected tag does not come back for a track.
- **Stars and play counts from VirtualDJ** are facts. The list shows them and sorts by them. Musicky never changes them.
- **Links from the files of a different library**: Build shows them, and each one waits for "Link" or "Reject".

## Export

- Tags go into the comment as hashtags and into the hidden tag, also for tracks outside the set. For these tracks, nothing else changes: no cues, no beat grid, no list. A phase that an earlier Export wrote stays.
- VirtualDJ gets no tags for now.

## Data

| Where | What |
|---|---|
| `Person.tags` | the tags of each track |
| `Person.pad` | three rows: a name and five tags or empty slots |
| `Person.answered` | for each track, the VirtualDJ tags that the person kept or rejected |
| `Person.offers` | links from files that wait for an answer |
| `Track.virtualDj` | tags, stars and play count from VirtualDJ. Read only |
| `sounds` in `map.json` | the measured sound of each track: 41 whole numbers |

No part has sound groups, also not the hidden tag. Data with groups loads, and Musicky ignores the groups.

## Steps

| Step | State |
|---|---|
| 1. No automatic groups. Links from files are offers | done |
| 2. The tag pad, rows, tags on the lines, the same tags in the deck | done |
| 3. "No tag", "Without", rows in the filters, rename, join, remove | done |
| 4. "Sounds like" and "Suggest a group" | done |
| 5. Tags, stars and play counts from VirtualDJ | done |
| 6. Export of tags outside the set | done |

## Where the ideas come from

- The older Musicky: kinds of tags, a palette with keys, one press for many songs, and the check of old and new text before an export. Its keys changed their meaning when a tag was added, so the slots are fixed.
- DJ software with categories for tags: "one of these" in a category, "all of these" between categories.
- Tools for sorting photos: one hand on fixed keys, the next item with one key, and nothing that moves by itself.
- Three concepts were made and judged. "By ear" was the base. From "by eye" come the lasso around tracks with one key and the offers with a count. From "by words" come the rows.

## Left out

Colors for tags, trees of tags, more than 15 keys, a tag by a swipe, hints such as "6 of 10 similar tracks have this tag", tags from genres, energy or stars, saved searches, and a sixth step.
