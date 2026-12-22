import type { Span } from '../draw/span';

/** Which seconds of the track are in the large picture. */
export interface Camera {
  /** Seconds in view. */
  length: number;
  playhead: number;
  plays: boolean;
  look:
    /** The playhead stays at its place in the picture. `slide` is the rest of the way back to there, in seconds. */
    | { is: 'follows'; slide: number }
    /** The person moved the picture. It stays, until the playhead jumps or leaves it, or until the sound starts. */
    | { is: 'stays'; from: number }
    /** The person holds something in the picture, so nothing moves it. */
    | { is: 'held'; from: number };
}

export type CameraEvent =
  /** `passed`: seconds since the last frame. Infinity when the person wants no motion. */
  | { type: 'playhead'; at: number; plays: boolean; passed: number }
  /** The person moved or zoomed the picture to these seconds. */
  | { type: 'moved'; span: Span }
  /** The person zoomed while the picture follows the sound: the playhead keeps its place. */
  | { type: 'zoomed'; length: number }
  | { type: 'back' | 'hold' | 'letGo' };

/** The place of the playhead in the picture. What comes next has two thirds of the space. */
const LEAD = 1 / 3;
/** Share of the way to the playhead that is left after one second. */
const SLIDE_LEFT = 0.0005;
/** The playhead moves by less than this between two frames. More is a jump. */
const JUMP = 1;

const fromOf = ({ look, playhead, length }: Camera) => (look.is === 'follows' ? playhead - length * LEAD + look.slide : look.from);

export const spanOf = (camera: Camera): Span => [fromOf(camera), fromOf(camera) + camera.length];

/** The picture goes softly to the playhead, but only while the track plays, and only a short way. */
function follow(camera: Camera, from: number): Camera {
  const way = from - (camera.playhead - camera.length * LEAD);
  return { ...camera, look: { is: 'follows', slide: camera.plays && Math.abs(way) < camera.length ? way : 0 } };
}

/** Pure. */
export function next(camera: Camera, event: CameraEvent): Camera {
  const { look, length, playhead } = camera;
  const [from, to] = spanOf(camera);
  switch (event.type) {
    case 'playhead': {
      const { at, plays, passed } = event;
      const now = { ...camera, playhead: at, plays };
      if (look.is === 'follows') return { ...now, look: { is: 'follows', slide: plays ? look.slide * SLIDE_LEFT ** passed : 0 } };
      if (look.is === 'held') return now;
      const jumps = at < playhead || at > playhead + JUMP;
      const leaves = playhead <= to && at > to;
      const starts = plays && !camera.plays;
      return jumps || leaves || starts ? follow(now, from) : now;
    }
    case 'moved':
      return { ...camera, length: event.span[1] - event.span[0], look: { is: look.is === 'held' ? 'held' : 'stays', from: event.span[0] } };
    case 'zoomed':
      return look.is === 'follows' ? { ...camera, length: event.length, look: { is: 'follows', slide: (look.slide * event.length) / length } } : camera;
    case 'back':
      return look.is === 'held' ? camera : follow(camera, from);
    case 'hold':
      return { ...camera, look: { is: 'held', from } };
    case 'letGo':
      return look.is === 'held' ? { ...camera, look: { is: 'stays', from } } : camera;
  }
}
