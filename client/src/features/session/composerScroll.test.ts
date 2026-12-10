import { describe, expect, it } from 'vitest';
import { composerScrollDelta } from './composerScroll';

const body = { top: 100, height: 400 }; // middle at 300

describe('composerScrollDelta', () => {
  it('does nothing when the dialog has nothing to scroll', () => {
    expect(composerScrollDelta(body, { top: 450, height: 40 }, false)).toBe(0);
  });

  it('does nothing when the composer is already in the upper half', () => {
    expect(composerScrollDelta(body, { top: 150, height: 40 }, true)).toBe(0);
  });

  it('scrolls down by the distance between the composer centre and the dialog centre when it is in the lower half', () => {
    expect(composerScrollDelta(body, { top: 430, height: 40 }, true)).toBe(150);
  });
});
