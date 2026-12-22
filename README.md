# Musicky

**From a music folder to a finished DJ set.** Musicky listens to your tracks, shows them as a map of sound, helps you build a set, and writes the result into your MP3 files and into VirtualDJ. It runs on your own computer.

![The sound map: similar tracks are near each other. The blue line is the set.](docs/pictures/explore.jpg)

## The five steps

### 1. Collect

Choose your music folders. Musicky finds the beats, the stems, and the sections of each track: intro, buildup, drop, breakdown, and outro.

![Folders, and what Musicky knows about the tracks](docs/pictures/collect.jpg)

### 2. Explore

Similar tracks are near each other on the map. Click a dot, and you hear its drop. Press **Play the drops** and listen to a full group, one drop after the other, on the beat. Draw a line around the tracks that you like, and add them to your set.

### 3. Check

Musicky asks short questions about places where it is not sure. You listen, and you answer with one key. Your answers make the analysis better, and Musicky shows you how often it is right.

![A question about a drop, with the sound picture and the accuracy](docs/pictures/check.jpg)

### 4. Build

Start with a draft, or with your own tracks. Each change between two tracks shows how key, tempo, and sound fit. Click the headphones to hear the change. Undo works for each step, also after a restart. Snapshots keep the versions of your set.

![A set with its phases, the energy curve, and good next tracks](docs/pictures/build.jpg)

### 5. Export

You see each change before Musicky writes it. The analysis goes into a hidden tag, so it stays with the file. VirtualDJ gets a cue for each important section and a list with your set.

![The list of all changes, before the write](docs/pictures/export.jpg)

## Made for the touchpad

| Gesture | What it does |
|---|---|
| Two fingers | move the map or the waveform |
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
npm run build
npm start                # http://localhost:3000
```

## Your files are safe

- Musicky changes your MP3 files and VirtualDJ only when you press **Write**.
- It makes a backup first. **Undo this write** puts the old bytes back.
- It changes only its own hidden tag and the hashtags in the comment. The sound, the cover, and all other tags stay the same, byte for byte.
- VirtualDJ must be closed during a write. Your own cues stay.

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

The pictures show real analysis data with invented artists, titles, and covers. `npx tsx app/test/pictures.ts` makes them again.
