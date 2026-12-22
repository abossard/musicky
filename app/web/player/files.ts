import type { TrackId } from '../../core/types';
import { audioUrl } from '../api';
import { createGate, latency, speakers, type Gate, type Sound, type SoundEvents } from './output';

/** An audio element that stays alive, so that the next sound starts at once. */
interface Slot {
  element: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  id: TrackId | null;
  busy: boolean;
}

/** One plays, one fades out, and two wait with the tracks under the pointer. Each one can keep a connection to the server. */
const SLOTS = 4;

/** The last used slot is at the end. */
let slots: Slot[] = [];

function take(id: TrackId, at: number): Slot {
  const free = slots.filter((slot) => !slot.busy);
  const oldest = slots.length < SLOTS ? undefined : free[0];
  const slot = free.find((s) => s.id === id) ?? oldest ?? { element: new Audio(), source: null, id: null, busy: false };
  slots = [...slots.filter((s) => s !== slot), slot];
  if (slot.id !== id || slot.element.error) {
    slot.id = id;
    slot.element.preload = 'auto';
    slot.element.src = audioUrl(id);
  }
  if (Math.abs(slot.element.currentTime - at) > 0.001) slot.element.currentTime = at;
  return slot;
}

/** Many fast clicks need more slots for a moment. They go away when they are silent. */
function release(slot: Slot) {
  slot.busy = false;
  if (slots.length <= SLOTS) return;
  slots = slots.filter((s) => s !== slot);
  slot.element.removeAttribute('src');
  slot.element.load();
}

/** Load a file silently at the place where it will start. */
export const prepareFile = (id: TrackId, at: number) => void take(id, at);

export function playFile(id: TrackId, at: number, events: SoundEvents): Sound {
  const slot = take(id, at);
  const { element } = slot;
  const gate: Gate = createGate();
  slot.busy = true;
  slot.source ??= speakers().context.createMediaElementSource(element);
  slot.source.connect(gate.input);

  let heard = false;
  element.onplaying = () => {
    heard = true;
    gate.open();
    events.playing();
  };
  element.onwaiting = events.waiting;
  element.onended = events.ended;
  element.onerror = () => events.failed(element.error);
  element.play().catch((error: DOMException) => error.name !== 'AbortError' && events.failed(error));

  return {
    time: () => (heard ? Math.max(at, element.currentTime - latency()) : null),
    stop() {
      element.onplaying = element.onwaiting = element.onended = element.onerror = null;
      const end = () => {
        element.pause();
        slot.source?.disconnect();
        release(slot);
      };
      gate.close(heard ? end : undefined);
      if (!heard) end();
    },
  };
}
