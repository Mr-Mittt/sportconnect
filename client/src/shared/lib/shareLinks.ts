/**
 * CLIENT-SHARE-2: the four shared-link shapes (the routes of CLIENT-SHARE-1): building them for Copy link, and recognising
 * our own when one is typed in a post, a comment or a chat message. CLIENT-UI-2: any other web address in that text is a link too.
 */

export type BoardScope = 'regions' | 'countries';

const origin = () => window.location.origin;

export function postLink(postId: string): string {
  return `${origin()}/posts/${postId}`;
}

export function sessionLink(sessionId: number): string {
  return `${origin()}/sessions/${sessionId}`;
}

/** A region or country board of one sport. A region link also carries its country, which only names the place in the title. */
export function boardLink(scope: BoardScope, placeId: number, sportId: number, countryId?: number): string {
  const query = new URLSearchParams({ sportId: String(sportId) });
  if (scope === 'regions' && countryId !== undefined) query.set('countryId', String(countryId));
  return `${origin()}/leaderboards/${scope}/${placeId}?${query.toString()}`;
}

const PATH_SHAPES = [/^\/posts\/\d+$/, /^\/sessions\/\d+$/, /^\/leaderboards\/(regions|countries)\/\d+$/];

/** The router path (path and query) of one of our own shared links, or null for anything else (another site, a bad id). */
export function ownLinkPath(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== origin()) return null;
  if (!PATH_SHAPES.some((shape) => shape.test(parsed.pathname))) return null;
  if (parsed.pathname.startsWith('/leaderboards/') && !/^\d+$/.test(parsed.searchParams.get('sportId') ?? '')) return null;
  return parsed.pathname + parsed.search;
}

/** CLIENT-UI-2: an address longer than this many characters is shown cut at the end and closed with an ellipsis. */
export const MAX_LINK_DISPLAY_LENGTH = 50;

export type LinkSegment =
  | { kind: 'text'; text: string }
  /** One of our own shared links: a router link, shown as typed. */
  | { kind: 'own'; text: string; path: string }
  /** Any other http(s) address: `display` is the shown (possibly cut) text, `href` always the full address. */
  | { kind: 'external'; text: string; display: string; href: string };

/** An `http(s)://` or `www.` address at the start of a word (not inside an email address or a longer word). */
const URL_CANDIDATE = /(?<![\w.@/:-])(?:https?:\/\/|www\.)[^\s<>]+/gi;

/**
 * What follows an address in a sentence and is not part of it: `. , ; : ! ? ' "` and `]`, and a `)` that has no `(` in the
 * address to close, so `(see https://x.com/a)` loses the bracket and `https://en.wikipedia.org/wiki/Foo_(bar)` keeps it.
 */
function trimTrailing(raw: string): string {
  let end = raw.length;
  while (end > 0) {
    const last = raw[end - 1];
    if (/[.,;:!?'"\]]/.test(last)) {
      end -= 1;
    } else if (last === ')') {
      const body = raw.slice(0, end);
      const opens = body.split('(').length - 1;
      const closes = body.split(')').length - 1;
      if (closes <= opens) break;
      end -= 1;
    } else {
      break;
    }
  }
  return raw.slice(0, end);
}

/** The address to open, or null when it is not a usable http(s) address (`https://` alone, a scheme we never link). */
function externalHref(text: string): string | null {
  const candidate = /^www\./i.test(text) ? `https://${text}` : text;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** The text shown for an address: as typed up to `MAX_LINK_DISPLAY_LENGTH` characters, then cut at the end with an ellipsis. */
export function displayLink(text: string): string {
  const characters = Array.from(text);
  return characters.length <= MAX_LINK_DISPLAY_LENGTH ? text : `${characters.slice(0, MAX_LINK_DISPLAY_LENGTH).join('')}…`;
}

/**
 * Splits text into plain parts, our own shared links (router links, when `own` is true) and any other http(s) or `www.`
 * address (CLIENT-UI-2). An address that cannot be opened stays plain text. Text without an address is one text segment.
 */
export function splitLinks(text: string, { own = true }: { own?: boolean } = {}): LinkSegment[] {
  const segments: LinkSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_CANDIDATE)) {
    const trimmed = trimTrailing(match[0]);
    const path = own ? ownLinkPath(trimmed) : null;
    const href = path === null ? externalHref(trimmed) : null;
    if (path === null && href === null) continue;
    if (match.index > last) segments.push({ kind: 'text', text: text.slice(last, match.index) });
    segments.push(
      path !== null
        ? { kind: 'own', text: trimmed, path }
        : { kind: 'external', text: trimmed, display: displayLink(trimmed), href: href as string },
    );
    last = match.index + trimmed.length;
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) });
  return segments;
}
