import { expect, it, vi } from 'vitest';
import { isForView } from './focus';

/** Stands for an element with the focus: a slider, a text field or the page. */
const { Control } = vi.hoisted(() => {
  class Control {
    constructor(readonly is: 'slider' | 'field' | 'page') {}
    matches(selector: string) {
      return this.is === 'slider' && selector === 'input[type="range"]';
    }
    closest() {
      return this.is === 'field' ? this : null;
    }
  }
  vi.stubGlobal('Element', Control);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('document', { querySelector: () => null });
  return { Control };
});

it.each([
  ['slider', 'ArrowLeft', false], ['slider', 'ArrowRight', false], ['slider', 'ArrowUp', false], ['slider', 'ArrowDown', false],
  ['slider', 'Home', false], ['slider', 'End', false], ['slider', 'PageUp', false], ['slider', 'PageDown', false],
  ['slider', 'f', true], ['slider', 'Escape', true], ['slider', ' ', true],
  ['page', 'ArrowLeft', true], ['field', 'ArrowLeft', false],
] as const)('with the focus on the %s, is the key "%s" for the view? %s', (is, key, wanted) => {
  expect(isForView({ target: new Control(is), key } as unknown as KeyboardEvent)).toBe(wanted);
});
