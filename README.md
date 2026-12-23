# Musicky

**From a music folder to a finished DJ set.** Musicky analyzes your tracks, shows them on a sound map, helps you build a set, and exports it to your MP3 files and to VirtualDJ. It runs on your own computer.

![The sound map: similar tracks are near each other. The blue line is the set.](docs/pictures/explore.jpg)

## The five steps

### 1. Collect

Select your music folders, also in different places, and exclude the ones that you do not need. Musicky shows the number of new tracks and the time for the analysis. It starts only when you press the button, and you can stop it. Musicky finds the beats, the stems, and the sections of each track: intro, buildup, drop, breakdown, and outro.

![Folders and the analysis of the library](docs/pictures/collect.jpg)

### 2. Explore

Similar tracks are near each other on the map. Click a dot to preview its drop. Press **Play drops** to preview the tracks, one drop after the other, on the beat. Lasso the tracks that you like, and add them to your set.

You organize the music, not Musicky. Press **T** to open the tag pad and add your own tags to the tracks: 15 tags are on fixed keys in three rows. The arrow keys go to the next track and play its drop. The filters use the tags too.

![The tag pad: 15 tags on keys, and the tags on each track](docs/pictures/tags.jpg)

- **Sounds like** shows tracks with a similar sound, and **Next tracks** shows tracks that mix well after this one. Each line shows the reasons.
- **Suggest a group** selects similar tracks without a tag. Musicky saves nothing until you add a tag.
- Do you have tags, stars or play counts in VirtualDJ? Musicky shows these tags, and you select the ones to use.

### 3. Check

Musicky shows short questions about results with low confidence. You preview each one and answer with one key. Your answers improve the analysis, and Musicky shows how often it is right.

![A question about a drop, with the waveform and the accuracy](docs/pictures/check.jpg)

### 4. Build

A set does not have to be one straight list. Musicky shows it as a flow: the phases are in order from left to right, and tracks with more energy are higher. Each artwork is a track.

- Are all tracks in one phase? **Arrange set** assigns them to all phases and orders them by key, tempo and energy.
- **Link** two tracks that mix well: drag one track onto the other. The link is saved for all your sets.
- **Transitions to preview** plays each transition of the set that has no link. You preview each one, move its bars, rate it, and link it with one key.
- The strong line is the **set**: the tracks that you play, in this order. Drag the line onto a different track to add it to the set. The other tracks are in the **crate**.
- For each track, a list shows the **next tracks**: your links first, then other tracks that match, with the reasons (key, tempo, timbre, energy, vocals).
- Press **Plan set** and drag the points of the energy curve. Musicky orders the set to match it.
- The flow shows where a track has no next track, so you see where you need one more track.
- Press **Play live**. At each phrase, you can select a different next track.

![The flow, with the links and the set](docs/pictures/build.jpg)

### 5. Export

You see each change before the export, also your own edits. Musicky adds a cue for each section to VirtualDJ, a list with your set, and a second list with the crate. Musicky can also export your edited beat grids to VirtualDJ. It also exports the changed tags of tracks outside your set.

Musicky saves the analysis, your edits and your links in a hidden tag in each MP3 file. So Musicky on a different computer can read them.

![The list of all changes, before the export](docs/pictures/export.jpg)

## See the track

One picture shows all stems of a track. The upper half has the vocals in front of the melody. The lower half has the beat: hats, bass and kick. The background color is the section. So you see where the vocals are, where the bass stops, and where the drop starts.

The detail moves with the playhead, and the full track is always in view below it.

A track without this picture shows one value for each bar. Press **Create full waveform** in the deck, or select **Always** to create it for each track that you open.

![The deck with the detail, the full track and the sections](docs/pictures/deck.jpg)

## Edit the analysis

- Drag the start of a section, or select a different label for it.
- Move bar 1, or use the VirtualDJ beat grid. Clicks on each beat help you select the correct one.
- Is a section correct? Press Y to confirm it and go to the next one. A new analysis does not change confirmed sections.
- A different program, such as a light desk, can edit the same tracks. You set the source priority.
- Your edits are a layer on top of the analysis, and one click restores the original. Each edit has undo, also after a restart.

## See the artist

Click an artist name in the deck to see all tracks of this artist in your library, the main tempo and keys, and the collaborations. With your permission, Musicky downloads photos, artwork and a short text from Deezer and Wikipedia. It sends only the names of artists and tracks, and the public number of a recording.

![The page of an artist](docs/pictures/artist.jpg)

## Made for the touchpad

| Gesture | What it does |
|---|---|
| Two fingers | move the map, the flow or the waveform |
| Pinch | zoom around your fingers |
| Click or tap on a track | play its drop |
| Space | play or stop |
| Enter | add the track to the set |
| 1 to 5 | go to a step |
| Cmd Z | undo |
| ? | show all keys |

It also works on a phone or a tablet screen.

<p>
  <img src="docs/pictures/phone-explore.jpg" width="250" alt="The map on a phone">
  <img src="docs/pictures/phone-build.jpg" width="250" alt="The set on a phone">
  <img src="docs/pictures/phone-check.jpg" width="250" alt="A question on a phone">
</p>

## Start

You need a Mac, [Node.js](https://nodejs.org) 24 or later, [uv](https://docs.astral.sh/uv/), and [ffmpeg](https://ffmpeg.org).

```sh
brew install node uv ffmpeg
git clone https://github.com/abossard/musicky.git && cd musicky
npm install
npm run setup:analysis   # downloads Python, its packages and the ML models: about 1.2 GB
npm start                # http://localhost:3000
```

## Your files are safe

- Musicky changes your MP3 files and VirtualDJ only when you export.
- It creates a backup first. **Undo export** restores the old bytes.
- It changes only its own hidden tag and the hashtags in the comment. The sound, the artwork, and all other tags do not change by one byte.
- VirtualDJ must be closed during an export. Your own cues and lists do not change. Musicky exports a beat grid only when you select it.
- After the setup, Musicky connects to the internet only when you permit it.

## Under the hood

- **Web app**: React and WebGL, without a UI library. The map draws 10,000 tracks at 60 frames per second.
- **Server**: Fastify and SQLite, on this computer only.
- **Analysis**: Python with [Beat This!](https://github.com/CPJKU/beat_this), stem levels, a drop detector, and a confidence model that your answers train. [QLC+](https://www.qlcplus.org) can read the same results for light shows.
- **Languages**: all texts are in `app/words`, and [the words on the screen](docs/words.md) shows how to add a language.

Read more: [how it is built](docs/architecture.md), [how it must feel](docs/interaction.md), [glossary](docs/glossary.md), [the words on the screen](docs/words.md).

```sh
npm run dev              # start with live reload
npm run check            # types and style
npm test                 # unit and server tests
npm run test:e2e         # browser tests
npm run test:analysis    # Python tests
```

The pictures show real analysis data. The artists, titles, covers and texts are invented. `npx tsx app/test/pictures.ts` creates them again.
