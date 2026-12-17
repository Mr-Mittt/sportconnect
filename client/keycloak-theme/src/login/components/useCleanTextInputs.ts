import { useEffect, type RefObject } from 'react';

/** The text attributes of the register / review-profile form that follow the clean-input rules (AUTH-21). */
export const CLEAN_INPUT_NAMES = ['email', 'firstName', 'lastName', 'phoneNumber'] as const;

/** The value without whitespace at its start (typing, pasting, an empty field). */
export function stripLeadingSpace(value: string): string {
  return value.replace(/^\s+/, '');
}

/** Where the caret goes after `removed` characters were taken from the start of the value. */
export function caretAfterStrip(caret: number | null, removed: number): number {
  return Math.max(0, (caret ?? removed) - removed);
}

/** Sets an input's value the way React notices (the plain `value =` setter would be swallowed by its value tracker). */
function setValueLikeAUser(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * AUTH-21: on the form that contains `anchor`, the fields in `CLEAN_INPUT_NAMES` never keep a leading space while
 * typing (a space in an empty field, a paste) and are trimmed when they lose focus. The stock Keycloakify fields own
 * the inputs, so this listens on the form and writes the cleaned value back with an `input` event; Keycloakify's own
 * validation (the required message for the first name) then sees the clean value. The listeners are attached to the
 * form, so they run before React's own handlers at the root.
 */
export function useCleanTextInputs(anchor: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const form = anchor.current?.closest('form');
    if (!form) return;
    const isCleaned = (target: EventTarget | null): target is HTMLInputElement =>
      target instanceof HTMLInputElement && (CLEAN_INPUT_NAMES as readonly string[]).includes(target.name);

    const onInput = (event: Event) => {
      const input = event.target;
      if (!isCleaned(input)) return;
      const stripped = stripLeadingSpace(input.value);
      if (stripped === input.value) return;
      const caret = caretAfterStrip(input.selectionStart, input.value.length - stripped.length);
      setValueLikeAUser(input, stripped);
      input.setSelectionRange(caret, caret);
    };
    const onFocusOut = (event: Event) => {
      const input = event.target;
      if (!isCleaned(input)) return;
      const trimmed = input.value.trim();
      if (trimmed !== input.value) setValueLikeAUser(input, trimmed);
    };

    form.addEventListener('input', onInput);
    form.addEventListener('focusout', onFocusOut);
    return () => {
      form.removeEventListener('input', onInput);
      form.removeEventListener('focusout', onFocusOut);
    };
  }, [anchor]);
}
