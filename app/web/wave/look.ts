import { COLOR, type Label } from '../../core/types';

export type Stem = 'vocal' | 'instruments' | 'bass' | 'kick' | 'hihat';

/** Sections are the ground: dark and flat. */
export const SECTION: Record<Label, string> = COLOR;
/** Stems are the figure: light, and in hues that no section has. */
export const STEM: Record<Stem, string> = { vocal: '#e4f25a', instruments: '#49b6c4', bass: '#8257f2', kick: '#8c8370', hihat: '#ffffff' };
export const INK = '#f4efe3';
export const DIM = '#b5ae9c';
export const GROUND = '#171613';
export const LINE = '#413d34';
export const WARNING = '#ff8a75';
export const FONT = '600 14px "Sofia Sans Variable", sans-serif';
export const STRONG = '750 14px "Sofia Sans Variable", sans-serif';

export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** A mix of two colours, as a colour of a canvas. */
export function mix(a: string, b: string, share: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(255 * (v + (y[i] - v) * share))).join(' ')})`;
}

/** Loud and quiet are far apart, so a height is not the plain level. */
export const HEIGHT_POWER = 0.62;
