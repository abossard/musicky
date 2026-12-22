import type { TrackId } from '../../../../core/types';
import { coverUrl } from '../../../api';
import { COLOR, GROUND, INK } from '../../../draw/strip';
import type { RiverSong } from './content';

/*
 * Prepared pictures of the songs, one time for each song. In each frame, the painter only copies them, so 120 songs are fast.
 * The cover gets its size from the painter. Words keep their size, so they are always sharp.
 */

type Bitmap = CanvasImageSource & { width: number; height: number };
interface Words {
  bitmap: Bitmap;
  /** In CSS pixels. */
  width: number;
}

export interface Pictures {
  /** The cover as a square, or the sections when the song has no cover. */
  cover(song: RiverSong): Bitmap;
  /** Key and tempo, or only the key when there is less space than that. Null: there is no space. */
  foot(song: RiverSong, width: number): Words | null;
  /** Copy the title to the picture. It is not wider than `width`. */
  title(g: CanvasRenderingContext2D, song: RiverSong, middle: number, top: number, width: number): void;
  dispose(): void;
}

export const FOOT = 17;
export const TITLE = 18;
/** The covers are sharp up to this size. */
const COVER = 112;
const MOST_TITLE = 220;
const BODY = '"Sofia Sans Variable", sans-serif';
const PAD = 3;

interface Prepared {
  song: RiverSong;
  cover?: Bitmap;
  foot?: { both: Words; key: Words };
  title?: Words & { ends: number[] };
}

/** `onChange` runs when a cover or the font is there, so the picture must be drawn again. */
export function createPictures(onChange: () => void): Pictures {
  const density = Math.min(3, devicePixelRatio || 1);
  const prepared = new Map<TrackId, Prepared>();
  /** Null while the cover loads, and 'none' when it does not come. */
  const images = new Map<string, HTMLImageElement | null | 'none'>();
  let open = true;
  let dots: Words | null = null;

  void Promise.all([600, 700, 800].map((weight) => document.fonts.load(`${weight} 14px ${BODY}`))).then(() => {
    for (const p of prepared.values()) p.foot = p.title = undefined;
    dots = null;
    if (open) onChange();
  });

  function bitmap(width: number, height: number, draw: (g: OffscreenCanvasRenderingContext2D) => void): Bitmap {
    const canvas = new OffscreenCanvas(Math.ceil(width * density), Math.ceil(height * density));
    const g = canvas.getContext('2d')!;
    g.scale(density, density);
    draw(g);
    return canvas.transferToImageBitmap();
  }

  const ruler = new OffscreenCanvas(1, 1).getContext('2d')!;
  /** The parts of a line with their fonts and colours, one after the other. */
  function words(height: number, parts: { text: string; weight: number; colour: string; before?: number }[], halo = false): Words {
    const width = parts.reduce((sum, p) => {
      ruler.font = `${p.weight} 14px ${BODY}`;
      return sum + (p.before ?? 0) + ruler.measureText(p.text).width;
    }, 2 * PAD);
    const drawn = bitmap(width, height, (g) => {
      let x = PAD;
      for (const p of parts) {
        g.font = `${p.weight} 14px ${BODY}`;
        x += p.before ?? 0;
        if (halo) {
          Object.assign(g, { lineWidth: 4, lineJoin: 'round', strokeStyle: GROUND, globalAlpha: 0.8 });
          g.strokeText(p.text, x, height - 5);
          g.globalAlpha = 1;
        }
        g.fillStyle = p.colour;
        g.fillText(p.text, x, height - 5);
        x += g.measureText(p.text).width;
      }
    });
    return { bitmap: drawn, width };
  }

  function image(song: RiverSong): HTMLImageElement | null {
    if (!song.cover) return null;
    const url = coverUrl(song.id, 192, song.cover);
    const known = images.get(url);
    if (known !== undefined) return known === 'none' ? null : known;
    images.set(url, null);
    const img = new Image();
    img.src = url;
    const finish = (result: HTMLImageElement | 'none') => {
      images.set(url, result);
      const p = prepared.get(song.id);
      if (p) p.cover = undefined;
      if (open) onChange();
    };
    img.decode().then(() => finish(img), () => finish('none'));
    return null;
  }
  const isLoading = (song: RiverSong) => !!song.cover && images.get(coverUrl(song.id, 192, song.cover)) === null;

  const drawCover = (song: RiverSong) =>
    bitmap(COVER, COVER, (g) => {
      const img = image(song);
      g.beginPath();
      g.roundRect(0, 0, COVER, COVER, [11, 11, 0, 0]);
      g.clip();
      g.fillStyle = '#2d2a24';
      g.fillRect(0, 0, COVER, COVER);
      g.imageSmoothingQuality = 'high';
      if (img) return g.drawImage(img, 0, 0, COVER, COVER);
      if (isLoading(song)) return;
      const bars = song.sections.at(-1)?.end ?? 1;
      for (const s of song.sections) {
        g.fillStyle = COLOR[s.label];
        const height = s.energy * 0.07 * COVER;
        g.fillRect((s.start / bars) * COVER, COVER - height, ((s.end - s.start) / bars) * COVER + 0.5, height);
      }
    });

  function of(song: RiverSong): Prepared {
    const known = prepared.get(song.id);
    if (known?.song === song) return known;
    const same = known && known.song.title === song.title && known.song.key === song.key && known.song.tempo === song.tempo && known.song.cover === song.cover;
    const next = same ? { ...known, song } : { song };
    prepared.set(song.id, next);
    return next;
  }

  return {
    cover(song) {
      const p = of(song);
      return (p.cover ??= drawCover(song));
    },
    foot(song, width) {
      const p = of(song);
      const key = { text: song.key ?? '?', weight: 800, colour: GROUND };
      p.foot ??= { key: words(FOOT, [key]), both: words(FOOT, [key, { text: song.tempo, weight: 600, colour: GROUND, before: 3 }]) };
      const fits = (words: Words) => words.width - 2 * PAD <= width - 2;
      return fits(p.foot.both) ? p.foot.both : fits(p.foot.key) ? p.foot.key : null;
    },
    title(g, song, middle, top, width) {
      const p = of(song);
      if (!p.title) {
        ruler.font = `600 14px ${BODY}`;
        const ends = Array.from({ length: song.title.length + 1 }, (_, i) => ruler.measureText(song.title.slice(0, i)).width);
        const last = ends.findLastIndex((end) => end <= MOST_TITLE);
        p.title = { ...words(TITLE, [{ text: song.title.slice(0, last), weight: 600, colour: INK }], true), ends: ends.slice(0, last + 1) };
      }
      const { bitmap: drawn, width: full, ends } = p.title;
      const snap = (value: number) => Math.round(value * density) / density;
      if (full <= width && ends.length > song.title.length) return void g.drawImage(drawn, snap(middle - full / 2), snap(top), drawn.width / density, TITLE);
      dots ??= words(TITLE, [{ text: '…', weight: 600, colour: INK }], true);
      const room = width - dots.width - PAD;
      let end = ends.findLastIndex((e) => e <= room);
      while (end > 0 && song.title[end - 1] === ' ') end--;
      const part = ends[Math.max(0, end)] + PAD;
      const left = snap(middle - (part + dots.width - PAD) / 2);
      g.drawImage(drawn, 0, 0, part * density, drawn.height, left, snap(top), part, TITLE);
      g.drawImage(dots.bitmap, left + part - PAD, snap(top), dots.bitmap.width / density, TITLE);
    },
    dispose() {
      open = false;
      prepared.clear();
    },
  };
}
