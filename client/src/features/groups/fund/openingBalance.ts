/** Digits only, no leading zeros: what the opening balance field keeps of whatever was typed or pasted. */
export function cleanDigits(raw: string): string {
  return raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

/** A space every 3 digits, the app's money separator (`formatVnd`), for the field's display. */
export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
