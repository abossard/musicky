import { firstBar } from '../core/edits';
import type { Grid, Track } from '../core/types';
import type { BeatGrid } from './virtualdjXml';

/** The beat grids of the analysis and of VirtualDJ, with each beat at the first moment of its kick. This is the only place that corrects them. */

/**
 * The beat model of the analysis (Beat This) says a beat some milliseconds after its kick starts: 12 ms in the middle over 725 tracks, 0 to 25 ms for most of them.
 * It is the model: its own beats have this error before the grid goes through them, and ffmpeg, Chromium and VirtualDJ decode the files to the same place.
 * Other programs read the same files, so the correction is here and not in the files.
 */
const MODEL_IS_LATE = 0.012;

interface AnalysisGrid {
  bpm: number;
  period: number;
  first_downbeat: number;
  confidence: number | null;
}

/** `kicks`: how many seconds the kicks of this track are later than its beats, measured in the sound. Null: not measured. */
export const gridOfAnalysis = ({ bpm, period, first_downbeat, confidence }: AnalysisGrid, kicks: number | null): Grid => ({
  bpm,
  period,
  firstDownbeat: first_downbeat + (kicks ?? -MODEL_IS_LATE),
  confidence,
});

/** The beats of VirtualDJ are on the kicks, so there is nothing to correct, and what goes back to VirtualDJ is what came from there. */
export const gridOfVirtualDj = ({ period, phase }: BeatGrid): Track['virtualDjGrid'] => ({
  bpm: Math.round((60 / period) * 1000) / 1000,
  period,
  firstDownbeat: firstBar({ period, firstDownbeat: phase }),
});
