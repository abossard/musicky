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
| Long press on a screen | select this track | select this row |
| Click on the name of an artist | in the card beside a dot and in the deck: open the page of the artist | play the track, as each click on a row |
| Click on the artwork in the deck | show it large, with the album, the label and the year | nothing |

- "Waveform" means the detail in the deck and the picture in Check. A tap plays from this place. In Check, a tap answers with this bar.
- The detail follows the playhead. After the person moves it, its position does not change until the playhead jumps or is out of view.
- The overview in the deck always shows the full track, so it does not move or zoom. A drag moves the playhead, also with a finger.
- The deck shows the track that plays. While a track plays, the arrow keys also play the next one.
- In the set, the line between two tracks previews the transition. The key Enter does the same.
- While two tracks are in focus, the deck shows the transition between them. The person drags a track in the transition, or an end of the transition. It moves in steps of 4 bars, and with Shift in steps of 1 bar.
- While a track is in focus, the keys 1 to 9 preview the transition into a next track. Enter links it and continues with that track. Shift and a number does both.
- When all tracks are in one phase, "Arrange set" assigns them to all phases and orders them.
- The white button in the Set step is the next work: preview the transitions without a link, one after the other, and then play live.
- The points of the energy curve in the panel "Length and energy" go up and down. The order of the set updates during the drag, and the end of the drag is one step with undo.
- In the flow, a drag of a track or of the set line moves this thing, not the view. A finger holds the track first. After a short time, the track moves with the finger.
  - A track on a track creates a link. The track below pulls the pointer in, and the match shows before the release. The tracks that do not match well are dark.
  - A track on a free spot moves in time: to a different phase, or to a different position in the set. Its height does not change, because the height is its energy.
  - The set line on a track adds this track to the set. Shift and a drag on a free spot select many tracks.
  - A tap on a track puts it in focus. A tap on a next track previews the transition, and one more tap selects this track. A tap on a free spot shows all tracks again.
- `app/web/gestures.ts` reads all gestures. No view reads `wheel` or touch events itself.
- The browser must never zoom the page, go back in history, or bounce because of a gesture inside the app.
- A gesture never waits for React. It changes a canvas or a transform directly. React receives the result after the gesture.
- One change for each frame. No layout reads during a gesture.
- Touch targets are at least 44 px on a touch screen. What appears on hover is also visible on a touch screen or opens with a long press.

## Tag pad

`T` or the button "Tag" opens the tag pad in Explore. It adds tags to the selected tracks, or else to the line with the frame. It never adds a tag to the track in the deck.

| Key or gesture | What it does |
|---|---|
| Q W E R T, A S D F G, Z X C V B, or a tap on a slot | Add the tag, or remove it. On an empty slot, ask for a tag |
| Up, Down, or a click on a line | Go to this track and play its drop |
| Right click or hold on a slot | Replace the tag, clear the slot, rename the tag or remove it on all tracks |
| Double click or hold on the name of a row | Rename the row |
| Escape | Clear the selection, then close the pad |
| Option and click or hold on a tag in the filters | Show the tracks without the tag |

- The keys count by their position on the keyboard. The pad shows the letter that the keyboard has there.
- The tracks and the order of the list do not change while the pad is open, until a filter changes.
- When a part of the deck is open, such as a section or the beat grid, its keys go first.
- On a phone, the map and the large waveform wait while the pad is open.

## Suggested tracks and VirtualDJ tags

| What the person wants | How |
|---|---|
| Tracks that can follow, or tracks that sound the same | The sort "Next tracks" or "Sounds like". The bar above the list has the switch, the start tracks, "Use deck track" and a cross |
| Start from many tracks | Select them, then turn on "Sounds like". They stay the start tracks until the person changes them |
| Find more tracks for a tag | Filter by the tag, then "Find similar" |
| Get similar tracks without a tag | "Suggest a group" in the filters. The tracks are only selected. "Other tracks" shows the next group |
| Review a tag of VirtualDJ | A click on the dashed tag above the list, then "Keep on N tracks" or "Reject tag". In the pad, a click keeps it for this track |
| Sort by stars or plays | "By stars" and "By plays". The search "4*" finds four stars or more |

## Edits in the deck

| What the person wants | How |
|---|---|
| Move the start of a section | Drag it. It snaps to the bars, and the original stays in the picture. On a screen, hold it first. After the release, the track plays from one bar before the new start |
| Label a section, split it, join it | Click its name, or press E for the section at the playhead. It gets a frame and a row with buttons |
| Confirm a section | Press Y. The frame and the playhead go to the next section. In the set menu of the Set step, "Confirm sections" goes through all tracks of the set |
| See and change the source priority | Press O or the text "3 of 7 confirmed". Each source of the track has a row, and the first one counts most. The arrows change the priority, for this track or for all tracks. "Copy to Musicky" copies the edits of a different program |
| Edit the beat grid | Press G or the button with the dots. The person judges the grid with the clicks on the beats. A drag in the detail moves all beats, and so do the keys Left and Right. Many presses are one step with undo |
| Use the beat grid of VirtualDJ | The same row shows the difference between the two grids. Collect has a list of all tracks with a difference |

- What has a frame or an open row receives the keys first. A press outside the deck or the key Escape ends it. So 1 to 5 label a section only while a section has a frame, and at all other moments they go to a step.
- An edited value shows "edited by you". One button restores the original of the section, of the beat grid, or of the full track.
- When a different program has priority for a track and the person edits something in Musicky, Musicky copies what the person sees, and then it has priority for this track. This is one step with undo.
- A decision for the beat grid of Musicky against VirtualDJ is saved. The track does not appear in the list again.
- Each edit is one step with undo, also an edit of many tracks.

## Select the music

- One window adds music. The person walks through the disk, and each folder has a check box. A selected folder includes its files and all its subfolders. The person can exclude a subfolder again.
- Each folder shows how many MP3 files are new. A list below shows the selected folders, with a cross for each one.
- The time and the number of tracks show before the start. Only the white button starts the analysis.
- "Add N new files" in Collect opens the same window. The folders with new files are selected already.

| Key | In the list of folders |
|---|---|
| Up, Down, Home, End, a letter | go to a folder |
| Space | select this folder, or remove it from the selection |
| Enter, Right | open this folder |
| Left, Backspace | go to the folder above |

- When an older version made an analysis with errors, Collect has one line for these tracks. The person starts the new analysis, and can exclude single tracks.

## Speed goals

- 60 frames per second in each gesture: 95 of 100 frames take less than 16.7 ms on the computer of the person, with 10,000 tracks.
- An action shows its result in less than 100 ms. The server answer can arrive later.
- A sound starts in less than 150 ms.
- Typing in the search never waits.

## Few steps

- An analysis starts only after a click of the person, and the person selects the folders. Each analysis shows its progress and has a stop button. The person can allow one exception: the full waveform of each track that they open.
- One main action for each step. White is only for this action and for the present step. A selected item has a frame.
- From the start to the first sound: one click. From a preview to the set: one click or one key.
- After a click on a button, Space and Enter are for playback and the set again. They are for the button only when the Tab key went there.
- The app asks only before it exports, undoes an export, or deletes. All other actions have undo.
- The app saves the step, the session, the open parts, and the search.
- Each view explains itself with its labels. Help text appears only where a person can go wrong.
