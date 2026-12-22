import type { Track, TrackId } from '../../../../core/types';
import { coverUrl } from '../../../api';
import { COLOR, DIM, GROUND, INK, prepare } from '../../../draw/strip';
import { watchGestures } from '../../../gestures';

/* The route over the evening: time goes to the right, and a stronger song is higher. On top of it, the energy line that the person wants. */

export interface EveningSong {
  track: Track;
  /** Its place between the calmest song (1) and the strongest one (10). */
  place: number;
  /** Seconds. */
  start: number;
  end: number;
  /** The person linked it with the next song. */
  isLinked: boolean;
}

export interface EveningContent {
  songs: EveningSong[];
  /** Seconds. A phase without songs has no place. */
  phases: { name: string; from: number; to: number }[];
  /** Seconds. */
  length: number;
  /** The energy goals, 1 to 10, at equal distances. Null: the line does not show. */
  line: number[] | null;
  focus: TrackId | null;
}

export interface EveningHandlers {
  onSong(id: TrackId): void;
  onPhase(name: string): void;
  /** For each step of a drag, and at the end with `isDone`. */
  onShape(line: number[], isDone: boolean): void;
}

export interface Evening {
  show(content: EveningContent): void;
  /** The song under this place, for a label. */
  songAt(x: number): EveningSong | null;
  dispose(): void;
}

const WISH = '#f0b43c';
const FAINT = '#2d2a24';
const LINE = '#413d34';
const MARGIN = 18;
const MOST_COVER = 34;
/** With less space, a song is a point. */
const LEAST_COVER = 16;
const HANDLE = 9;
/** The names of the phases are below the picture. */
const NAMES = 24;
const FONT = '14px "Sofia Sans Variable", sans-serif';

export const LOW = 1;
export const HIGH = 10;

