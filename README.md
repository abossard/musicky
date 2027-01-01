# Musicky

**Know your music. Build your set. Play it.**

Musicky is an app for DJs. It analyzes the MP3 files on your Mac, shows them on a map of sound, and helps you to build a set with transitions that work. Then it exports the set to your files and to VirtualDJ.

![A set in Musicky: the tracks in their phases, with the links between them](docs/pictures/build.jpg)

- **See the music.** Beats, vocals, bass and drops of a track are in one picture.
- **Find tracks by their sound.** Similar tracks are near each other on the map.
- **Test each transition.** Preview how two tracks mix, before the gig.
- **Your files are safe.** Musicky changes them only when you export, and you can undo each export.

## How it works

### 1. Add your music

Select your music folders. Musicky finds the beats and the sections of each track: intro, buildup, drop, breakdown and outro. You see first how long it takes, and you can stop at any time.

![The music folders and the state of the analysis](docs/pictures/collect.jpg)

### 2. Explore and tag

Click a dot on the map to play the drop of a track. Press **Play drops** to go from drop to drop, on the beat.

Do you like a track? Tag it with one key. You have 15 tags on fixed keys, and you select the words: "dark", "peak", "female vocals". Later, you filter your library with them.

![The map of the library and the tag pad](docs/pictures/tags.jpg)

- **Sounds like** finds tracks with a similar sound.
- **Next tracks** shows what mixes well after a track, and why.
- **Suggest a group** selects similar tracks that have no tag yet.

Musicky never tags or links a track without you.

### 3. Your set

Select a length and draw the energy of the night. Musicky suggests a set from your library, and you change what you like. Or start with an empty set and add the tracks yourself.

- Drag one track onto a different one to **link** them. Musicky saves the link for all your sets.
- **Preview each transition**, and move the point where the next track starts.
- Red marks show the tracks that have no good next track yet.
- **Play live** plays the full set. At each phrase, you can select a different next track.
- The **crate** has the tracks that you bring, but that are not in the set.

### 4. Export

You see each change before Musicky writes it.

- **MP3 files:** Musicky adds your tags as hashtags to the comment, such as `#peak`. A hidden tag saves your edits and links, so Musicky on a different Mac finds them.
- **VirtualDJ:** Musicky adds your set as a list, your crate as a second list, and up to 8 cues for each track.

![The list of all changes before an export](docs/pictures/export.jpg)

No VirtualDJ? Then Musicky exports only to the MP3 files.

## See inside a track

![The waveform of a track with its sections](docs/pictures/deck.jpg)

Yellow is the voice, blue is the melody, violet is the bass, and gray is the kick. The colors at the top are the sections. So you see at once where the vocals stop and where the drop starts.

Is a section not correct? Drag its start to the right bar, or select a different name. The original analysis is always one click away.

You can also train the analysis: the step **Check** asks you short questions, and it shows how often the analysis is right.

## Your files are safe

- Musicky changes a file only when you press **Export**. It creates a backup first.
- **Undo export** restores each file as it was. If you changed a file after the export, Musicky does not overwrite your change, and it tells you.
- In an MP3 file, only the hashtags in the comment and the hidden tag change. The sound, the artwork and all other tags do not change.
- In VirtualDJ, your own cues and lists do not change. Musicky exports only while VirtualDJ is closed.
- Your music never leaves your Mac. Photos and texts about artists come from Deezer and Wikipedia, but only if you permit it.

## Install

You need a Mac with Apple silicon and macOS 14 or later. Install [Homebrew](https://brew.sh), then run:

```sh
brew tap abossard/musicky https://github.com/abossard/musicky && brew install abossard/musicky/musicky
```

The Homebrew package becomes available after the first stable release. Start Musicky with `musicky`, then open **http://localhost:3000** in your browser. The first start installs the analysis and downloads its models. It needs about 1.2 GB on your disk.

To update later, run `brew update && brew upgrade musicky`. Your music and Musicky data are kept when you update.

### Install from source

```sh
brew install node uv ffmpeg
git clone https://github.com/abossard/musicky.git
cd musicky
npm install
npm run setup:analysis
npm start
```

Then open **http://localhost:3000** in your browser.

The setup downloads the analysis with its models. On a Mac with an M1 Max, the analysis of a track takes about 20 to 40 seconds.

## The most important keys

| Key | What it does |
|---|---|
| Space | Play or stop |
| Up, Down | Previous or next track |
| Enter | Add the track to the set |
| T | Open the tag pad |
| 1 to 5 | Go to a step |
| Cmd Z | Undo |
| ? | Show all keys |

With a touchpad, move the map with two fingers and pinch to zoom.

## For developers

Musicky is a web app that runs only on your Mac: React and WebGL in the browser, Fastify and SQLite in the server, and Python for the analysis.

```sh
npm run dev             # start with live reload
npm run check           # types and style
npm test                # unit tests
npm run test:e2e        # browser tests
npm run test:analysis   # Python tests
```

- [How it is built](docs/architecture.md)
- [How each step behaves](docs/interaction.md)
- [The words on the screen, and how to add a language](docs/words.md)
- [Glossary](docs/glossary.md)

To publish a Homebrew update, create a stable GitHub release with a tag such as `v1.2.3`. The Homebrew workflow builds a macOS release archive, uploads it to the release, tests its formula, then updates `Formula/musicky.rb` on `main`. It needs Actions permission to write repository contents and permission to push to `main`; branch protection must allow the workflow to do so. Prereleases and older releases do not replace the latest formula.

The pictures show real analysis data. The artists, titles and covers in them are invented.
