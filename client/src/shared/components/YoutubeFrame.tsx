import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { YOUTUBE_PLAYER_ORIGIN as PLAYER_ORIGIN, youtubeEmbedUrl } from '@/shared/lib/shareLinks';
import type { YoutubeVideo } from '@/shared/lib/shareLinks';
import { getPlayingVideo, setPlayingVideo, subscribePlayingVideo } from '@/shared/lib/playingVideo';
import { cn } from '@/shared/lib/utils';

function parseMessage(data: unknown): { event?: string; info?: unknown } | null {
  if (typeof data !== 'string') return null;
  try {
    const parsed = JSON.parse(data) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as { event?: string; info?: unknown })
      : null;
  } catch {
    return null;
  }
}

/** YouTube's player states: 1 is playing; paused (2), ended (0) and the others mean it is not playing. */
function playerState(message: { event?: string; info?: unknown }): number | null {
  if (message.event === 'onStateChange' && typeof message.info === 'number') return message.info;
  if (message.event === 'infoDelivery' && message.info && typeof message.info === 'object') {
    const state = (message.info as { playerState?: unknown }).playerState;
    return typeof state === 'number' ? state : null;
  }
  return null;
}

/**
 * CLIENT-UI-3: a YouTube video as a frame, centered under the line that holds its link. The player is YouTube's own
 * (thumbnail and play button, nothing plays until the reader presses it) on the privacy-enhanced `youtube-nocookie.com`
 * host. Only one frame plays at a time on the page: a frame that reports it started becomes the playing one (a small
 * store, `playingVideo`) and the one that was playing is told to pause through YouTube's message channel. The wrapper is
 * a block `<span>` because the text around it is a `<p>`.
 */
export function YoutubeFrame({ video }: { video: YoutubeVideo }) {
  const { t } = useTranslation('sharedComponents');
  const frameId = useId();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const isPlaying = useRef(false);
  const playingNow = useSyncExternalStore(subscribePlayingVideo, getPlayingVideo, getPlayingVideo);

  const send = (payload: object) => {
    frameRef.current?.contentWindow?.postMessage(JSON.stringify(payload), PLAYER_ORIGIN);
  };

  // Another frame started: pause this one if it was playing.
  useEffect(() => {
    if (playingNow !== null && playingNow !== frameId && isPlaying.current) {
      isPlaying.current = false;
      send({ event: 'command', func: 'pauseVideo', args: '' });
    }
  }, [playingNow, frameId]);

  // What the player says about itself: started, paused or ended.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== PLAYER_ORIGIN || event.source !== frameRef.current?.contentWindow)
        return;
      const message = parseMessage(event.data);
      const state = message ? playerState(message) : null;
      if (state === null) return;
      if (state === 1) {
        isPlaying.current = true;
        setPlayingVideo(frameId);
      } else {
        isPlaying.current = false;
        setPlayingVideo(null, frameId);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      setPlayingVideo(null, frameId);
    };
  }, [frameId]);

  return (
    <span className="my-2 block w-full">
      <span
        className={cn(
          'relative mx-auto block w-full',
          video.short ? 'aspect-[9/16] max-w-[360px]' : 'aspect-video max-w-[560px]',
        )}
      >
        <iframe
          ref={frameRef}
          src={youtubeEmbedUrl(video, window.location.origin)}
          title={t('youtubeFrame.frameTitle')}
          className="absolute inset-0 h-full w-full rounded-md border-0"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          allow="fullscreen; picture-in-picture"
          allowFullScreen
          onLoad={() => send({ event: 'listening', id: frameId, channel: 'widget' })}
        />
      </span>
    </span>
  );
}
