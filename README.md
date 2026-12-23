# Musicky

**From a music folder to a finished DJ set.** Musicky listens to your tracks, shows them as a map of sound, helps you build a set, and writes the result into your MP3 files and into VirtualDJ. It runs on your own computer.

![The sound map: similar tracks are near each other. The blue line is the set.](docs/pictures/explore.jpg)

## The five steps

### 1. Collect

Choose your music folders, also in different places, and take out what you do not want. You see how many tracks are new and how long the analysis takes. It starts only when you press the button, and you can stop it. Musicky finds the beats, the stems, and the sections of each track: intro, buildup, drop, breakdown, and outro.

![Folders, and what Musicky knows about the tracks](docs/pictures/collect.jpg)

### 2. Explore

Similar tracks are near each other on the map. Click a dot, and you hear its drop. Press **Play the drops** and listen to the tracks, one drop after the other, on the beat. Draw a line around the tracks that you like, and add them to your set.

You sort the music, not Musicky. Press **T** and give the tracks your own words: fifteen words are on fixed keys in three rows. The arrow keys go to the next track, and you hear its drop. The filters use the words too, such as "peak or release, and female voice".

![The tag pad: fifteen words on keys, and the words on each track](docs/pictures/tags.jpg)

- **Sounds like** shows tracks with a similar sound, and **What fits** shows tracks that can play next. Each line says why.
- **Suggest a group** chooses tracks that sound alike. Musicky saves nothing until you give them a word.
- You have words, stars or play counts in VirtualDJ? Musicky offers your words, and you say yes to the ones that you want.

### 3. Check

Musicky asks short questions about places where it is not sure. You listen, and you answer with one key. Your answers make the analysis better, and Musicky shows you how often it is right.

![A question about a drop, with the sound picture and the accuracy](docs/pictures/check.jpg)

### 4. Build

A set does not have to be one straight list. Musicky shows it as a river: the phases go from left to right, and the energy goes up. Each cover is a song.

- You collected songs without an order? One click puts them into all phases, in an order that fits.
- **Link** two songs that go well together: drag one cover onto the other. The link stays for all your sets.
- **Changes to hear** goes through all steps of the set that have no link yet. You hear each change, move its bars, give it stars, and go on with one key.
- The strong line is the **route**: the songs that you play, in this order. Drag the line to a different song, and the route goes there. The other songs stay aside, and they can come back.
- For each song, a list shows the **ways on**: your links first, then other songs that fit, with the reasons (key, tempo, sound, energy, voices).
- Press **Find a route** and draw the energy of the evening. The route follows your line.
- Dead ends and thin places show in the picture, so you see where you need one more song.
- Press **Play live** and listen to the set. At each phrase, you can take a different way out.

![The set as a river, with the links and the route](docs/pictures/build.jpg)

### 5. Export

You see each change before Musicky writes it, also what you changed yourself. VirtualDJ gets a cue for each important section, a list with your route, and a second list with the songs that are aside. When you corrected a beat grid, Musicky can write it to VirtualDJ too. Changed tags of songs that are not in your set go into their files as well.

The analysis, your edits and your links go into a hidden tag in each MP3 file. So they stay with the file, and Musicky on a different computer can read them.

![The list of all changes, before the write](docs/pictures/export.jpg)

## See the song

One picture shows all parts of a track. The upper half is the song: the voice is in front of the melody. The lower half is the beat: hats, bass and kick. The colour of the ground is the section. So you see at once where somebody sings, where the bass goes out, and where the drop starts.

The detail moves with the sound, and the full track is always in view below it.

A track without this picture shows one value for each bar. Press **Make the full waveform** in the deck, or select **Always** and Musicky makes it for each track that you open.

![The deck with the detail, the full track and the sections](docs/pictures/deck.jpg)

## Change what is wrong

- Drag the border of a section, or give the section a different name.
- Move bar 1, or take the beat grid of VirtualDJ. Clicks on each beat let you hear which one is correct.
- Is a section right? Press Y, and go to the next one. Musicky shows how much of a song is checked, and a new analysis does not change these parts.
- A different program, such as a light desk, can correct the same songs. You see who says what, and you decide who counts first.
- Nothing gets lost. Your changes are a layer on top of the analysis, and one click brings the original back. Each change has undo, also after a restart.

## Know the artist

Click a name in the deck, and you see all tracks of this artist in your library, the usual tempo and keys, and who works together. When you permit it, Musicky gets pictures and a short text from Deezer and Wikipedia. It sends only the names of artists and songs, and the public number of a recording.

![The page of an artist](docs/pictures/artist.jpg)

## Made for the touchpad

| Gesture | What it does |
|---|---|
| Two fingers | move the map, the river or the waveform |
| Pinch | zoom around your fingers |
| Click or tap | play the drop |
| Space | play or stop |
| Enter | add the track to the set |
| 1 to 5 | change the step |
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
npm install
npm run setup:analysis   # the Python part with the ML models, a large download
npm start                # http://localhost:3000
```

## Your files are safe

- Musicky changes your MP3 files and VirtualDJ only when you press **Write**.
- It makes a backup first. **Undo this write** puts the old bytes back.
- It changes only its own hidden tag and the hashtags in the comment. The sound, the cover, and all other tags stay the same, byte for byte.
- VirtualDJ must be closed during a write. Your own cues and lists stay. Musicky writes a beat grid only when you select it.
- Musicky asks other computers only after you permit it.

## Under the hood

- **Web app**: React and WebGL, without a UI library. The map draws 10,000 tracks at 60 frames per second.
- **Server**: Fastify and SQLite, on this computer only.
- **Analysis**: Python with [Beat This!](https://github.com/CPJKU/beat_this), stem levels, a drop detector, and a confidence model that learns from your answers. [QLC+](https://www.qlcplus.org) can read the same results for light shows.

Read more: [how it is built](docs/architecture.md), [how it must feel](docs/interaction.md), [glossary](docs/glossary.md).

```sh
npm run dev              # start with live reload
npm run check            # types and style
npm test                 # unit and server tests
npm run test:e2e         # browser tests
npm run test:analysis    # Python tests
```

The pictures show real analysis data. The artists, titles, covers and texts are invented. `npx tsx app/test/pictures.ts` makes them again.
