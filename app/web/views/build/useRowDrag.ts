import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { TrackId } from '../../../core/types';
import type { Place } from './order';

/** A track, or the name of a phase without tracks, in pixels from the top of the list. */
export interface Block {
  phase: string;
  /** Number of tracks before it. */
  place: number;
  top: number;
  bottom: number;
  empty: boolean;
}

/** Where a drop at height `y` puts the tracks, and the height of the insertion line. */
export function placeAt(blocks: Block[], y: number): Place & { line: number } {
  const at = blocks.findLastIndex((b, i) => {
    const before = blocks[i - 1];
    // The space between two phases is the name of the second one. Its upper half still belongs to the first phase.
    return !before || y >= (before.bottom + b.top) / 2;
  });
  const { phase, place, top, bottom, empty } = blocks[Math.max(0, at)];
  if (empty) return { phase, gap: place, line: bottom };
  return y < (top + bottom) / 2 ? { phase, gap: place, line: top } : { phase, gap: place + 1, line: bottom };
}

const START_DISTANCE = 5;
const EDGE = 56;
const FASTEST = 18;

const measure = (list: HTMLElement): Block[] =>
  [...list.querySelectorAll<HTMLElement>('[data-block]')].map((e) => ({
    phase: e.dataset.phase!,
    place: Number(e.dataset.place),
    top: e.offsetTop,
    bottom: e.offsetTop + e.offsetHeight,
    empty: e.dataset.block === 'empty',
  }));

function scrollerOf(element: HTMLElement): HTMLElement {
  for (let e: HTMLElement | null = element; e; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
  return document.documentElement;
}

interface RowDrag {
  list: RefObject<HTMLElement | null>;
  /** The line that shows where the tracks will go. */
  line: RefObject<HTMLElement | null>;
  /** The label that follows the pointer. */
  label: RefObject<HTMLElement | null>;
  /** All tracks that move together with this one. */
  together: (id: TrackId) => TrackId[];
  onDrop: (ids: TrackId[], place: Place) => void;
}

/**
 * Drag rows with the mouse, or with a finger on the handle. Escape cancels.
 * The line and the label move without a render, so a long set stays smooth.
 */
export function useRowDrag({ list, line, label, together, onDrop }: RowDrag) {
  const [dragged, setDragged] = useState<TrackId[]>([]);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const onPointerDown = (down: ReactPointerEvent<HTMLElement>) => {
    const target = down.target as HTMLElement;
    const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
    const byHandle = target.closest('[data-handle]');
    if (!id || down.button !== 0 || target.closest('button, input') || (down.pointerType !== 'mouse' && !byHandle)) return;

    const box = list.current!;
    const ids = together(id);
    const pointer = { x: down.clientX, y: down.clientY };
    let blocks: Block[] | null = null;
    let place: Place | null = null;
    let frame = 0;

    const show = () => {
      const found = placeAt(blocks!, pointer.y - box.getBoundingClientRect().top);
      place = found;
      line.current?.style.setProperty('transform', `translateY(${found.line}px)`);
      label.current?.style.setProperty('transform', `translate(${pointer.x + 14}px, ${pointer.y + 10}px)`);
    };
    const follow = (scroller: HTMLElement) => {
      const { top, bottom } = scroller.getBoundingClientRect();
      const over = pointer.y < top + EDGE ? pointer.y - top - EDGE : Math.max(0, pointer.y - bottom + EDGE);
      if (over) scroller.scrollTop += Math.max(-FASTEST, Math.min(FASTEST, over / 3));
      show();
      frame = requestAnimationFrame(() => follow(scroller));
    };
    const begin = () => {
      blocks = measure(box);
      box.setPointerCapture(down.pointerId);
      setDragged(ids);
      follow(scrollerOf(box));
    };
    const end = () => {
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', end);
      removeEventListener('keydown', key, true);
      cancel.current = null;
      setDragged([]);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      const distance = Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY);
      Object.assign(pointer, { x: event.clientX, y: event.clientY });
      if (!blocks && distance > START_DISTANCE) begin();
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      const target = place;
      end();
      if (target) onDrop(ids, target);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !blocks) return;
      event.preventDefault();
      event.stopPropagation();
      end();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', end);
    addEventListener('keydown', key, true);
    cancel.current = end;
  };

  return { dragged, onPointerDown };
}
