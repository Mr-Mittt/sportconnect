/**
 * CLIENT-SHARE-2: the four shared-link shapes (the routes of CLIENT-SHARE-1): building them for Copy link, and recognising
 * our own when one is typed in a post, a comment or a chat message.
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

/** What follows a link in a sentence and is not part of it. */
const TRAILING = /[.,;:!?)\]'"]+$/;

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

export type LinkSegment = { kind: 'text'; text: string } | { kind: 'link'; text: string; path: string };

const URL_CANDIDATE = /https?:\/\/[^\s<>]+/g;

/** Splits text into plain parts and our own links (shown as typed). Text without such a link is one text segment. */
export function splitOwnLinks(text: string): LinkSegment[] {
  const segments: LinkSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_CANDIDATE)) {
    const raw = match[0];
    const trimmed = raw.replace(TRAILING, '');
    const path = ownLinkPath(trimmed);
    if (path === null) continue;
    if (match.index > last) segments.push({ kind: 'text', text: text.slice(last, match.index) });
    segments.push({ kind: 'link', text: trimmed, path });
    last = match.index + trimmed.length;
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) });
  return segments;
}
