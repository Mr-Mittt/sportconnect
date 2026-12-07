import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('index.html viewport (CLIENT-MOBILE-SUPPORT-2)', () => {
  it('stops iOS Safari zooming on input focus with maximum-scale=1', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(html).toMatch(/<meta name="viewport"[^>]*maximum-scale=1/);
  });
});
