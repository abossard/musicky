import type { Track } from '../../../core/types';

export const bpmText = ({ grid: { bpm } }: Track) => String(Math.round(bpm * 10) / 10);
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
