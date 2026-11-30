import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A `text-<size>` class that is not a font-size token generates no CSS, so the text silently inherits its parent's size (found with the
 * "Won" chip of the games history, which used `text-3xs`: there is no such token and the chip came out bigger than the design). The sizes
 * are Tailwind's own plus the app's `--text-*` tokens in `index.css`; any other size-looking name fails here.
 */
const TAILWIND_SIZES = [
  'xs',
  'sm',
  'base',
  'lg',
  'xl',
  '2xl',
  '3xl',
  '4xl',
  '5xl',
  '6xl',
  '7xl',
  '8xl',
  '9xl',
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx|ts)$/.test(name) && !name.endsWith('.test.ts') && !name.endsWith('.test.tsx')
      ? [path]
      : [];
  });
}

describe('font-size classes', () => {
  it('every text-<size> class is a real size token', () => {
    const css = readFileSync(join(__dirname, 'index.css'), 'utf8');
    const custom = Array.from(css.matchAll(/--text-([a-z0-9]+):/g)).map((match) => match[1]);
    const known = new Set([...TAILWIND_SIZES, ...custom]);
    const sizeLike = /^(?:\d+)?(?:xs|sm|md|lg|xl)$/;
    const offenders: string[] = [];
    for (const file of sourceFiles(__dirname)) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/(?<![\w-])text-((?:\d+)?(?:xs|sm|md|lg|xl))(?![\w-])/g)) {
        if (sizeLike.test(match[1]) && !known.has(match[1]))
          offenders.push(`${file}: text-${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('knows the app tokens the guard is built from', () => {
    const css = readFileSync(join(__dirname, 'index.css'), 'utf8');
    expect(css).toContain('--text-2xs:');
    expect(css).not.toContain('--text-3xs:');
  });
});
