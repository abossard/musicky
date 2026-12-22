import type { Label } from '../../core/types';

/** One invented track of the test library. Everything about its files comes from here. */
export interface Song {
  /** Path in the music folder. */
  file: string;
  /** The MP3 tag. A missing field is not in the tag. */
  tag: { artist?: string; title?: string; genre?: string; key?: string; energy?: number; hashtags?: string; album?: string; label?: string; year?: number; remixer?: string; isrc?: string };
  bpm: number;
  /** Time of bar 1, in seconds. */
  firstDownbeat: number;
  parts: [Label, bars: number][];
  /** The root note of the chords, in semitones from A. */
  root: number;
  minor: boolean;
  /** How strong each instrument is, 0 to 1. */
  sound: { bass: number; hats: number; chords: number; vocal: number };
  /** Colour of the picture. Null means that there is no picture. */
  cover: string | null;
  /** Position on the sound map, and the group. */
  map: [x: number, y: number, group: number];
  /** Bars of the cues that the person set in VirtualDJ. Null means that the track is not in VirtualDJ. */
  cues: number[] | null;
  /** How much later all beats are in VirtualDJ, in beats. Missing: the same beat grid. */
  virtualDjBeats?: number;
}

const LONG: Song['parts'] = [['intro', 8], ['buildup', 8], ['drop', 12], ['breakdown', 6], ['buildup', 4], ['drop', 8], ['outro', 4]];
const SHORT: Song['parts'] = [['intro', 8], ['breakdown', 4], ['buildup', 4], ['drop', 12], ['outro', 4]];
const DOUBLE: Song['parts'] = [['intro', 4], ['buildup', 4], ['drop', 8], ['breakdown', 8], ['buildup', 8], ['drop', 8], ['breakdown', 4], ['drop', 4]];
const CALM: Song['parts'] = [['intro', 8], ['breakdown', 16], ['outro', 8]];

const HOUSE = { bass: 0.8, hats: 0.6, chords: 0.7, vocal: 0.6 };
const TECHNO = { bass: 1, hats: 0.9, chords: 0.2, vocal: 0 };
const SOFT = { bass: 0.4, hats: 0.3, chords: 1, vocal: 0.8 };

export const GROUPS = [
  { id: 0, name: 'Vocal house', words: ['vocal', 'melodic', 'bright'] },
  { id: 1, name: 'Dark techno', words: ['heavy bass', 'busy hats', 'no vocal'] },
  { id: 2, name: 'Calm melodies', words: ['soft kick', 'long breaks'] },
];

