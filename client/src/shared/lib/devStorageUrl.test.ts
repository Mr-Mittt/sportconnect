import { describe, expect, it } from 'vitest';
import { devStorageProxyActive, rewriteDevStorageUrl, rewriteDevStorageUrls } from './devStorageUrl';

describe('devStorageProxyActive', () => {
  it('is off on the PC itself, in any spelling', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) expect(devStorageProxyActive(host, true)).toBe(false);
  });

  it('is on for a tailnet name in a dev build', () => {
    expect(devStorageProxyActive('my-pc.tail1a2b.ts.net', true)).toBe(true);
  });

  it('is never on in a production build', () => {
    expect(devStorageProxyActive('my-pc.tail1a2b.ts.net', false)).toBe(false);
  });
});

describe('rewriteDevStorageUrl', () => {
  it('moves a MinIO URL under the proxy path, query string kept', () => {
    expect(rewriteDevStorageUrl('http://localhost:9000/sc-media-private/incoming/a?X-Amz-Signature=abc&X-Amz-Date=1')).toBe(
      '/dev-storage/sc-media-private/incoming/a?X-Amz-Signature=abc&X-Amz-Date=1',
    );
  });

  it('leaves every other text alone, including a look-alike host', () => {
    for (const text of ['/images/a.png', 'https://cdn.yoursport.vn/a.webp', 'http://localhost:9001/x', 'http://localhost:90001/x', 'Meet at http://localhost:9000/x']) {
      expect(rewriteDevStorageUrl(text)).toBe(text);
    }
  });
});

describe('rewriteDevStorageUrls', () => {
  it('walks objects and arrays and leaves numbers, null and booleans', () => {
    const answer = {
      data: {
        uploadUrl: 'http://localhost:9000/sc-media-private/incoming/a?s=1',
        items: [{ avatarUrl: 'http://localhost:9000/sc-media-public/u/1.webp', size: 3, none: null, ok: true }],
      },
    };
    expect(rewriteDevStorageUrls(answer)).toEqual({
      data: {
        uploadUrl: '/dev-storage/sc-media-private/incoming/a?s=1',
        items: [{ avatarUrl: '/dev-storage/sc-media-public/u/1.webp', size: 3, none: null, ok: true }],
      },
    });
  });

  it('does not change the input', () => {
    const input = { url: 'http://localhost:9000/b/k' };
    rewriteDevStorageUrls(input);
    expect(input.url).toBe('http://localhost:9000/b/k');
  });
});
