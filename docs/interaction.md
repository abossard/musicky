# How Musicky feels

The person works fast, often on a MacBook touchpad or a touch screen, often in the dark. These rules apply to all steps.

## Touchpad, touch and mouse

| Gesture | Map and waveform | Lists |
|---|---|---|
| Two fingers on a touchpad | move | scroll, with the momentum of the system |
| Pinch on a touchpad or a screen | zoom around the fingers | nothing |
| One finger on a screen | move, a flick goes on softly | scroll |
| Mouse wheel | zoom | scroll |
| Mouse drag | move | move the tracks of the set. On a screen, drag the dots |
| Tap or click | load the track and play its drop | the same |
| Double tap or double click | zoom in on this place | nothing |
| Long press on a screen | choose this track | choose this row |
| Click on the name of an artist | in the card beside a dot and in the deck: open the page of the artist | play the track, as each click on a row |
| Click on the picture in the deck | show it large, with the album, the label and the year | nothing |

- "Waveform" means the detail in the deck and the picture in Check. A tap plays from this place. In Check, a tap answers with this bar.
- The detail follows the sound. After the person moves it, it stays, until the playhead jumps or leaves it.
- The overview in the deck always shows the full track, so it does not move or zoom. A drag moves the playhead, also with a finger.
- The deck shows the track that sounds. While a track sounds, the arrow keys go on to the sound of the next one.
- In the set, the line between two tracks plays the change. The key Enter does the same.
- While two songs are in focus, the deck shows the change between them. The person drags a song under the change, or an end of the change. It goes in steps of 4 bars, and with Shift in steps of 1 bar.
- While a song is in focus, the keys 1 to 9 play the change into a song that can come next. Enter links it and goes on. Shift and a number does both.
- Songs that the person only collected are all in one phase. One click puts them into all phases, in an order that fits.
- The white button in Build is the next work: hear the changes that nobody heard, one after the other, and then play live.
- The points of the energy line in the panel "Length and energy" go up and down. The route follows during the drag, and the end of the drag is one step with undo.
- In the river, a drag of a song or of the route moves this thing, not the view. A finger holds the song first: after a short rest, the song follows the finger.
  - A song on a song makes a link. The song below pulls the pointer in, and the match shows before the release. The songs that match well stay bright.
  - A song on a free place moves in time: to a different phase, or to a different place on the route. Its height stays, because the height is its energy.
  - The route on a song goes through this song. Shift and a drag on a free place choose many songs.
  - A tap on a song puts it in focus. A tap on a song that can come next plays the change, and one more tap goes on into it. A tap on the water shows all songs again.
- `app/web/gestures.ts` reads all gestures. No view reads `wheel` or touch events itself.
- The browser must never zoom the page, go back in history, or bounce because of a gesture inside the app.
- A gesture never waits for React. It changes a canvas or a transform directly. React hears about the result after the gesture.
- One change for each frame. No layout reads during a gesture.
- Touch targets are at least 44 px on a touch screen. What appears on hover is also visible on a touch screen or opens with a long press.

## Tag pad

`T` or the button "Tag" opens the pad in Explore. It gives words to the chosen tracks, or else to the line with the frame. It never takes the track in the deck.

| Key or gesture | What it does |
|---|---|
| Q W E R T, A S D F G, Z X C V B, or a tap on a place | Give the word, or take it away. On an empty place, ask for a word |
| Up, Down, or a click on a line | Go to this track and play its drop. The sound stays in this song |
| Right click or hold on a place | Different word, clear the place, rename it or remove it on all songs |
| Double click or hold on the name of a row | Rename the row |
| Escape | Clear the chosen tracks, then close the pad |
| Option and click or hold on a filter word | Show the tracks without the word |

- The keys count by their position on the keyboard. The pad shows the letter that the keyboard has there.
- The list keeps its tracks and its order while the pad is open, until a filter changes.
- When a part of the deck is open, such as a section or the beat grid, its keys go first.
- On a phone, the map and the large waveform wait while the pad is open.

