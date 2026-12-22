import type { Grid, TrackId } from '../../core/types';
import { clipUrl } from '../api';
import { channelsOf, loadClip } from './clips';
import type { FileSound } from './files';
import { connection } from './output';
import { endIn } from './similar';

/**
 * Clicks on the beats of a grid while a file plays, so that the person hears if the grid is correct.
 * The clock of the browser can be one MP3 frame wrong in a file. So an exact excerpt tells where the file is, and then the clicks are on the beat.
 */
export interface Clicks {
  /** The beats that click. A new grid is heard from the next beat on, and the music goes on. Null: no clicks. */
  set(grid: Grid | null): void;
  /** This file starts to sound now. Null: no file sounds. */
  follow(file: ClickedFile | null): void;
}

interface ClickedFile {
  id: TrackId;
  sound: FileSound;
}

/** The clicks are planned this long before they sound, in seconds. A hidden page works only one time for each second. */
const AHEAD = 2.5;
const PLAN_EVERY = 500;
/** The excerpt that finds the place, around the piece of sound, in seconds. */
const BEFORE = 1.5;
const AFTER = 0.5;
/** The file plays this long before its place is measured, in milliseconds. */
const SETTLED = 150;
/** A quieter piece has no form to find. */
const QUIET = 0.003;
/** So near to the present, a click can come too late. */
const SOON = 0.01;

/** The same click as in an excerpt of the server: higher and louder on bar 1. */
function clickOf(context: AudioContext, isBar: boolean): AudioBuffer {
  const { sampleRate } = context;
  const [pitch, volume] = isBar ? [1760, 0.9] : [1100, 0.45];
  const buffer = new AudioBuffer({ length: Math.round(0.03 * sampleRate), sampleRate });
  buffer.getChannelData(0).forEach((_, i, wave) => (wave[i] = volume * Math.exp(-i / (0.006 * sampleRate)) * Math.sin((2 * Math.PI * pitch * i) / sampleRate)));
  return buffer;
}

export function createClicks(): Clicks {
  let grid: Grid | null = null;
  let file: ClickedFile | null = null;
  /** The time of the sound clock at second 0 of the file. Null until it is measured. */
  let origin: number | null = null;
  let timer = 0;
  let measure = 0;
  let planned: { at: number; source: AudioBufferSourceNode }[] = [];
  let sounds: { bar: AudioBuffer; beat: AudioBuffer } | null = null;

  /** Take back the clicks that nobody heard yet. */
  function silence() {
    clearTimeout(timer);
    for (const { source } of planned) source.stop();
    planned = [];
  }

  function plan() {
    if (!grid || origin == null) return;
    const { context, master } = connection();
    sounds ??= { bar: clickOf(context, true), beat: clickOf(context, false) };
    const now = context.currentTime;
    planned = planned.filter(({ at }) => at > now);
    const last = planned.at(-1)?.at ?? now + SOON - grid.period / 2;
    const beatAt = (time: number) => (time - origin! - grid!.firstDownbeat) / grid!.period;
    for (let beat = Math.ceil(beatAt(Math.max(now + SOON, last + grid.period / 2))); beat <= beatAt(now + AHEAD); beat++) {
      const at = origin + grid.firstDownbeat + beat * grid.period;
      const source = new AudioBufferSourceNode(context, { buffer: beat % 4 === 0 ? sounds.bar : sounds.beat });
      source.connect(master);
      source.start(at);
      planned.push({ at, source });
    }
    timer = window.setTimeout(plan, PLAN_EVERY);
  }

  function start() {
    silence();
    if (origin == null) locate();
    else plan();
  }

  /** The file and the sound clock run together, so one measurement is good until the file stops or waits. */
  function locate() {
    clearTimeout(measure);
    if (!grid || !file) return;
    const { id, sound } = file;
    measure = window.setTimeout(async () => {
      const heard = sound.now();
      if (!heard?.piece.some((value) => Math.abs(value) > QUIET)) return locate();
      const from = Math.max(0, heard.end - BEFORE);
      const excerpt = await loadClip(clipUrl(id, from, heard.end + AFTER)).catch(() => null);
      if (file?.sound !== sound || !excerpt) return;
      origin = heard.clock - from - endIn(channelsOf(excerpt), heard.piece, heard.end - from, excerpt.sampleRate);
      start();
    }, SETTLED);
  }

  return {
    set(next) {
      grid = next;
      if (grid) start();
      else silence();
    },
    follow(next) {
      silence();
      origin = null;
      file = next;
      locate();
    },
  };
}
