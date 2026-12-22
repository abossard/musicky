import type { TrackId } from '../../../../core/types';
import type { Content } from './content';

/** Where the person looks. A way is a song and the song that can come after it, with or without a link. */
export type Focus = { is: 'all' } | { is: 'song'; song: TrackId } | { is: 'way'; from: TrackId; to: TrackId };

export type FocusEvent =
  | { type: 'song'; song: TrackId }
  | { type: 'way'; from: TrackId; to: TrackId }
  /** Go along the links: on into the next song, or back to the song before. */
  | { type: 'on' }
  | { type: 'back' }
  /** Choose between the ways out: 1 is the next one, -1 is the one before. */
  | { type: 'turn'; by: 1 | -1 }
  | { type: 'dead end'; by: 1 | -1 }
  /** One step out: from a way to its song, from a song to all. */
  | { type: 'less' }
  | { type: 'all' };

export const ALL: Focus = { is: 'all' };
export const songIn = (focus: Focus): TrackId | null => (focus.is === 'song' ? focus.song : focus.is === 'way' ? focus.from : null);

/** Pure. An event that does not fit gives back the same focus. `ways` are the songs that can come after the song in focus, the best first. */
export function nextFocus(focus: Focus, event: FocusEvent, { songs, lines }: Pick<Content, 'songs' | 'lines'>, ways: TrackId[]): Focus {
  const present = songIn(focus);
  const onSong = (song: TrackId | undefined): Focus => (song == null ? focus : { is: 'song', song });
  switch (event.type) {
    case 'song':
      // A tap on a way out hears the change. A second tap goes on into that song.
      if (present && present !== event.song && ways.includes(event.song) && !(focus.is === 'way' && focus.to === event.song)) return { is: 'way', from: present, to: event.song };
      return songs.some((s) => s.id === event.song) ? onSong(event.song) : focus;
    case 'way':
      return { is: 'way', from: event.from, to: event.to };
    case 'on': {
      if (focus.is === 'all') return onSong((songs.find((s) => s.onRoute) ?? songs[0])?.id);
      const to = focus.is === 'way' ? focus.to : neighbour(lines, focus.song, 'from', 'to');
      return songs.some((s) => s.id === to) ? onSong(to) : focus;
    }
    case 'back':
      return focus.is === 'way' ? onSong(focus.from) : focus.is === 'song' ? onSong(neighbour(lines, focus.song, 'to', 'from')) : focus;
    case 'turn': {
      if (!present || !ways.length) return focus;
      const at = focus.is === 'way' ? ways.indexOf(focus.to) : -1;
      const next = at < 0 ? (event.by > 0 ? 0 : ways.length - 1) : (at + event.by + ways.length) % ways.length;
      return { is: 'way', from: present, to: ways[next] };
    }
    case 'dead end': {
      const ends = songs.filter((s) => s.isDeadEnd).map((s) => s.id);
      const at = ends.indexOf(present ?? '');
      return onSong(ends[at < 0 ? (event.by > 0 ? 0 : ends.length - 1) : (at + event.by + ends.length) % ends.length]);
    }
    case 'less':
      return focus.is === 'way' ? onSong(focus.from) : ALL;
    case 'all':
      return ALL;
  }
}

/** The song at the other end of a line: along the route, else along the best link. The best links are first. */
function neighbour(lines: Content['lines'], song: TrackId, here: 'from' | 'to', there: 'from' | 'to'): TrackId | undefined {
  const mine = lines.filter((l) => l[here] === song);
  return (mine.find((l) => l.step != null) ?? mine[0])?.[there];
}
