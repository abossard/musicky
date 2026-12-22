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
| Click on the name of an artist | in the card beside a dot: open the page of the artist | the same |
| Click on the picture in the deck | show it large, with the album, the label and the year | nothing |

- "Waveform" means the large waveform in the open deck and the picture in Check. A tap plays from this place. In Check, a tap answers with this bar.
- The large waveform follows the sound. After the person moves it, it stays, until the playhead jumps or leaves it.
- The overview in the deck always shows the full track, so it does not move or zoom. A drag moves the playhead.
- The deck shows the track that sounds. While a track sounds, the arrow keys go on to the sound of the next one.
- In the set, the line between two tracks plays the change. The key Enter does the same.
- In the river, a drag of a song or of the route moves this thing, not the view. A finger holds the song first: after a short rest, the song follows the finger.
- `app/web/gestures.ts` reads all gestures. No view reads `wheel` or touch events itself.
- The browser must never zoom the page, go back in history, or bounce because of a gesture inside the app.
- A gesture never waits for React. It changes a canvas or a transform directly. React hears about the result after the gesture.
- One change for each frame. No layout reads during a gesture.
- Touch targets are at least 44 px on a touch screen. What appears on hover is also visible on a touch screen or opens with a long press.

## Speed goals

- 60 frames per second in each gesture: 95 of 100 frames take less than 16.7 ms on the computer of the person, with 10,000 tracks.
- An action shows its result in less than 100 ms. The server answer can come later.
- A sound starts in less than 150 ms.
- Typing in the search never waits.

## Few steps

- One main action for each step. White is only for this action and for the present step. Something chosen has a frame.
- From the start to the first sound: one click. From a sound to the set: one click or one key.
- After a click on a button, Space and Enter are for the sound and the set again. They are for the button only when the Tab key went there.
- The app asks only before it writes to files, takes a write back, or deletes. All other actions have undo.
- The app remembers the step, the session, the open parts, and the search.
- Each view explains itself with its labels. Help text appears only where a person can go wrong.
