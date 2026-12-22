import type { TrackId } from '../../core/types';

const ARTIST = 'musicky:artist';
const COVER = 'musicky:cover';

/** Shows the page of an artist, by any spelling of the name. */
export const openArtist = (name: string) => void dispatchEvent(new CustomEvent(ARTIST, { detail: name }));
/** Shows the picture of a track in its full size. */
export const openCover = (id: TrackId) => void dispatchEvent(new CustomEvent(COVER, { detail: id }));

function listen(event: string, handler: (detail: string) => void): () => void {
  const onEvent = (e: Event) => handler((e as CustomEvent<string>).detail);
  addEventListener(event, onEvent);
  return () => removeEventListener(event, onEvent);
}
export const onArtist = (handler: (name: string) => void) => listen(ARTIST, handler);
export const onCover = (handler: (id: TrackId) => void) => listen(COVER, handler);
