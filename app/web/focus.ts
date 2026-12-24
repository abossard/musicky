/** Is there no element with the focus because the last action removed it? Then a view may take the focus. Not at the start of the page. */
export const focusIsFree = () => document.activeElement === document.body && navigator.userActivation?.hasBeenActive !== false;

/** Use as `ref`: a dialog that opens gives the focus to this element. React leaves the attribute out. */
export const firstInDialog = (element: HTMLElement | null) => element?.setAttribute('autofocus', '');

let withKey = false;
addEventListener('focusin', (event) => void (withKey = (event.target as Element).matches(':focus-visible')));

/** Did the person go to this control with the Tab key? Then Space and Enter are for the control. After a click on it, they are for the view and the deck. */
export const hasKeyFocus = (control: Element | null) => withKey && !!control?.closest('button, a, summary, input');

/** Does the person write here, or is this in a panel with its own keys? */
export const isWriting = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, select, [contenteditable="true"], dialog, [popover]');

/** Does the key write or delete text here? */
export const isInText = (target: EventTarget | null) =>
  target instanceof Element && target.matches('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, [contenteditable="true"]');

// In some browsers, Backspace leaves the page. The views use this key too, so this listener comes after all others.
const stay = (event: KeyboardEvent) => event.key === 'Backspace' && !isInText(event.target) && event.preventDefault();
addEventListener('keydown', () => {
  // After a key that did not come this far, the listener is still there, and not behind the others.
  removeEventListener('keydown', stay);
  addEventListener('keydown', stay, { once: true });
}, true);

/** A window or a menu is open over the view. */
export const isCovered = () => !!document.querySelector('dialog[open], [role="menu"]');

// Some browsers give a slider no focus after a click. Then its keys would go to the view and the deck.
addEventListener('pointerup', ({ target }) => target instanceof HTMLInputElement && target.type === 'range' && target.focus());

/** Does this key move the slider that has the focus? Then it is for the slider, not for a view or the deck. */
export const isForSlider = ({ target, key }: KeyboardEvent) =>
  target instanceof Element && target.matches('input[type="range"]') && /^(Arrow|Page)|^(Home|End)$/.test(key);

/** May a view use this key? Not when another part used it, with a command key, on a slider, while the person writes, or while a dialog or a menu is open. */
export const isForView = (event: KeyboardEvent) =>
  !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.altKey && !isForSlider(event) && !isWriting(event.target) && !isCovered();
