import { describe, expect, it } from 'vitest';
import { boardLink, ownLinkPath, postLink, sessionLink, splitLinks, displayLink, MAX_LINK_DISPLAY_LENGTH } from './shareLinks';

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

describe('splitLinks', () => {
  const external = (text: string, href = text) => ({ kind: 'external', text, display: text, href });

  it('returns one text segment when there is no address', () => {
    expect(splitLinks('no address here, just words. 1.2.3 and a.txt')).toEqual([
      { kind: 'text', text: 'no address here, just words. 1.2.3 and a.txt' },
    ]);
  });

  it('links another site as an external address', () => {
    expect(splitLinks('see https://example.com/a?b=1#c now')).toEqual([
      { kind: 'text', text: 'see ' },
      external('https://example.com/a?b=1#c'),
      { kind: 'text', text: ' now' },
    ]);
  });

  it('links a bare www. address and opens it over https', () => {
    expect(splitLinks('go www.example.com/a')).toEqual([
      { kind: 'text', text: 'go ' },
      external('www.example.com/a', 'https://www.example.com/a'),
    ]);
  });

  it('does not link a bare domain, an email address or a scheme it never opens', () => {
    for (const text of ['example.com/a', 'mail me at jo@www.example.com', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/x', 'https://']) {
      expect(splitLinks(text).filter((s) => s.kind !== 'text')).toEqual([]);
    }
  });

  it('leaves trailing punctuation and an unbalanced bracket outside the address', () => {
    expect(splitLinks('(see https://example.com/a).')).toEqual([
      { kind: 'text', text: '(see ' },
      external('https://example.com/a'),
      { kind: 'text', text: ').' },
    ]);
    expect(splitLinks('"https://example.com/a", yes!')).toEqual([
      { kind: 'text', text: '"' },
      external('https://example.com/a'),
      { kind: 'text', text: '", yes!' },
    ]);
  });

  it('keeps a balanced bracket inside the address', () => {
    expect(splitLinks('https://en.wikipedia.org/wiki/Foo_(bar).')).toEqual([
      external('https://en.wikipedia.org/wiki/Foo_(bar)'),
      { kind: 'text', text: '.' },
    ]);
  });

  it('keeps a # and an @ that are inside the address', () => {
    expect(splitLinks('https://example.com/a#part @x')).toEqual([external('https://example.com/a#part'), { kind: 'text', text: ' @x' }]);
  });

  it('finds two addresses on one line', () => {
    expect(splitLinks('https://a.example/x and www.b.example').filter((s) => s.kind === 'external')).toHaveLength(2);
  });

  it('splits around an own link and leaves trailing punctuation outside it', () => {
    expect(splitLinks(`look ${O}/sessions/7, great`)).toEqual([
      { kind: 'text', text: 'look ' },
      { kind: 'own', text: `${O}/sessions/7`, path: '/sessions/7' },
      { kind: 'text', text: ', great' },
    ]);
    expect(splitLinks(`(${O}/posts/5).`)).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'own', text: `${O}/posts/5`, path: '/posts/5' },
      { kind: 'text', text: ').' },
    ]);
  });

  it('keeps an own link a router link, and a same-origin address of another shape an external one', () => {
    expect(splitLinks(`${O}/posts/1`)[0]).toMatchObject({ kind: 'own' });
    expect(splitLinks(`${O}/groups`)[0]).toMatchObject({ kind: 'external', href: `${O}/groups` });
  });

  it('turns an own link into an external one when router links are off', () => {
    expect(splitLinks(`${O}/posts/1`, { own: false })[0]).toMatchObject({ kind: 'external' });
  });
});

describe('displayLink', () => {
  it('shows an address of up to the limit as typed', () => {
    const exact = `https://example.com/${'a'.repeat(MAX_LINK_DISPLAY_LENGTH - 20)}`;
    expect(Array.from(exact)).toHaveLength(MAX_LINK_DISPLAY_LENGTH);
    expect(displayLink(exact)).toBe(exact);
  });

  it('cuts a longer address at the end and closes it with an ellipsis, keeping the full href', () => {
    const long = `https://example.com/${'a'.repeat(MAX_LINK_DISPLAY_LENGTH)}`;
    const shown = displayLink(long);
    expect(shown).toBe(`${long.slice(0, MAX_LINK_DISPLAY_LENGTH)}…`);
    expect(splitLinks(long)[0]).toMatchObject({ display: shown, href: long, text: long });
  });

  it('never cuts inside a character made of two code units', () => {
    const emoji = `https://example.com/${'😀'.repeat(MAX_LINK_DISPLAY_LENGTH)}`;
    expect(displayLink(emoji)).not.toMatch(/[\uD800-\uDBFF]…$/);
  });
});
