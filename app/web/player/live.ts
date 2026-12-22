import type { Track } from '../../core/types';
import { clipUrl } from '../api';
import { loadClip } from './clips';
import { CLOSE, createGate, latency, speakers, type Sound, type SoundEvents } from './output';
import { loadPart, startPart } from './parts';
import { endOf, livePieces, positionIn, takesOver, type LivePlace, type LiveWay, type Part } from './plan';

export interface LiveEvents extends SoundEvents {
  /** Where the song goes from this bar on. Musicky asks before each phrase, so the person can change their mind until then. Null: it plays to its end. */
  way(track: Track, bar: number): LiveWay | null;
  /** The next song does not load. The present song goes on, and Musicky asks again. */
  lost(track: Track, error: unknown): void;
}

/** Musicky decides and loads the next phrase this long before it starts, in seconds. */
const LEAD = 4;

/** Song after song without an end. Each song plays in phrases of eight bars, and between two phrases it can go into any other song. */
export function playLive(track: Track, bar: number, events: LiveEvents): Sound {
  const { context } = speakers();
  const gate = createGate();
  const sources = new Set<AudioBufferSourceNode>();
  let heard: Part[] = [];
  /** Clock time of the start of the timeline. */
  let origin = NaN;
  let stopped = false;

  const until = (time: number) => new Promise((done) => setTimeout(done, Math.max(0, origin + time - context.currentTime) * 1000));

  function start(loaded: Awaited<ReturnType<typeof loadPart>>[]) {
    const soon = context.currentTime + CLOSE;
    // What comes too late moves all that follows.
    origin = Math.max(Number.isNaN(origin) ? -Infinity : origin, soon - loaded[0].part.at);
    for (const one of loaded) {
      const source = startPart(one, origin, soon, gate.input);
      sources.add(source);
      source.onended = () => sources.delete(source);
      heard = [...heard.slice(-3), one.part];
    }
  }

  async function follow(part: Part) {
    await until(takesOver(part));
    if (!stopped) events.follow(part.track);
  }

  async function run() {
    let place: LivePlace | null = { track, bar, at: 0, rate: 1 };
    let end = 0;
    while (place) {
      const now: LivePlace = place;
      const way = events.way(now.track, now.bar);
      const { parts, next } = livePieces(now, way);
      if (!parts.length) break;
      let loaded;
      try {
        loaded = await Promise.all(parts.map(loadPart));
      } catch (error) {
        if (stopped || parts.length === 1) throw error;
        events.lost(way!.into, error);
        continue;
      }
      if (stopped) return;
      const isFirst = Number.isNaN(origin);
      start(loaded);
      if (isFirst) {
        gate.open();
        events.playing();
      }
      if (parts.length > 1) void follow(parts[1]);
      end = endOf(parts[parts.length - 1]);
      place = next;
      if (!next) break;
      // Most of the time, the song goes on. Then its next phrase is there already.
      const [likely] = livePieces(next, null).parts;
      if (likely) loadClip(clipUrl(likely.track.id, likely.from, likely.to)).catch(() => undefined);
      await until(next.at - LEAD);
      if (stopped) return;
    }
    await until(end);
    if (!stopped) events.ended();
  }
  run().catch((error) => !stopped && events.failed(error));

  return {
    time() {
      if (Number.isNaN(origin)) return null;
      const now = context.currentTime - latency() - origin;
      const part = heard.findLast((one) => takesOver(one) <= now) ?? heard[0];
      return positionIn(part, now);
    },
    stop() {
      stopped = true;
      gate.close(() => sources.forEach((source) => source.stop()));
    },
  };
}
