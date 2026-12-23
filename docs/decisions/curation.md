# How the person sorts the library

The owner, 2026-12-23: "I don't want songs to be autolinked or grouped by you or Musicky. This should happen more through the user that curates the library, but it might offer tools to find similarities or matching songs."

**State:** built. How well "Sounds like" finds songs needs the ear of the owner: `sound-map.md` has the measured values.

## The rule

- No song gets a tag, a link or a place in a set without an action of the person.
- Musicky shows facts and finds songs. A list of similar songs saves nothing.
- Something that a file or a different program says about a song is an **offer**. It is not the word of the person in Musicky until they say yes.

## Four things to learn

1. **Tag**: a word on a song. It is the only kind of group.
2. **Row**: tags that answer one question, such as "In the set", "Sound" or "Voice". A row has five places, each with a fixed key.
3. **Near list**: "What fits" (can play after this song) and "Sounds like". Each line says why.
4. **Offer**: a dashed word or link from VirtualDJ or from a file.

## The pad

- `T` or the button "Tag" opens the pad below the list and the map in Explore. It has three rows with five places each, on the keys Q W E R T, A S D F G and Z X C V B, by their position on the keyboard.
- The keys work on the chosen songs. When nothing is chosen, they work on the line with the frame, never on the song in the deck. The head of the pad says which: "This song" or "12 chosen".
- Down and Up go to the next song and play its drop. No song changes by itself.
- A press gives the word, a second press takes it away. For many songs: all get it, and when all have it, all lose it. A place is half filled when only some of the chosen songs have the word.
- The list keeps its order and its songs while the pad is open, so a song with a new tag does not jump away.
- An empty place asks for a word. The menu of a place (right click or hold) changes the word, clears the place, renames the word on all songs, or removes it from all songs. A new name that exists already joins the two words.
- Upper and lower case are the same word. The spelling that exists counts.
- A word without a place stays a tag. "Add a tag" finds it.
- Digits, Space, Left, Right and Enter keep their usual meaning. Escape first clears the chosen songs, then closes the pad.

## Find

- The filters show the words in their rows. Words of one row mean "one of these", and different rows mean "all of these": "peak or release, and female voice". Words without a place must all be there.
- "No tag" shows the songs that wait. Its count is the work that is left.
- "Without" hides songs with a word (Option and click, or hold).

## Near list

- "What fits" is the calculation that Build uses: key, tempo, sound, energy and voices.
- "Sounds like" compares the measured sound of the songs: tone of the loud and the quiet parts, how much it changes, and the levels of voice, melody, bass, kick and hats. Tempo and key are only facts on the line, they hide nothing. Several start songs are possible, then the nearest start song counts.
- "Suggest a group" chooses songs that sound alike and have no tag yet. They are only chosen, on the map and in the list. The person takes some out, and gives them a word or not. The next press shows other songs.

## Offers

- **Words from VirtualDJ**: the fields User1 and User2. A strip in Explore shows each word with the number of songs. A click shows the songs. "Keep on 41 songs" makes it a tag, "Not this word" hides it. A word that was kept or refused does not come back for a song.
- **Stars and play counts from VirtualDJ** are facts. The list shows them and sorts by them. Musicky never changes them.
- **Links from the files of a different library**: Build shows them, and each one waits for "Link" or "No".

## Export

- Tags go into the comment as hashtags and into the hidden tag, also for songs that are not in the set. For these songs, nothing else changes: no cues, no beat grid, no list. A phase that an earlier Export wrote stays.
- VirtualDJ gets no tags for now.

## Data

| Where | What |
|---|---|
| `Person.tags` | the words of each song, as before |
| `Person.pad` | three rows: a name and five words or empty places |
| `Person.answered` | for each song, the words of VirtualDJ that the person kept or refused |
| `Person.offers` | links from files that wait for an answer |
| `Track.virtualDj` | words, stars and play count from VirtualDJ. Read only |
| `sounds` in `map.json` | the measured sound of each song: 41 whole numbers |

Sound groups are gone from all parts, also from the hidden tag. Old data with groups still loads, and the groups are ignored.

## Steps

| Step | State |
|---|---|
| 1. No automatic groups. Links from files are offers | done |
| 2. The pad, rows, words on the lines, the same words in the deck | done |
| 3. "No tag", "Without", rows in the filters, rename, join, remove | done |
| 4. "Sounds like" and "Suggest a group" | done |
| 5. Words, stars and play counts from VirtualDJ | done |
| 6. Export of tags outside the set | done |

## Where the ideas come from

- The older Musicky: kinds of tags, a palette with keys, one press for many songs, and the check of old and new text before a write. Its keys changed their meaning when a tag was added, so the places are fixed now.
- DJ software with categories for tags: "one of these" in a category, "all of these" between categories.
- Tools for sorting photos: one hand on fixed keys, the next item with one key, and nothing that moves by itself.
- Three concepts were made and judged. "By ear" was the base. From "by eye" come the line around songs with one key and the offers with a count. From "by words" come the rows.

## Left out

Colors for tags, trees of tags, more than 15 keys, a tag by a swipe, hints such as "6 of 10 similar songs have this word", tags from genres, energy or stars, saved searches, and a sixth step.
