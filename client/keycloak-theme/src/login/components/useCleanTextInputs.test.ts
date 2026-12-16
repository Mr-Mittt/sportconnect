import { describe, expect, it } from 'vitest';
import { CLEAN_INPUT_NAMES, caretAfterStrip, stripLeadingSpace } from './useCleanTextInputs';

describe('useCleanTextInputs helpers (AUTH-21)', () => {
  it('cleans exactly the four text attributes', () => {
    expect([...CLEAN_INPUT_NAMES]).toEqual(['email', 'firstName', 'lastName', 'phoneNumber']);
  });

  it('stripLeadingSpace removes whitespace at the start only', () => {
    expect(stripLeadingSpace('   bao lee ')).toBe('bao lee ');
    expect(stripLeadingSpace(' \t')).toBe('');
    expect(stripLeadingSpace('bao')).toBe('bao');
  });

  it('caretAfterStrip moves the caret back by what was removed and never below zero', () => {
    expect(caretAfterStrip(5, 2)).toBe(3);
    expect(caretAfterStrip(1, 3)).toBe(0);
    expect(caretAfterStrip(null, 2)).toBe(0);
  });
});
