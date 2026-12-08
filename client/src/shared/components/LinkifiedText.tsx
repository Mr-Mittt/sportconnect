import { Fragment } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { splitOwnLinks } from '@/shared/lib/shareLinks';

/**
 * CLIENT-SHARE-2: plain text in which one of our own shared links (a post, a session or a region/country board of this
 * origin) is a router link: no page load. `renderText` shows the plain parts (the caller keeps its hashtag or mention
 * handling). Any other URL stays plain text, as today. Outside a Router (a story, a bare test) everything is plain text.
 */
export function LinkifiedText({
  text,
  renderText = (plain) => plain,
}: {
  text: string;
  renderText?: (plain: string) => React.ReactNode;
}) {
  const inRouter = useInRouterContext();
  const segments = inRouter ? splitOwnLinks(text) : [{ kind: 'text' as const, text }];
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'link' ? (
          <Link
            key={index}
            to={segment.path}
            className="break-all text-text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
          >
            {segment.text}
          </Link>
        ) : (
          <Fragment key={index}>{renderText(segment.text)}</Fragment>
        ),
      )}
    </>
  );
}
