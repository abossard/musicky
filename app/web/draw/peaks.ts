import type { TrackDetail } from '../../core/types';

const decoded = new WeakMap<TrackDetail, Uint8Array>();

/** The peaks of the waveform, 0 to 255. */
export function peaksOf(detail: TrackDetail): Uint8Array {
  let peaks = decoded.get(detail);
  if (!peaks) decoded.set(detail, (peaks = Uint8Array.from(atob(detail.peaks), (c) => c.charCodeAt(0))));
  return peaks;
}
