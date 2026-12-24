# The words on the screen

All texts are in `app/words`, one folder for each language and one file for each part of Musicky. The code contains no text for the person.

## How a text gets on the screen

- `app/words/en/build.json` has the text: `"build_transitions": "{count, plural, one {# transition} other {# transitions}}"`. The format is ICU MessageFormat.
- In `app/web`, call its function: `m.build_transitions({ count })`. A missing value or an unknown text is an error of the type check.
- `app/core` and `app/server` make no sentences. They send a text as data: `said('server_file_missing', { name })`. The browser makes the sentence with `textOf`.
- The Python part sends the same data: `{"say": "analysis_map", "values": {}}`.
- A bold part or a button in a sentence has a mark: `"<b>{name}</b> is in the set"`. `Rich` shows it.
- Write full sentences. Never join parts of a sentence in the code, because each language has its own order.
- Numbers, lists and dates come from `Intl` with the language of the person.

## Add a language

1. Add its code to `locales` in `app/words/project.inlang/settings.json`, for example `de`.
2. Copy `app/words/en` to `app/words/de` and translate the values. Do not translate the keys, the names in braces, and the marks.
3. Run `npm test`. It names each text that is missing or has different values.

The menu of the languages shows when there is more than one. A missing text shows in English.

## Which words

A person who selects music for a dance floor reads these texts. So use the words of that work.

- **A verb fits its subject.** A hand drags, taps and holds. A track plays, starts and stops. The program reads, finds, saves, shows and exports. The program does not listen, hear, know, learn, say, understand or want.
- **No physical verb for a thing that is not physical.** A set does not "go through" a track, and nobody "takes a track off" a route. Tracks are added, moved and removed.
- **Say what the program does, with the verb of the action.** Data does not sit, live, stay, come or go. The table of verbs below has the words to use, and a test finds the others.
- **A word of the trade is not a metaphor.** Crate, drop, mix in, mix out and beat grid are the names of these things.
- **One word for one thing, and one thing for one word.**
- Simplified Technical English: active, short, no contractions, at most 20 words in an instruction.

| Use | Meaning | Not |
|---|---|---|
| track | one recording in the library | song, except for "a different version of this song" |
| set | the tracks that you play, in their order | route |
| Set step | the step where you work on the set. Its name on the screen is "Set" | Build |
| crate | the tracks that you bring for this set, but that are not in its order | aside, second list |
| transition | one track mixes into the next one | change, way |
| mix out at bar 121, mix in at bar 9 | where the transition starts in each track | goes out, starts at, comes in |
| preview | play a short part to judge it | hear |
| link | "this track mixes well into that one", made by the person | |
| next tracks | the tracks that can follow | ways, ways out |
| no next track | a track of the set without a link to a following one | dead end |
| flow | the picture of the set: phases from left to right, energy upwards | river |
| energy curve | the energy that you want during the set | yellow line, wish |
| plan the set | find an order for a length and an energy curve | find a route |
| play live | the set plays without a break, and you select what follows | |
| vocals, vocal clash | the voice in a track, and two of them at the same time | voice, two voices |
| compatible key, relative key, key clash | how two keys mix | neighbour key, next key, keys clash |
| timbre | the color of the sound | tone |
| select, selection | the tracks that you marked in a list or on the map | choose, choice, chosen |
| tag, tag pad, slot | a word for a track, the strip with 15 words, one place in it | word, place |
| position | the number of a track in the set | place |
| confirm, confirmed | you say that a section or a beat grid is correct | check, checked, "it is right" |
| priority | which source counts first for sections and beat grids | who decides, who counts first |
| export | the action that puts your work into MP3 files and VirtualDJ | write |
| artwork, photo | the picture of a track, the picture of an artist | picture, cover |
| sort | the order of a list | order |
| edit | what you did to the sections or the beat grid of a track | |
| change | each other difference: settings, tags, the set | |

| Verb to use | Not |
|---|---|
| play, preview | hear, listen to |
| find, analyze, measure | hear, look at, learn, know |
| show, appear | say, tell, speak |
| set, assign, add | give, put, drop in, attach |
| select, use | take, pick, grab, want, keep |
| save | keep, hold, remember |
| does not change, is not deleted | stays, survives |
| is in, is from | sits in, lives in, comes from |
| download, read, load | get, fetch, bring |
| export, copy, move | go to, land in, carry |
| create, calculate | make, build, craft (except "build your set") |
| match | fit, go well with |
| update, order | follow |

A gesture is physical, so a hand drags, taps, holds and releases. "Take a minute" and "go to the next section" are usual on screens. They stay in use.

The names of phases belong to the person, because they are also hashtags in the files.

Sources for the trade words: Digital DJ Tips on the "prepare crate" for tracks that you possibly play (https://www.digitaldjtips.com/how-using-the-prepare-crate-makes-your-dj-sets-better/), Serato on crates (https://the-drop.serato.com/culture/how-serato-djs-organize-their-crates/), and DJ.Studio on mix in and mix out points and transitions (https://dj.studio/blog/dj-mixing-terms).
