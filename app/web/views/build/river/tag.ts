import type { Reason } from '../../../../core/reasons';
import type { Point } from '../../../gestures';
import type { Size } from './camera';
import { textOf } from '../../../words';

export interface TagText {
  title: string;
  /** The match of two songs. */
  reasons?: Reason[];
  /** Quiet lines below it. */
  more?: string[];
}

/** The small text beside the pointer. Each frame can move it, and React does not know about it. */
export interface Tag {
  show(text: TagText, at: Point, view: Size, isFinger: boolean): void;
  hide(): void;
}

const WIDTH = 236;
const AWAY = { pointer: 26, finger: 64 };

export function createTag(element: HTMLElement): Tag {
  element.style.width = `${WIDTH}px`;
  let shown = '';
  const line = (tag: 'strong' | 'span' | 'small', text: string, grade?: string) => {
    const part = document.createElement(tag);
    part.textContent = text;
    if (grade) part.dataset.grade = grade;
    return part;
  };
  return {
    show(text, at, view, isFinger) {
      const now = JSON.stringify(text);
      if (now !== shown) {
        shown = now;
        element.replaceChildren(line('strong', text.title), ...(text.reasons ?? []).map((r) => line('span', textOf(r.text), r.grade)), ...(text.more ?? []).map((m) => line('small', m)));
      }
      element.hidden = false;
      // The size of the text is not known here, because a gesture reads no layout. So the text is above or below the pointer by a part of its own height.
      const away = isFinger ? AWAY.finger : AWAY.pointer;
      const isAbove = isFinger ? at.y > view.height * 0.32 : at.y > view.height * 0.6;
      const x = Math.max(8, Math.min(view.width - WIDTH - 8, isFinger ? at.x - WIDTH / 2 : at.x + 20));
      element.style.transform = `translate(${Math.round(x)}px, ${Math.round(at.y + (isAbove ? -away : away))}px)${isAbove ? ' translateY(-100%)' : ''}`;
    },
    hide() {
      element.hidden = true;
    },
  };
}