export function createEvening(canvas: HTMLCanvasElement, { onSong, onPhase, onShape }: EveningHandlers): Evening {
  let content: EveningContent = { songs: [], phases: [], length: 0, line: null, focus: null };
  /** While the person drags, the line under the pointer is the newest one. */
  let held: { line: number[]; point: number } | null = null;
  let frame = 0;
  const covers = createCovers(() => soon());

  const soon = () => void (frame ||= requestAnimationFrame(paint));
  const x = (part: number) => MARGIN + part * (canvas.clientWidth - 2 * MARGIN);
  const height = () => canvas.clientHeight - NAMES - 2 * MARGIN;
  const y = (place: number) => MARGIN + (1 - (place - LOW) / (HIGH - LOW)) * height();
  const placeAt = (at: number) => Math.max(LOW, Math.min(HIGH, LOW + (1 - (at - MARGIN) / height()) * (HIGH - LOW)));
  const xAt = (seconds: number) => x(seconds / Math.max(1, content.length));
  const middle = (song: EveningSong) => xAt((song.start + song.end) / 2);

  function paint() {
    frame = 0;
    if (!canvas.clientWidth) return;
    const { g, width } = prepare(canvas);
    const line = held?.line ?? content.line;
    g.fillStyle = FAINT;
    for (const place of [LOW, (LOW + HIGH) / 2, HIGH]) g.fillRect(0, Math.round(y(place)), width, 1);
    paintPhases(g);
    if (line) paintWish(g, line);
    paintRoute(g);
    if (line) paintHandles(g, line);
  }

  function paintPhases(g: CanvasRenderingContext2D) {
    const top = canvas.clientHeight - NAMES;
    g.font = FONT;
    g.textBaseline = 'middle';
    for (const { name, from, to } of content.phases) {
      const [left, right] = [xAt(from), xAt(to)];
      g.fillStyle = LINE;
      g.fillRect(left, top, Math.max(1, right - left - 2), 2);
      g.fillStyle = DIM;
      const text = shorten(g, name, right - left - 8);
      if (text) g.fillText(text, left, top + 14);
    }
  }

  function paintRoute(g: CanvasRenderingContext2D) {
    const { songs, focus } = content;
    const size = Math.min(MOST_COVER, (canvas.clientWidth - 2 * MARGIN) / Math.max(1, songs.length) - 3);
    songs.slice(1).forEach((song, i) => {
      const before = songs[i];
      g.beginPath();
      g.moveTo(middle(before), y(before.place));
      g.lineTo(middle(song), y(song.place));
      g.setLineDash(before.isLinked ? [] : [4, 5]);
      g.lineWidth = before.isLinked ? 3 : 2;
      g.strokeStyle = before.isLinked ? INK : DIM;
      g.stroke();
    });
    g.setLineDash([]);
    const last = songs.find((song) => song.track.id === focus);
    for (const song of last ? [...songs.filter((s) => s !== last), last] : songs) {
      const [left, top] = [middle(song), y(song.place)];
      if (size < LEAST_COVER) {
        g.fillStyle = INK;
        g.beginPath();
        g.arc(left, top, song === last ? 7 : Math.max(2.5, Math.min(5, size / 2)), 0, 7);
        g.fill();
        continue;
      }
      const edge = song === last ? 3 : 1.5;
      g.fillStyle = song === last ? INK : GROUND;
      g.fillRect(left - size / 2 - edge, top - size / 2 - edge, size + 2 * edge, size + 2 * edge);
      covers.paint(g, song.track, left - size / 2, top - size / 2, size);
    }
  }

  const points = (line: number[]) => line.map((place, i) => ({ x: x(i / (line.length - 1)), y: y(place) }));

  function paintWish(g: CanvasRenderingContext2D, line: number[]) {
    g.beginPath();
    for (const p of points(line)) g.lineTo(p.x, p.y);
    g.lineTo(x(1), y(LOW));
    g.lineTo(x(0), y(LOW));
    g.fillStyle = `${WISH}1c`;
    g.fill();
    g.beginPath();
    for (const p of points(line)) g.lineTo(p.x, p.y);
    Object.assign(g, { strokeStyle: WISH, lineWidth: 2.5, lineJoin: 'round' });
    g.stroke();
  }

  function paintHandles(g: CanvasRenderingContext2D, line: number[]) {
    points(line).forEach((p, i) => {
      g.beginPath();
      g.arc(p.x, p.y, held?.point === i ? HANDLE + 3 : HANDLE, 0, 7);
      Object.assign(g, { fillStyle: WISH, strokeStyle: GROUND, lineWidth: 3 });
      g.stroke();
      g.fill();
    });
  }

  const songAt = (at: number) => content.songs.reduce<EveningSong | null>((best, song) => (!best || Math.abs(middle(song) - at) < Math.abs(middle(best) - at) ? song : best), null);

  const stop = watchGestures(canvas, {
    onChange() {},
    onTap(at) {
      const phase = at.y > canvas.clientHeight - NAMES && content.phases.find((p) => at.x < xAt(p.to));
      if (phase) return onPhase(phase.name);
      const song = songAt(at.x);
      if (song) onSong(song.track.id);
    },
    grab(at) {
      const { line } = content;
      if (!line) return null;
      // Each place of the picture belongs to the nearest point of the line, so a finger does not need to hit it.
      const all = points(line);
      const point = all.reduce((best, p, i) => (Math.abs(p.x - at.x) < Math.abs(all[best].x - at.x) ? i : best), 0);
      const offset = Math.abs(all[point].y - at.y) < 24 ? all[point].y - at.y : 0;
      return {
        atOnce: true,
        move(now) {
          const place = Math.round(placeAt(now.y + offset) * 10) / 10;
          if (held?.line[point] === place) return;
          held = { point, line: (held?.line ?? line).with(point, place) };
          soon();
          onShape(held.line, false);
        },
        drop(now) {
          const last = held?.line;
          held = null;
          // The new line is in the content before the next picture.
          if (last && now) {
            content = { ...content, line: last };
            onShape(last, true);
          }
          soon();
        },
      };
    },
  });
  const observer = new ResizeObserver(soon);
  observer.observe(canvas);

  return {
    show(next) {
      content = next;
      soon();
    },
    songAt,
    dispose() {
      stop();
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}

/** "Starter", or "Star…" when there is less space. Empty: there is no space. */
function shorten(g: CanvasRenderingContext2D, name: string, space: number): string {
  let text = name.charAt(0).toUpperCase() + name.slice(1);
  if (g.measureText(text).width <= space) return text;
  while (text.length > 1 && g.measureText(`${text}…`).width > space) text = text.slice(0, -1);
  return text.length > 1 ? `${text}…` : '';
}

/** Small covers for a canvas. A song without a cover, or with a cover that did not come yet, shows its sections. */
function createCovers(onLoad: () => void) {
  const images = new Map<string, HTMLImageElement | null>();
  return {
    paint(g: CanvasRenderingContext2D, track: Track, left: number, top: number, size: number) {
      const url = track.cover && coverUrl(track.id, MOST_COVER * devicePixelRatio, track.cover);
      if (url && !images.has(url)) {
        images.set(url, null);
        const image = new Image();
        image.src = url;
        image.decode().then(() => {
          images.set(url, image);
          onLoad();
        }, () => undefined);
      }
      const image = url && images.get(url);
      if (image) return g.drawImage(image, left, top, size, size);
      g.fillStyle = FAINT;
      g.fillRect(left, top, size, size);
      for (const s of track.sections) {
        const height = s.energy * 0.07 * size;
        g.fillStyle = COLOR[s.label];
        g.fillRect(left + (s.start / track.bars) * size, top + size - height, ((s.end - s.start) / track.bars) * size, height);
      }
    },
  };
}
