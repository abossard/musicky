import type { Made } from './analysisFiles';
import { timeOf } from './analysisFiles';
import { duration } from './synth';

const MARKS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escape = (text: string) => text.replace(/[&<>"']/g, (mark) => MARKS[mark]);
const element = (name: string, attributes: Record<string, string | number | undefined>) =>
  `<${name}${Object.entries(attributes).filter(([, value]) => value != null).map(([key, value]) => ` ${key}="${escape(String(value))}"`).join('')}`;

const CUE_COLORS = [4291559424, 4291594240, 4278190284];
const SECONDS = 1766000000;

function songElement({ song, path }: Made, bytes: number): string[] {
  const { artist, title, genre, key, hashtags, energy } = song.tag;
  const beat = (60 / song.bpm).toFixed(6);
  const phase = (song.firstDownbeat + ((song.virtualDjBeats ?? 0) * 60) / song.bpm).toFixed(6);
  const cues = song.cues!.map((bar, i) => element('Poi', { Name: `Cue ${i + 1}`, Pos: timeOf(song, bar), Num: i + 1, Color: CUE_COLORS[i], Type: 'cue' }));
  const comment = [energy, hashtags].filter(Boolean).join(' - ');
  return [
    ` ${element('Song', { FilePath: path, FileSize: bytes, Flag: 33554432 })}>`,
    `  ${element('Tags', { Author: artist, Title: title, Genre: genre, Year: 2026, Bpm: beat, Key: key, Flag: 1 })} />`,
    `  ${element('Infos', { SongLength: duration(song).toFixed(6), LastModified: SECONDS, FirstSeen: SECONDS, Bitrate: 128, Cover: song.cover ? 1 : undefined })} />`,
    ...(comment ? [`  <Comment>${escape(comment)}</Comment>`] : []),
    `  ${element('Scan', { Version: 801, Bpm: beat, Phase: phase, Volume: '1.118985', Key: key, Flag: 32768 })} />`,
    ...cues.map((cue) => `  ${cue} />`),
    `  ${element('Poi', { Pos: phase, Type: 'beatgrid' })} />`,
    `  ${element('Poi', { Pos: '0.05', Type: 'automix', Point: 'realStart' })} />`,
    `  ${element('Poi', { Pos: (duration(song) - 0.5).toFixed(6), Type: 'automix', Point: 'realEnd' })} />`,
    ' </Song>',
  ];
}

const SAMPLE = [
  ' <Song FilePath="/Applications/VirtualDJ/Sampler/Siren.vdjsample" FileSize="331329">',
  '  <Tags Bpm="0.542857" Flag="1" />',
  '  <Infos SongLength="17.371429" LastModified="1711814009" FirstSeen="1711814009" Bitrate="153" Cover="1" />',
  '  <Poi Type="beatgrid" />',
  ' </Song>',
];

const lines = (all: string[]) => all.map((line) => `${line}\r\n`).join('');

export function databaseXml(all: Made[], bytes: (made: Made) => number): string {
  const songs = all.filter(({ song }) => song.cues).flatMap((made) => songElement(made, bytes(made)));
  return lines(['<?xml version="1.0" encoding="UTF-8"?>', '<VirtualDJ_Database Version="2023">', ...SAMPLE, ...songs, '</VirtualDJ_Database>']);
}

export function listXml(all: Made[], bytes: (made: Made) => number): string {
  const songs = all.map((made, idx) => {
    const { artist, title, key } = made.song.tag;
    return `\t${element('song', { path: made.path, size: bytes(made), songlength: duration(made.song).toFixed(1), bpm: made.song.bpm.toFixed(3), key, artist, title, idx })} />`;
  });
  return lines(['<?xml version="1.0" encoding="UTF-8"?>', '<VirtualFolder noDuplicates="no">', ...songs, '</VirtualFolder>']);
}