export const SONGS: Song[] = [
  { file: 'Starters/Mara Linden - Morning Ferry (Original Mix).mp3', tag: { artist: 'Mara Linden', title: 'Morning Ferry (Original Mix)', genre: 'Organic House', key: 'Am', energy: 3, hashtags: '#warmup' }, bpm: 118, firstDownbeat: 0.21, parts: CALM, root: 0, minor: true, sound: SOFT, cover: '0x5b7c99', map: [0.08, 0.72, 2], cues: [0] },
  { file: 'Starters/Oskar Wende - Slow Lights (Extended Mix) 2025 [120 C Major].mp3', tag: { artist: 'Oskar Wende', title: 'Slow Lights (Extended Mix)', genre: 'Deep House', key: 'C', energy: 4, hashtags: '#warmup #sunset' }, bpm: 120, firstDownbeat: 0.05, parts: SHORT, root: 3, minor: false, sound: SOFT, cover: '0xa8703f', map: [0.16, 0.8, 2], cues: [0, 16] },
  { file: 'Starters/Grüße aus Zürich - Ålesund.mp3', tag: { artist: 'Grüße aus Zürich', title: 'Ålesund', genre: 'Melodic House', key: 'Em', energy: 5 }, bpm: 121.5, firstDownbeat: 0.33, parts: LONG, root: 7, minor: true, sound: { ...SOFT, hats: 0.6 }, cover: null, map: [0.2, 0.64, 2], cues: null },
  { file: 'Starters/Nova Lane - Paper Moons.mp3', tag: { artist: 'Nova Lane', title: 'Paper Moons', genre: 'House', key: 'Dm', energy: 5 }, bpm: 122, firstDownbeat: 0.12, parts: SHORT, root: 5, minor: true, sound: HOUSE, cover: '0x3f8f86', map: [0.5, 0.42, 0], cues: [0, 8], virtualDjBeats: 2 },
  { file: '2026-01/Club/Paper Moons - Nova Lane 2025 [122 7A].mp3', tag: { artist: 'Nova Lane', title: 'Paper Moons', genre: 'House', key: 'Dm', energy: 6 }, bpm: 122, firstDownbeat: 0.31, parts: LONG, root: 5, minor: true, sound: HOUSE, cover: '0x3f8f86', map: [0.53, 0.4, 0], cues: null },
  { file: '2026-01/Club/Juno Hale ft Amari Stone - Hold The Line (Extended Mix).mp3', tag: { artist: 'Juno Hale ft Amari Stone', title: 'Hold The Line (Extended Mix)', genre: 'House', key: '8A', energy: 6, hashtags: '#vocal', album: 'Hold The Line', label: 'Harbour Records', year: 2025, isrc: 'ZZTST2500001' }, bpm: 124, firstDownbeat: 0.02, parts: DOUBLE, root: 0, minor: true, sound: { ...HOUSE, vocal: 1 }, cover: '0xb5485d', map: [0.6, 0.3, 0], cues: [0, 8, 24] },
  { file: '2026-01/Club/Velvet Harbour - Say It Twice (Remix) 2026 [125 G Major].mp3', tag: { artist: 'Velvet Harbour', title: 'Say It Twice (Remix)', genre: 'Tech House', key: 'G', energy: 7, album: '@SHOPPOOL', remixer: 'Kassette 9' }, bpm: 125, firstDownbeat: 0.44, parts: LONG, root: 10, minor: false, sound: HOUSE, cover: '0xd0a03c', map: [0.66, 0.38, 0], cues: [] },
  { file: '2026-01/Club/The Night Bus Society, Orchestra Of Small Machines & Professor Kilowatt - We Never Really Wanted To Leave The Dance Floor (Before The Sun Came Up Over The Terrace Extended Remix).mp3', tag: { artist: 'The Night Bus Society, Orchestra Of Small Machines & Professor Kilowatt ft The Choir Of Nine Hundred Voices', title: 'We Never Really Wanted To Leave The Dance Floor (Before The Sun Came Up Over The Terrace Extended Remix)', genre: 'Tech House', key: 'Bm', energy: 7, hashtags: '#vocal #long_one' }, bpm: 126, firstDownbeat: 0.18, parts: DOUBLE, root: 2, minor: true, sound: HOUSE, cover: '0x6f58a8', map: [0.72, 0.27, 0], cues: [0] },
  { file: '2026-01/Club/Lantern Road - Glasshouse 2026 [126 E Minor].mp3', tag: { genre: 'House' }, bpm: 126, firstDownbeat: 0.09, parts: SHORT, root: 7, minor: true, sound: HOUSE, cover: null, map: [0.57, 0.22, 0], cues: null },
  { file: '2026-02/Club/Kassette 9 - Untergrund (Original Mix).mp3', tag: { artist: 'Kassette 9', title: 'Untergrund (Original Mix)', genre: 'Techno', key: 'F#m', energy: 8, hashtags: '#dark', album: 'Untergrund EP', label: 'Kellerraum', year: 2024 }, bpm: 130, firstDownbeat: 0.06, parts: LONG, root: 9, minor: true, sound: TECHNO, cover: '0x2f3640', map: [0.82, 0.78, 1], cues: [0, 16], virtualDjBeats: 0.1 },
  { file: '2026-02/Club/Ruta Prime - Iron Garden (Extended Mix).mp3', tag: { artist: 'Ruta Prime', title: 'Iron Garden (Extended Mix)', genre: 'Peak Time Techno', key: 'C#m', energy: 9, hashtags: '#dark #peak' }, bpm: 132, firstDownbeat: 0.27, parts: DOUBLE, root: 4, minor: true, sound: TECHNO, cover: '0x8c2f2f', map: [0.9, 0.7, 1], cues: [0, 8, 24], virtualDjBeats: 1 },
  { file: '2026-02/Club/Kassette 9 vs Ruta Prime - Signal Loss.mp3', tag: { artist: 'Kassette 9 vs Ruta Prime', title: 'Signal Loss', genre: 'Techno', key: 'Abm', energy: 9 }, bpm: 134, firstDownbeat: 0.15, parts: LONG, root: 11, minor: true, sound: TECHNO, cover: '0x3d6b4f', map: [0.86, 0.86, 1], cues: null },
  { file: '2026-02/Club/Solveig & The Tide - Last Train Home (Clean).mp3', tag: { artist: 'Solveig & The Tide', title: 'Last Train Home (Clean)', genre: 'Trance', key: 'F', energy: 8 }, bpm: 138, firstDownbeat: 0.36, parts: DOUBLE, root: 8, minor: false, sound: { bass: 0.8, hats: 0.8, chords: 1, vocal: 0.5 }, cover: '0x4a7fb5', map: [0.74, 0.55, 0], cues: [0] },
  { file: '2026-02/Club/Copper Finch - Rooftop Runner.mp3', tag: { artist: 'Copper Finch', title: 'Rooftop Runner', genre: 'Drum and Bass', key: 'Gm' }, bpm: 174, firstDownbeat: 0.08, parts: LONG, root: 10, minor: true, sound: { bass: 1, hats: 1, chords: 0.4, vocal: 0.2 }, cover: '0xc06a2b', map: [0.95, 0.5, 1], cues: null },
];
