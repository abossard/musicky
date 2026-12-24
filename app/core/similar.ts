import { tempoChange } from './fit';
import { said, type Said } from './said';
import { identityOf } from './songs';
import type { Track, TrackId } from './types';

/* Which songs sound alike. The numbers are the `sounds` of the sound map, see soundmap.py. */

export type Sounds = Record<TrackId, number[]>;

/** The stem levels are the last five numbers, in this order: kick, bass, hats, voice, melody. */
const STEMS = [
  { at: 36, alike: said('core_same_kick'), more: said('core_stronger_kick'), less: said('core_weaker_kick') },
  { at: 37, alike: said('core_same_bass'), more: said('core_more_bass'), less: said('core_less_bass') },
  { at: 38, alike: said('core_same_hats'), more: said('core_more_hats'), less: said('core_fewer_hats') },
  { at: 39, alike: said('core_same_vocals'), more: said('core_more_vocals'), less: said('core_less_vocals') },
  { at: 40, alike: said('core_same_melody'), more: said('core_more_melody'), less: said('core_less_melody') },
];

/*
 * The limits come from 931 songs. The tone of the loud bars is the root mean square of its 12 numbers. Of each song and one of
 * its 10 nearest songs, one tenth differs by less than 18 and three quarters differ by less than 30. Half of all pairs differ
 * by more than 45. One stem level differs by 9 or less in one quarter of the near pairs, and by 42 or more in half of all pairs.
 */
const SAME_TONE = 18;
const CLOSE_TONE = 30;
const OTHER_TONE = 45;
const SAME_STEM = 9;
const OTHER_STEM = 42;

/** A group has songs within this distance of its middle song. A random pair of songs is nearer than this in less than one case of ten. */
const GROUP_REACH = 130;
const GROUP_LEAST = 5;
const GROUP_MOST = 12;

/** The square of the distance. It stops above `limit`. */
function apart(a: number[], b: number[], limit = Infinity): number {
  let sum = 0;
  for (let i = 0; i < a.length && sum <= limit; i++) sum += (a[i] - b[i]) * (a[i] - b[i]);
  return sum;
}

/** At most four: what is most alike, then the clearest difference, then tempo and key. */
function reasonsOf(near: Track, track: Track, a: number[], b: number[]): Said[] {
  let squares = 0;
  for (let i = 0; i < 12; i++) squares += (a[i] - b[i]) * (a[i] - b[i]);
  const tone = Math.sqrt(squares / 12);
  const stems = STEMS.map((stem) => ({ ...stem, step: b[stem.at] - a[stem.at] })).sort((x, y) => Math.abs(x.step) - Math.abs(y.step));
  const alike = stems.filter((s) => Math.abs(s.step) <= SAME_STEM).map((s) => s.alike);
  if (tone <= CLOSE_TONE) alike.unshift(tone <= SAME_TONE ? said('core_same_timbre') : said('core_similar_timbre'));
  const most = stems[stems.length - 1];
  const stemDiffers = Math.abs(most.step) >= OTHER_STEM;
  const difference = tone >= OTHER_TONE && tone / OTHER_TONE >= Math.abs(most.step) / OTHER_STEM ? said('core_different_timbre')
    : stemDiffers ? (most.step > 0 ? most.more : most.less) : null;
  const faster = Math.round((near.grid.bpm * tempoChange(near.grid.bpm, track.grid.bpm)) / 100);
  const tempo = faster > 0 ? said('core_bpm_faster', { bpm: faster }) : faster ? said('core_bpm_slower', { bpm: -faster }) : said('core_same_tempo');
  const key = near.key && track.key ? (near.key === track.key ? said('core_same_key') : said('core_key_to_key', { from: near.key, to: track.key })) : null;
  return [...alike.slice(0, 2), difference, tempo, key].filter((text) => text != null).slice(0, 4);
}

/** The songs that sound like one of the start songs, the nearest first. */
export function similarTo(starts: Track[], among: Track[], sounds: Sounds): { track: Track; near: Track; reasons: Said[] }[] {
  const from = starts.filter((t) => sounds[t.id]);
  if (!from.length) return [];
  const used = new Set(starts.map((t) => t.id));
  const found = among.filter((t) => sounds[t.id] && !used.has(t.id)).map((track) => {
    let near = from[0];
    let distance = Infinity;
    for (const start of from) {
      const d = apart(sounds[start.id], sounds[track.id], distance);
      if (d < distance) [near, distance] = [start, d];
    }
    return { track, near, distance };
  });
  return found.sort((a, b) => a.distance - b.distance).map(({ track, near }) => ({ track, near, reasons: reasonsOf(near, track, sounds[near.id], sounds[track.id]) }));
}

/** Songs that sound alike and that are not in `seen`: the tightest place among them, without copies of a file. */
export function suggestGroup(among: Track[], sounds: Sounds, seen: ReadonlySet<TrackId>): Track[] {
  const free = among.filter((t) => sounds[t.id] && !seen.has(t.id)).map((track) => ({ track, sound: sounds[track.id], identity: identityOf(track) }));
  const reach = GROUP_REACH * GROUP_REACH;
  let best: Track[] = [];
  let tightest = Infinity;
  for (const middle of free) {
    const near: { track: Track; identity: string; distance: number }[] = [];
    for (const other of free) {
      const distance = apart(middle.sound, other.sound, reach);
      if (distance <= reach && other.identity !== middle.identity) near.push({ track: other.track, identity: other.identity, distance });
    }
    if (near.length < GROUP_LEAST - 1) continue;
    const taken = new Set<string>();
    const group = near.sort((a, b) => a.distance - b.distance).filter(({ identity }) => taken.size < GROUP_MOST - 1 && !taken.has(identity) && taken.add(identity));
    if (group.length < GROUP_LEAST - 1) continue;
    // The place is as tight as the smallest group that counts.
    const size = group[GROUP_LEAST - 2].distance;
    if (size >= tightest) continue;
    tightest = size;
    best = [middle.track, ...group.map((g) => g.track)];
  }
  return best;
}
