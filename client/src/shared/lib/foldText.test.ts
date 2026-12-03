import { describe, expect, it } from 'vitest';
import { foldText } from './foldText';

describe('foldText', () => {
  it('lower-cases, strips accents and reads đ as d', () => {
    expect(foldText('Trần Đức')).toBe('tran duc');
    expect(foldText('  BAO  ')).toBe('bao');
  });
  it('leaves plain text alone', () => {
    expect(foldText('linh')).toBe('linh');
  });
});
