import { describe, expect, it, vi } from 'vitest';
import { cleanTextInputProps, stripLeadingSpace, trimText, trimTrailing } from './cleanText';

describe('cleanText (AUTH-21)', () => {
  it('stripLeadingSpace removes any whitespace at the start and keeps the rest', () => {
    expect(stripLeadingSpace('   bao  lee ')).toBe('bao  lee ');
    expect(stripLeadingSpace(' \t\nbao')).toBe('bao');
    expect(stripLeadingSpace('   ')).toBe('');
  });

  it('trimText trims both ends', () => {
    expect(trimText('  bao   ')).toBe('bao');
  });

  it('trimTrailing keeps the leading text and inner line breaks', () => {
    expect(trimTrailing('  hi\n\nthere \n\n  ')).toBe('  hi\n\nthere');
  });

  it('cleanTextInputProps: typing never keeps a leading space; leaving the field trims the value', () => {
    const set = vi.fn();
    const props = cleanTextInputProps('bao   ', set);
    props.onChange({ target: { value: '  x' } });
    expect(set).toHaveBeenLastCalledWith('x');
    props.onBlur();
    expect(set).toHaveBeenLastCalledWith('bao');
  });

  it('cleanTextInputProps: a value that is already clean is not set again on blur', () => {
    const set = vi.fn();
    cleanTextInputProps('bao', set).onBlur();
    expect(set).not.toHaveBeenCalled();
  });
});
