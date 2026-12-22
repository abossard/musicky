import { curveBetween, toScreen, type Camera, type Curve } from './camera';
import type { Content } from './content';
import type { Layout, Place } from './layout';
import type { TrackId } from '../../../../core/types';

/*
 * The water under the songs: each link makes the river wider, so the person sees where many ways are and where the river is thin.
 * It is drawn one time for each new layout, in a small size. In a gesture, the painter only moves and scales this picture.
 */

const COLOUR = { bank: '#1b2226', water: '#222e35', deep: '#6fa3bd' };
const WIDE = { bank: 104, water: 60, deep: 20 };
/** Pixels for each pixel of the river at zoom 1, for a river up to this length. */
const SHARP = 0.8;
const LONGEST = 2600;

export interface Water {
  draw(content: Content, layout: Layout, places: ReadonlyMap<TrackId, Place>, upright: boolean): void;
  paint(g: CanvasRenderingContext2D, camera: Camera): void;
}

const trace = (g: CanvasPath, c: Curve) => {
  g.moveTo(c[0], c[1]);
  g.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]);
};

export function createWater(): Water {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  let scale = 1;
  let start = { x: 0, y: 0 };
  return {
    draw({ lines, songs }, layout, places, upright) {
      scale = Math.min(SHARP, LONGEST / layout.length);
      const margin = WIDE.bank * scale;
      const [along, high] = [layout.length * scale + 2 * margin, layout.height * scale + 2 * margin];
      const [width, height] = (upright ? [high, along] : [along, high]).map(Math.ceil);
      const camera: Camera = upright ? { x: margin, y: margin, zoom: scale, upright } : { x: margin, y: height - margin, zoom: scale, upright };
      start = { x: camera.x, y: camera.y };
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      else g.clearRect(0, 0, width, height);
      g.lineCap = g.lineJoin = 'round';

      const all = new Path2D();
      const linked = new Path2D();
      const curves = lines.map((l) => curveBetween(camera, places.get(l.from)!, places.get(l.to)!));
      curves.forEach((c, i) => {
        trace(all, c);
        if (lines[i].rating) trace(linked, c);
      });
      for (const [colour, wide, path] of [[COLOUR.bank, WIDE.bank, all], [COLOUR.water, WIDE.water, linked]] as const) {
        g.strokeStyle = g.fillStyle = colour;
        g.lineWidth = wide * scale;
        g.stroke(path);
        g.beginPath();
        for (const song of songs) {
          const p = toScreen(camera, places.get(song.id)!);
          g.moveTo(p.x, p.y);
          g.arc(p.x, p.y, (wide / 2) * scale, 0, 7);
        }
        g.fill();
      }
      // Where links lie on each other, the water is deeper.
      g.strokeStyle = COLOUR.deep;
      g.lineWidth = WIDE.deep * scale;
      g.globalAlpha = 0.05;
      curves.forEach((c, i) => {
        if (!lines[i].rating) return;
        g.beginPath();
        trace(g, c);
        g.stroke();
      });
      g.globalAlpha = 1;
    },
    paint(to, camera) {
      if (!canvas.width) return;
      const factor = camera.zoom / scale;
      to.imageSmoothingQuality = 'medium';
      to.drawImage(canvas, camera.x - start.x * factor, camera.y - start.y * factor, canvas.width * factor, canvas.height * factor);
    },
  };
}
