import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext, useRef } from 'react';
import { feedKeys } from '../queryKeys';

/**
 * CLIENT-MEDIA-4: a private picture's URL is signed and expires (one to two hours), so a page left open can hold a dead one.
 * When a picture fails to load, `onError` refetches the feed queries once (new URLs arrive with the answer); a second failure
 * of the same picture does nothing and the placeholder stays, so a really broken image never loops. `onLoad` clears the guard,
 * so a later expiry can refresh again. One guard per picture, in a ref (never state: nothing renders from it). Without a
 * QueryClient (a story, a bare component test) it does nothing, so the grid stays presentational. Same shape as
 * `useGroupImageRefresh` (CLIENT-MEDIA-2).
 */
export function usePostPictureRefresh() {
  const queryClient = useContext(QueryClientContext);
  const tried = useRef(new Set<number>());
  const onError = useCallback(
    (pictureId: number) => {
      if (tried.current.has(pictureId)) return;
      tried.current.add(pictureId);
      void queryClient?.invalidateQueries({ queryKey: feedKeys.all });
    },
    [queryClient],
  );
  const onLoad = useCallback((pictureId: number) => {
    tried.current.delete(pictureId);
  }, []);
  return { onError, onLoad };
}
