import { isDeepStrictEqual } from 'node:util';
import { bpmText } from '../core/bars';
import { compareGrids } from '../core/edits';
import { count } from '../core/session';
import type { HiddenTag, Section, Track, TrackChange } from '../core/types';
import { toHashtag, type TagPreview } from './mp3';
import type { SongNews } from './virtualdj';

/* What an export changes, in plain words. The words that matter most come first, because a line can be too short for all of them. */

/** The phase first, then the tags of the person. */
export const hashtagsOf = (phase: string, tags: string[]) => [...new Set([phase, ...tags].map((t) => t.trim()).filter(Boolean))];

export interface Mp3News {
  changed: TagPreview['changed'];
  /** The hidden tag in the file, and the new one. */
  old: HiddenTag | null;
  fresh: HiddenTag | undefined;
  hashtags: string[];
  /** The sections before the person changed them, in the bars of the present beat grid. */
  original: Section[];
  /** The person looked at the beat grid of the analysis and said that it is correct. */
  isGridKept: boolean;
}

export interface Facts {
  track: Pick<Track, 'id' | 'file' | 'duration'>;
  aside: boolean;
  /** Null when the track is blocked. */
  mp3: Mp3News | null;
  virtualDj: SongNews | undefined;
  /** How many cues the track gets. */
  cues: number;
  /** Reason that the track cannot be written, or null. */
  blocked: string | null;
}

export function describeTrack({ track: { id, file, duration }, aside, mp3, virtualDj, cues, blocked }: Facts): TrackChange {
  const words = {
    mp3: mp3 ? [...(mp3.changed.includes('hidden') ? hiddenWords(mp3) : []), ...(mp3.changed.includes('tags') ? [mp3.hashtags.map(toHashtag).join(' ') || 'old hashtags removed'] : [])] : [],
    virtualDj: virtualDj ? virtualDjWords(virtualDj, cues, duration) : [],
  };
  return {
    id,
    file,
    ...(aside && { aside: true }),
    ...words,
    ...(virtualDj?.gridStays && { gridStays: 'VirtualDJ has no steady beat grid for this song, so yours stays in Musicky.' }),
    blocked,
    upToDate: !blocked && !words.mp3.length && !words.virtualDj.length,
  };
}

/** A section counts one time, also when the person moved its start and changed its name. */
function countChanges(sections: Section[], original: Section[]): number {
  const isIn = (list: Section[]) => (s: Section) => list.some((o) => o.start === s.start && o.label === s.label);
  const [fresh, gone] = [sections.filter((s) => !isIn(original)(s)).length, original.filter((s) => !isIn(sections)(s)).length];
  return Math.max(fresh, gone);
}

function hiddenWords({ old, fresh, original, isGridKept, changed }: Mp3News): string[] {
  const now = fresh!;
  const isNew = (part: keyof HiddenTag) => !old || !isDeepStrictEqual(old[part], now[part]);
  const words: string[] = [];
  const byYou: string[] = [];
  if (isNew('grid') || old?.from.grid !== now.from.grid) {
    if (isGridKept) words.push('beat grid checked by you');
    else if (now.from.grid === 'person') byYou.push('beat grid');
    else if (now.from.grid === 'virtualdj') words.push('beat grid of VirtualDJ');
    else if (old && old.from.grid !== 'analysis') words.push('original beat grid');
  }
  if (isNew('sections')) {
    const changes = countChanges(now.sections, original);
    if (now.from.sections === 'person' && changes) byYou.push(count(changes, 'section'));
    else if (old?.from.sections === 'person') words.push('original sections');
  }
  if (byYou.length) words.unshift(`${byYou.join(' and ')} changed by you`);
  if (isNew('links') && (old || now.links.length)) words.push(now.links.length ? count(now.links.length, 'link') : 'links removed');
  if (!old) words.push('analysis');
  if (words.length) return words;
  // New hashtags name the phase and the tags already.
  const isSaid = changed.includes('tags') && (isNew('phase') || isNew('tags'));
  const quiet = [!isSaid && isNew('phase') && `phase ${now.phase}`, !isSaid && isNew('tags') && 'tags', isNew('group') && 'sound group'].filter((word) => word !== false);
  return isSaid || quiet.length ? quiet : ['new analysis'];
}

function virtualDjWords({ added, cues, place, grid }: SongNews, cueCount: number, duration: number): string[] {
  return [
    grid && `beat grid: ${gridWords(grid, duration)}`,
    place != null && `place ${place}`,
    cues && count(cueCount, 'new cue'),
    added && 'new in the collection',
  ].filter((word): word is string => Boolean(word));
}

const EARLIER = ['', '1 beat later', '2 beats later', '1 beat earlier'];

/** How the new beat grid is different from the old one. */
function gridWords({ old, fresh }: NonNullable<SongNews['grid']>, duration: number): string {
  const [from, to] = [old, fresh].map(({ period, phase }) => ({ bpm: 60 / period, period, firstDownbeat: phase, confidence: null }));
  const { tempo, offset, bar1 } = compareGrids(from, to, duration);
  const [was, now] = [from, to].map((grid) => bpmText({ grid } as Track));
  if (bar1 == null) return `${now} BPM, before ${was}`;
  const ms = Math.round(Math.abs(offset));
  const words = [bar1 > 0 && `bar 1 is ${EARLIER[bar1]}`, ms > 0 && `beats ${ms} ms ${offset > 0 ? 'later' : 'earlier'}`, Math.abs(tempo) >= 0.005 && `${to.bpm.toFixed(2)} BPM`].filter((word) => word !== false);
  return words.join(', ') || 'more exact';
}
