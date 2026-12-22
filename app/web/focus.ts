/** Is there no element with the focus because the last action removed it? Then a view may take the focus. Not at the start of the page. */
export const focusIsFree = () => document.activeElement === document.body && navigator.userActivation?.hasBeenActive !== false;

/** Use as `ref`: a dialog that opens gives the focus to this element. React leaves the attribute out. */
export const firstInDialog = (element: HTMLElement | null) => element?.setAttribute('autofocus', '');

let withKey = false;
addEventListener('focusin', (event) => void (withKey = (event.target as Element).matches(':focus-visible')));

/** Did the person go to this control with the Tab key? Then Space and Enter are for the control. After a click on it, they are for the view and the deck. */
export const hasKeyFocus = (control: Element | null) => withKey && !!control?.closest('button, a, summary, input');
