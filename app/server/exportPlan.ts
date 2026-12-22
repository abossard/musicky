import { count } from '../core/session';
import type { HiddenTag, Section, Track, TrackChange } from '../core/types';
import { toHashtag, type Mp3Change } from './mp3';
import type { VirtualDjChange } from './virtualdj';

/** The parts of final/<id>.json that the hidden tag needs and the library does not keep. */
export interface FinalAnalysis {
  analyzer?: string;
  events: { kind: string; bar: number; time: number }[];
  bars: { energy: number[]; ramp: number[] };
}

export interface PlaceInSet {
  phase: string;
  /** Name of the sound group. */
  group: string | null;
}

export function hiddenTag(track: Track, final: FinalAnalysis, { phase, group }: PlaceInSet, written: string): HiddenTag {
  return {
    musicky: 1,
    id: track.id,
    analyzer: final.analyzer ?? null,
    written,
    grid: track.grid,
    key: track.key,
    energy: track.energy,
    sections: track.sections.map(({ label, start, end, energy, confidence, nominal }): Section => ({ label, start, end, energy, confidence, nominal })),
    events: final.events.map(({ kind, bar, time }) => ({ kind, bar, time })),
    bars: { energy: final.bars.energy, ramp: final.bars.ramp },
    phase: phase || null,
    group,
    tags: track.tags.filter((t) => t !== phase),
  };
}

/** The phase first, then the tags of the person. */
export const hashtagsOf = (phase: string, tags: string[]) => [...new Set([phase, ...tags].map((t) => t.trim()).filter(Boolean))];

export interface Mp3Facts {
  id: string;
  file: string;
  changed: (keyof Mp3Change)[];
  hashtags: string[];
  /** Reason that the MP3 file cannot be written, or null. */
  blocked: string | null;
}

/** What changes for the track in VirtualDJ. `number` is its place in the list. */
export type VirtualDjFacts = VirtualDjChange['songs'][number] & { cueCount: number; number: number };

export function describeTrack({ id, file, changed, hashtags, blocked }: Mp3Facts, { added, cues, place, cueCount, number }: VirtualDjFacts): TrackChange {
  const many = hashtags.length > 1;
  const mp3 = [
    changed.includes('hidden') && 'analysis in the hidden tag',
    changed.includes('tags') && (hashtags.length ? `${many ? 'hashtags' : 'hashtag'} ${hashtags.map(toHashtag).join(' ')}` : 'old hashtags removed'),
  ].filter((word) => word !== false);
  const virtualDj = [
    added && 'added to the collection',
    cues && `${count(cueCount, 'section cue')} added`,
    place && `place ${number} in the list`,
  ].filter((word) => word !== false);
  return { id, file, mp3, virtualDj, blocked, upToDate: !blocked && !mp3.length && !virtualDj.length };
}
