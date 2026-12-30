import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useInRouterContext } from 'react-router-dom';
import { splitLinks } from '@/shared/lib/shareLinks';
import type { LinkSegment } from '@/shared/lib/shareLinks';
import { YoutubeFrame } from './YoutubeFrame';

const LINK_CLASS =
  'break-all text-text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent';

type ExternalSegment = Extract<LinkSegment, { kind: 'external' }>;

/** An external link; a YouTube one also carries its Hide / Show button and frame (CLIENT-UI-3). */
function ExternalLink({ segment }: { segment: ExternalSegment }) {
  const { t } = useTranslation('sharedComponents');
  const [shown, setShown] = useState(true);
  return (
    <>
      <a
        href={segment.href}
        title={segment.href}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className={LINK_CLASS}
      >
        {segment.display}
      </a>
      {segment.video && (
        <>
          <span aria-hidden="true" className="text-xs italic text-text-secondary">
            (
          </span>
          <button
            type="button"
            aria-expanded={shown}
            onClick={() => setShown((value) => !value)}
            className="text-xs italic text-text-secondary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
          >
            {shown ? t('youtubeFrame.hide') : t('youtubeFrame.show')}
          </button>
          <span aria-hidden="true" className="text-xs italic text-text-secondary">
            )
          </span>
          {shown && <YoutubeFrame video={segment.video} />}
        </>
      )}
    </>
  );
}

/**
 * CLIENT-SHARE-2: plain text in which one of our own shared links (a post, a session or a region/country board of this
 * origin) is a router link: no page load. CLIENT-UI-2: any other `http(s)://` or `www.` address is a link too, opened in
 * a new tab (`rel` without opener or referrer, marked as user content); its text is cut at the end past 50 characters and
 * the full address is its tooltip and its `href`. `renderText` shows the plain parts (the caller keeps its hashtag or
 * mention handling). CLIENT-UI-3: a YouTube link also gets a Hide / Show button after it, with no space, in italic and inside parentheses, and, shown by default, the video
 * frame under its line (the state is per link and not stored). Outside a Router (a story, a bare test) our own link has no router to use, so it is an ordinary link.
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
          return <ExternalLink key={index} segment={segment} />;
        }
        return <Fragment key={index}>{renderText(segment.text)}</Fragment>;
      })}
    </>
  );
}
