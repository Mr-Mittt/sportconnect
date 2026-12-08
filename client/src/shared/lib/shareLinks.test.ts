import { describe, expect, it } from 'vitest';
import { boardLink, ownLinkPath, postLink, sessionLink, splitOwnLinks } from './shareLinks';

const O = window.location.origin;

describe('builders', () => {
  it('build the four shapes', () => {
    expect(postLink('1234567890123456789')).toBe(`${O}/posts/1234567890123456789`);
    expect(sessionLink(7)).toBe(`${O}/sessions/7`);
    expect(boardLink('countries', 5, 3)).toBe(`${O}/leaderboards/countries/5?sportId=3`);
    expect(boardLink('regions', 9, 3, 5)).toBe(`${O}/leaderboards/regions/9?sportId=3&countryId=5`);
  });
});

describe('ownLinkPath', () => {
  it('accepts our four shapes and keeps the query', () => {
    expect(ownLinkPath(`${O}/posts/12`)).toBe('/posts/12');
    expect(ownLinkPath(`${O}/sessions/7`)).toBe('/sessions/7');
    expect(ownLinkPath(`${O}/leaderboards/regions/9?sportId=3&countryId=5`)).toBe(
      '/leaderboards/regions/9?sportId=3&countryId=5',
    );
  });
  it('refuses another origin, a bad id, other paths and a board without a sport', () => {
    expect(ownLinkPath('https://evil.example/posts/12')).toBeNull();
    expect(ownLinkPath(`${O}.evil.example/posts/12`)).toBeNull();
    expect(ownLinkPath(`${O}/posts/abc`)).toBeNull();
    expect(ownLinkPath(`${O}/posts/12/edit`)).toBeNull();
    expect(ownLinkPath(`${O}/groups`)).toBeNull();
    expect(ownLinkPath(`${O}/leaderboards/countries/5`)).toBeNull();
    expect(ownLinkPath('not a url')).toBeNull();
  });
});

describe('splitOwnLinks', () => {
  it('returns one text segment when there is no own link', () => {
    expect(splitOwnLinks('see https://example.com/posts/1 now')).toEqual([
      { kind: 'text', text: 'see https://example.com/posts/1 now' },
    ]);
  });
  it('splits around an own link and leaves trailing punctuation outside it', () => {
    expect(splitOwnLinks(`look ${O}/sessions/7, great`)).toEqual([
      { kind: 'text', text: 'look ' },
      { kind: 'link', text: `${O}/sessions/7`, path: '/sessions/7' },
      { kind: 'text', text: ', great' },
    ]);
    expect(splitOwnLinks(`(${O}/posts/5).`)).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'link', text: `${O}/posts/5`, path: '/posts/5' },
      { kind: 'text', text: ').' },
    ]);
  });
  it('handles two links', () => {
    const out = splitOwnLinks(`${O}/posts/1 ${O}/posts/2`);
    expect(out.filter((s) => s.kind === 'link')).toHaveLength(2);
  });
});
