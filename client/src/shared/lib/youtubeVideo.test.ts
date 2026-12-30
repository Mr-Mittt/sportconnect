import { describe, expect, it } from 'vitest';
import { splitLinks, youtubeEmbedUrl, youtubeVideo } from './shareLinks';

const ID = 'dQw4w9WgXcQ';

describe('youtubeVideo (CLIENT-UI-3)', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`, { id: ID, start: 0, short: false }],
    [`https://youtube.com/watch?v=${ID}&list=PL1`, { id: ID, start: 0, short: false }],
    [`https://m.youtube.com/watch?v=${ID}`, { id: ID, start: 0, short: false }],
    [`https://youtu.be/${ID}`, { id: ID, start: 0, short: false }],
    [`https://youtu.be/${ID}?t=90`, { id: ID, start: 90, short: false }],
    [`https://www.youtube.com/watch?v=${ID}&t=1m30s`, { id: ID, start: 90, short: false }],
    [`https://www.youtube.com/watch?v=${ID}&start=12`, { id: ID, start: 12, short: false }],
    [`https://www.youtube.com/shorts/${ID}`, { id: ID, start: 0, short: true }],
    [`https://www.youtube.com/embed/${ID}`, { id: ID, start: 0, short: false }],
    [`https://www.youtube.com/live/${ID}`, { id: ID, start: 0, short: false }],
  ])('reads %s', (href, expected) => {
    expect(youtubeVideo(href)).toEqual(expected);
  });

  it.each([
    'https://www.youtube.com/playlist?list=PL12345',
    'https://www.youtube.com/@somechannel',
    'https://www.youtube.com/watch?v=short',
    `https://www.youtube.com/watch?v=${ID}extra`,
    'https://www.youtube.com/watch',
    `https://evil.example/watch?v=${ID}`,
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `https://notyoutu.be/${ID}`,
    'https://vimeo.com/123456789',
  ])('does not make a frame of %s', (href) => {
    expect(youtubeVideo(href)).toBeNull();
  });

  it('a bad start time is no start time', () => {
    expect(youtubeVideo(`https://youtu.be/${ID}?t=abc`)?.start).toBe(0);
  });

  it('builds the embed address on the privacy-enhanced host with the message channel on', () => {
    const url = new URL(youtubeEmbedUrl({ id: ID, start: 5, short: false }, 'https://app.example'));
    expect(url.origin).toBe('https://www.youtube-nocookie.com');
    expect(url.pathname).toBe(`/embed/${ID}`);
    expect(url.searchParams.get('enablejsapi')).toBe('1');
    expect(url.searchParams.get('start')).toBe('5');
    expect(url.searchParams.get('origin')).toBe('https://app.example');
    expect(
      new URL(youtubeEmbedUrl({ id: ID, start: 0, short: false }, 'https://a.b')).searchParams.has(
        'start',
      ),
    ).toBe(false);
  });

  it('splitLinks adds the video to a YouTube address only, and keeps the cut display', () => {
    const [segment] = splitLinks(
      `https://www.youtube.com/watch?v=${ID}&feature=share&utm_source=a-long-tracking-value`,
    );
    expect(segment).toMatchObject({ kind: 'external', video: { id: ID } });
    expect((segment as { display: string }).display.endsWith('…')).toBe(true);
    const [other] = splitLinks('https://example.com/a');
    expect(other).not.toHaveProperty('video');
  });
});
