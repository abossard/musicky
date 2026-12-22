import { COLOR } from '../../core/types';

export { COLOR };
export const INK = '#f4efe3';
export const DIM = '#b5ae9c';
export const GROUND = '#171613';

/** Fit the canvas to the pixels of the screen, and return a clean context in CSS pixels. */
export function prepare(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; width: number; height: number } {
  const ratio = devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const g = canvas.getContext('2d')!;
  // A new size clears the canvas too, but it needs new memory each time.
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, width, height);
  return { g, width, height };
}
