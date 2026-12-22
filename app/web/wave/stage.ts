import { onChipBack } from './gpu';

export interface Stage {
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
  /** Paint at once. */
  now(): void;
  /** Paint before the next picture of the screen. Many calls are one paint. */
  soon(): void;
  dispose(): void;
}

/** More pixels cost time, and nobody sees them. */
const MOST = 3;

/** Keeps a canvas sharp in each size and on each screen, and paints again after a new size, new fonts, and when the graphics chip is back. `paint` gets a clean context that counts in CSS pixels. */
export function createStage(canvas: HTMLCanvasElement, paint: (g: CanvasRenderingContext2D) => void): Stage {
  const g = canvas.getContext('2d')!;
  let planned = 0;
  const stage = {
    width: 0,
    height: 0,
    ratio: 1,
    now() {
      cancelAnimationFrame(planned);
      planned = 0;
      if (!stage.width || !stage.height) return;
      g.setTransform(stage.ratio, 0, 0, stage.ratio, 0, 0);
      g.clearRect(0, 0, stage.width, stage.height);
      paint(g);
    },
    soon: () => void (planned ||= requestAnimationFrame(stage.now)),
    dispose() {
      cancelAnimationFrame(planned);
      observer.disconnect();
      forgetChip();
      document.fonts.removeEventListener('loadingdone', stage.soon);
      screen.removeEventListener('change', measure);
    },
  };
  function measure() {
    stage.ratio = Math.min(MOST, devicePixelRatio || 1);
    [stage.width, stage.height] = [canvas.clientWidth, canvas.clientHeight];
    const [width, height] = [Math.round(stage.width * stage.ratio), Math.round(stage.height * stage.ratio)];
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    screen.removeEventListener('change', measure);
    screen = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    screen.addEventListener('change', measure);
    stage.now();
  }
  let screen = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  // The first call of the observer comes before the first picture of the screen.
  const observer = new ResizeObserver(measure);
  observer.observe(canvas);
  const forgetChip = onChipBack(stage.soon);
  document.fonts.addEventListener('loadingdone', stage.soon);
  return stage;
}
