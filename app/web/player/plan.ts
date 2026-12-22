import { barLength, barTime, highlightBar, sectionAt } from '../../core/bars';
import { AROUND, changeBetween, type Change, type Wanted } from '../../core/change';
import type { Track } from '../../core/types';

/** One excerpt of a track on the timeline of a mix. All values are in seconds. */
export interface Part {
  track: Track;
  /** The excerpt in the file. */
  from: number;
  to: number;
  /** Its start on the timeline. */
  at: number;
  /** 1.02 plays the excerpt 2% faster. The pitch does not change. */
  rate: number;
  fadeIn: number;
  fadeOut: number;
  /** Where on the timeline its bass comes in or goes out. Null: with the rest of the sound. */
  bassIn: number | null;
  bassOut: number | null;
}

const WHOLE = { at: 0, rate: 1, fadeIn: 0, fadeOut: 0, bassIn: null, bassOut: null };

export const endOf = (part: Part) => part.at + (part.to - part.from) / part.rate;

/** On the timeline, the time when this part becomes the one that the person follows. */
export const takesOver = (part: Part) => part.at + part.fadeIn / 2;

export const positionIn = (part: Part, time: number) => Math.min(part.to, part.from + Math.max(0, time - part.at) * part.rate);

/** Where a track starts without other wishes: 4 bars before its highlight. */
export const startOf = (track: Track) => Math.max(0, barTime(track.grid, Math.max(0, highlightBar(track) - 4)));

/**
 * The drop of a track for 8 bars, after one bar of lead. The lead overlaps the last bar of the part before,
 * and the drop falls exactly on the end of that part. So the drops follow each other on the beat, at any tempo.
 */
export function dropPart(track: Track, previous: Part | null): Part {
  const bar = barLength(track.grid);
  const first = highlightBar(track);
  const drop = barTime(track.grid, first);
  const to = barTime(track.grid, Math.min(track.bars, first + 8));
  const lead = Math.min(drop, previous?.fadeOut ?? bar);
  const hit = previous ? endOf(previous) : lead;
  return { ...WHOLE, track, from: drop - lead, to, at: hit - lead, fadeIn: previous ? lead : 0, fadeOut: Math.min(bar, to - drop) };
}

/** How `from` goes into `to`, on the bars that `changeBetween` gives for this link. Both parts have the tempo of `from`, and their downbeats are at the same time. */
export function transitionParts(from: Track, to: Track, link?: Wanted | null): [Part, Part] {
  const bar = barLength(from.grid);
  const { out, in: start, bars, fold } = changeBetween(from, to, link);
  const lead = Math.min(AROUND, out);
  const after = Math.min(AROUND, (to.bars - start) / fold - bars);
  const swap = (lead + bars / 2) * bar;
  return [
    { ...WHOLE, track: from, from: barTime(from.grid, out - lead), to: barTime(from.grid, out + bars), fadeOut: bars * bar, bassOut: swap },
    {
      ...WHOLE,
      track: to,
      from: barTime(to.grid, start),
      to: barTime(to.grid, start + (bars + after) * fold),
      at: lead * bar,
      rate: (to.grid.period * fold) / from.grid.period,
      fadeIn: bars * bar,
      fadeOut: bar,
      bassIn: swap,
    },
  ].map(insideFile) as [Part, Part];
}

/** Two pieces of the same song join with a crossfade of this length, in seconds. */
export const SEAM = 0.01;
/** After a change, the second song goes back to its own tempo by this part for each phrase. Nobody hears such a small step. */
const TEMPO_STEP = 0.01;
const PHRASE = 8;

/** Where a song goes on in the live mode. It has a new place after each phrase. */
export interface LivePlace {
  track: Track;
  bar: number;
  /** Seconds on the timeline. */
  at: number;
  rate: number;
}

/** The next song in the live mode, and where the change to it is. */
export interface LiveWay {
  into: Track;
  change: Change;
}

/** What plays from this place on: the rest of the phrase, or the change when it starts here. `next` is null at the end of the last song. */
export function livePieces({ track, bar, at, rate }: LivePlace, way: LiveWay | null): { parts: Part[]; next: LivePlace | null } {
  const length = barLength(track.grid) / rate;
  const piece = (song: Track, from: number, to: number, speed: number): Part =>
    insideFile({ ...WHOLE, track: song, from: barTime(song.grid, from), to: Math.min(song.duration, barTime(song.grid, to) + SEAM * speed), at, rate: speed, fadeIn: SEAM, fadeOut: SEAM });
  if (way && way.change.out <= bar) {
    const { into, change } = way;
    const speed = ((into.grid.period * change.fold) / track.grid.period) * rate;
    const [fade, swap] = [change.bars * length, at + (change.bars / 2) * length];
    const inside = change.in + change.bars * change.fold;
    return {
      parts: [
        // The browser allows only one ramp at a time, so there is a moment between the fade and the seam.
        { ...piece(track, bar, bar + change.bars, rate), fadeOut: fade - SEAM, bassOut: swap },
        { ...piece(into, change.in, inside, speed), fadeIn: fade - SEAM, bassIn: swap },
      ],
      next: { track: into, bar: inside, at: at + fade, rate: speed },
    };
  }
  const start = sectionAt(track.sections, bar)?.start ?? 0;
  const phrase = bar + PHRASE - ((((bar - start) % PHRASE) + PHRASE) % PHRASE);
  const end = Math.min(track.bars, way?.change.out ?? Infinity, phrase);
  if (end <= bar) return { parts: [], next: null };
  const slower = Math.abs(rate - 1) <= TEMPO_STEP ? 1 : rate - Math.sign(rate - 1) * TEMPO_STEP;
  return { parts: [piece(track, bar, end, rate)], next: end < track.bars ? { track, bar: end, at: at + (end - bar) * length, rate: slower } : null };
}

/** Some grids start a moment before the file. The part then starts later by the same time. */
const insideFile = (part: Part): Part => (part.from >= 0 ? part : { ...part, from: 0, at: part.at - part.from / part.rate });
