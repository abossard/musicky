import { isDeepStrictEqual } from 'node:util';
import { compareGrids, differenceWords } from '../core/gridDifference';
import { said, type Said } from '../core/said';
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
  blocked: Said | string | null;
}

export function describeTrack({ track: { id, file, duration }, aside, mp3, virtualDj, cues, blocked }: Facts): TrackChange {
  const words = {
    mp3: mp3 ? [...(mp3.changed.includes('hidden') ? hiddenWords(mp3) : []), ...(mp3.changed.includes('tags') ? [mp3.hashtags.map(toHashtag).join(' ') || said('server_hashtags_removed')] : [])] : [],
    virtualDj: virtualDj ? virtualDjWords(virtualDj, cues, duration) : [],
  };
  return {
    id,
    file,
    ...(aside && { aside: true }),
    ...words,
    ...(virtualDj?.gridStays && { gridStays: said('server_grid_stays') }),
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

function hiddenWords({ old, fresh, original, isGridKept, changed }: Mp3News): Said[] {
  const now = fresh!;
  const isNew = (part: keyof HiddenTag) => !old || !isDeepStrictEqual(old[part], now[part]);
  const words: Said[] = [];
  let isGridEdited = false;
  let edited = 0;
  if (isNew('grid') || old?.from.grid !== now.from.grid) {
    if (isGridKept) words.push(said('server_grid_confirmed'));
    else if (now.from.grid === 'person') isGridEdited = true;
    else if (now.from.grid === 'virtualdj') words.push(said('server_grid_from_virtualdj'));
    else if (old && old.from.grid !== 'analysis') words.push(said('server_grid_original'));
  }
  if (isNew('sections')) {
    edited = countChanges(now.sections, original);
    const checked = now.sections.filter((s) => s.by).length;
    if (!edited && checked) words.push(checked === now.sections.length ? said('server_sections_all_confirmed') : said('server_sections_confirmed', { count: checked }));
    else if (!edited && old?.from.sections === 'person') words.push(said('server_sections_original'));
  }
  if (isGridEdited) words.unshift(edited ? said('server_grid_and_sections_edited', { count: edited }) : said('server_grid_edited'));
  else if (edited) words.unshift(said('server_sections_edited', { count: edited }));
  if (isNew('links') && (old || now.links.length)) words.push(now.links.length ? said('server_links', { count: now.links.length }) : said('server_links_removed'));
  if (!old) words.push(said('server_analysis'));
  if (words.length) return words;
  // New hashtags name the phase and the tags already.
  const isShown = changed.includes('tags') && (isNew('phase') || isNew('tags'));
  const quiet = [!isShown && isNew('phase') && said('server_phase', { phase: now.phase ?? '' }), !isShown && isNew('tags') && said('server_tags')].filter((word) => word !== false);
  return isShown || quiet.length ? quiet : [said('server_new_analysis')];
}

function virtualDjWords({ added, cues, place, grid }: SongNews, cueCount: number, duration: number): Said[] {
  return [
    grid && said('server_grid_change', { change: gridWords(grid, duration) }),
    place != null && said('server_position', { position: place }),
    cues && said('server_new_cues', { count: cueCount }),
    added && said('server_new_in_collection'),
  ].filter((word): word is Said => Boolean(word));
}

/** How the new beat grid is different from the old one. */
function gridWords({ old, fresh }: NonNullable<SongNews['grid']>, duration: number): Said {
  const [from, to] = [old, fresh].map(({ period, phase }) => ({ bpm: 60 / period, period, firstDownbeat: phase, confidence: null }));
  return compareGrids(from, to, duration).same ? said('server_grid_more_exact') : differenceWords(from, to, duration);
}
