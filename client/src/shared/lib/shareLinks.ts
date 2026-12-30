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
  | { kind: 'external'; text: string; display: string; href: string; video?: YoutubeVideo };

/** CLIENT-UI-3: a YouTube video an address points to; `start` is the start time in seconds, `short` a Shorts video (tall frame). */
export interface YoutubeVideo {
  id: string;
  start: number;
  short: boolean;
}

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

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** `90`, `90s` or `1h2m3s` as seconds; anything else is 0 (no start time). */
function startSeconds(value: string | null): number {
  if (!value) return 0;
  if (/^\d+s?$/.test(value)) return parseInt(value, 10);
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!parts || !parts[0]) return 0;
  return Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0);
}

/**
 * CLIENT-UI-3: the video a YouTube address points to, or null (another host, a playlist or channel address, an id that is
 * not 11 characters of `A-Z a-z 0-9 _ -`). Accepts `/watch?v=`, `/shorts/`, `/embed/`, `/live/` and `youtu.be/<id>`.
 */
export function youtubeVideo(href: string): YoutubeVideo | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
  const segments = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  let short = false;
  if (url.hostname.toLowerCase() === 'youtu.be') {
    id = segments[0] ?? null;
  } else if (segments[0] === 'watch') {
    id = url.searchParams.get('v');
  } else if (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') {
    id = segments[1] ?? null;
    short = segments[0] === 'shorts';
  }
  if (id === null || !YOUTUBE_ID.test(id)) return null;
  return { id, start: startSeconds(url.searchParams.get('t') ?? url.searchParams.get('start')), short };
}

export const YOUTUBE_PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';

/** The embed address: YouTube's privacy-enhanced player, with the message channel on (the one-at-a-time rule needs it). */
export function youtubeEmbedUrl(video: YoutubeVideo, pageOrigin: string): string {
  const params = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', origin: pageOrigin });
  if (video.start > 0) params.set('start', String(video.start));
  return `${YOUTUBE_PLAYER_ORIGIN}/embed/${video.id}?${params.toString()}`;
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
    if (path !== null) {
      segments.push({ kind: 'own', text: trimmed, path });
    } else {
      const video = youtubeVideo(href as string);
      segments.push({
        kind: 'external',
        text: trimmed,
        display: displayLink(trimmed),
        href: href as string,
        ...(video ? { video } : {}),
      });
    }
    last = match.index + trimmed.length;
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) });
  return segments;
}
