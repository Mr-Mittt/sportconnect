/**
 * AUTH-21: the rules for plain text inputs (names, username, phone), so every form cleans them the same way.
 * A leading space is never kept while typing; the value is trimmed when the field loses focus and again in
 * the saved payload. The bio keeps its inner spaces and line breaks and loses only what trails it.
 */

/** The value with any whitespace at its start removed (typing, pasting, an empty field). */
export function stripLeadingSpace(value: string): string {
  return value.replace(/^\s+/, '');
}

/** The value without whitespace at either end. */
export function trimText(value: string): string {
  return value.trim();
}

/** The value without trailing whitespace and blank lines (leading text is kept as typed). */
export function trimTrailing(value: string): string {
  return value.replace(/\s+$/, '');
}

/** Props that make a controlled text input follow the rules above; `set` stores the new value. */
export function cleanTextInputProps(value: string, set: (next: string) => void) {
  return {
    value,
    onChange: (event: { target: { value: string } }) => set(stripLeadingSpace(event.target.value)),
    onBlur: () => {
      const trimmed = trimText(value);
      if (trimmed !== value) set(trimmed);
    },
  } as const;
}