## Near list and offers

| What the person wants | How |
|---|---|
| Songs that can follow, or songs that sound the same | The order "What fits" or "Sounds like". The bar above the list has the switch, the start songs, "Use the deck track" and a cross |
| Start from many songs | Choose them, then turn on "Sounds like". They stay the start songs until the person changes them |
| Find more songs for a word | Filter by the word, then "More like these" |
| Get songs without a tag that sound alike | "Suggest a group" in the filters. The songs are only chosen. "Other songs" shows the next group |
| Answer a word of VirtualDJ | A click on the dashed word above the list, then "Keep on N songs" or "Not this word". In the pad, a click keeps it for this song |
| Sort by stars or plays | The orders "Stars" and "Plays". The search "4*" finds four stars or more |

## Edits in the deck

| What the person wants | How |
|---|---|
| Move the start of a section | Drag it. It snaps to the bars, and the original stays in the picture. On a screen, hold it first. After the drop, the sound starts one bar before the new place |
| Name a section, split it, join it | Click its name, or press E for the section at the playhead. It gets a frame and a row with buttons |
| Say that a section is right | Press Y. The frame and the sound go to the next section. In the menu of Build, "Check the sections" goes through all songs of the set |
| See who decides, and change it | Press O or the words "3 of 7 checked". Each source of the song has a row, and the first one counts most. The arrows change the order, for this song or for all songs. "Copy to Musicky" takes over the corrections of a different program |
| Correct the beat grid | Press G or the button with the dots. Clicks on the beats tell the ear if the grid is correct. A drag in the detail moves all beats, and so do the keys Left and Right. Many presses are one step with undo |
| Take the beat grid of VirtualDJ | The same row says how the two grids are different. Collect has a list of all tracks with a difference |

- What has a frame or an open row takes the keys first. A press outside the deck or the key Escape ends it. So 1 to 5 name a section only while a section has a frame, and at all other moments they go to a step.
- A changed value says "changed by you". One button brings back the original of the section, of the beat grid, or of the full track.
- When a different program counts first in a song and the person corrects something in Musicky, Musicky takes over what the person sees, and then it counts first in this song. This is one step with undo.
- A decision for the beat grid of Musicky against VirtualDJ stays. The track does not come back into the list.
- Each change is one step with undo, also a change of many tracks.

## Choose the music

- One window adds music. The person walks through the disk, and each folder has a check box. A chosen folder means its files and all folders inside it. The person can take a folder inside it out again.
- Each folder says how many MP3 files are new. A list below shows what is chosen, with a cross for each folder.
- The time and the number of tracks show before the start. Only the white button starts the analysis.
- "Add new files" in Collect opens the same window. The folders with new files are chosen already.

| Key | In the list of folders |
|---|---|
| Up, Down, Home, End, a letter | go to a folder |
| Space | choose this folder, or take it out |
| Enter, Right | open this folder |
| Left, Backspace | go to the folder above |

- When an older version made an analysis with errors, Collect has one line for these tracks. The person starts the new analysis, and can take single tracks out.

## Speed goals

- 60 frames per second in each gesture: 95 of 100 frames take less than 16.7 ms on the computer of the person, with 10,000 tracks.
- An action shows its result in less than 100 ms. The server answer can come later.
- A sound starts in less than 150 ms.
- Typing in the search never waits.

## Few steps

- An analysis starts only after a click of the person, and the person chooses the folders. Each analysis shows its progress and has a stop button. The person can allow one exception: the full waveform of each track that they open.
- One main action for each step. White is only for this action and for the present step. Something chosen has a frame.
- From the start to the first sound: one click. From a sound to the set: one click or one key.
- After a click on a button, Space and Enter are for the sound and the set again. They are for the button only when the Tab key went there.
- The app asks only before it writes to files, takes a write back, or deletes. All other actions have undo.
- The app remembers the step, the session, the open parts, and the search.
- Each view explains itself with its labels. Help text appears only where a person can go wrong.
