import { Fragment } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { splitLinks } from '@/shared/lib/shareLinks';

const LINK_CLASS =
  'break-all text-text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent';

/**
 * CLIENT-SHARE-2: plain text in which one of our own shared links (a post, a session or a region/country board of this
 * origin) is a router link: no page load. CLIENT-UI-2: any other `http(s)://` or `www.` address is a link too, opened in
 * a new tab (`rel` without opener or referrer, marked as user content); its text is cut at the end past 50 characters and
 * the full address is its tooltip and its `href`. `renderText` shows the plain parts (the caller keeps its hashtag or
 * mention handling). Outside a Router (a story, a bare test) our own link has no router to use, so it is an ordinary link.
 */
export function LinkifiedText({
  text,
  renderText = (plain) => plain,
}: {
  text: string;
  renderText?: (plain: string) => React.ReactNode;
}) {
  const inRouter = useInRouterContext();
  const segments = splitLinks(text, { own: inRouter });
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === 'own') {
          return (
            <Link key={index} to={segment.path} className={LINK_CLASS}>
              {segment.text}
            </Link>
          );
        }
        if (segment.kind === 'external') {
          return (
            <a
              key={index}
              href={segment.href}
              title={segment.href}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className={LINK_CLASS}
            >
              {segment.display}
            </a>
          );
        }
        return <Fragment key={index}>{renderText(segment.text)}</Fragment>;
      })}
    </>
  );
}
