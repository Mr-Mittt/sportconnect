import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext, useRef } from 'react';
import { feedKeys } from '@/features/feed/queryKeys';
import type { GroupPictureKind } from '@/features/feed/types';

/**
 * CLIENT-MEDIA-2: a group picture's URL is signed and expires (about an hour), so a page left open can hold a dead one. When
 * an image fails to load, `onError` refetches the group's queries once (new URLs arrive with the answer); a second failure of
 * the same picture does nothing and the placeholder stays, so a really broken image never loops. `onLoad` clears the guard, so
 * a later expiry can refresh again. One guard per group and picture, in a ref (never state: nothing renders from it).
 * Without a QueryClient (a story, a bare component test) it does nothing, so the picture components stay presentational.
 */
export function useGroupImageRefresh() {
  const queryClient = useContext(QueryClientContext);
  const tried = useRef(new Set<string>());
  const onError = useCallback(
    (groupId: number, kind: GroupPictureKind) => {
      const key = `${groupId}:${kind}`;
      if (tried.current.has(key)) return;
      tried.current.add(key);
      void queryClient?.invalidateQueries({ queryKey: feedKeys.all });
    },
    [queryClient],
  );
  const onLoad = useCallback((groupId: number, kind: GroupPictureKind) => {
    tried.current.delete(`${groupId}:${kind}`);
  }, []);
  /** For a Radix `AvatarImage`: `onLoadingStatusChange`. */
  const onStatus = useCallback(
    (groupId: number, kind: GroupPictureKind) => (status: 'idle' | 'loading' | 'loaded' | 'error') => {
      if (status === 'error') onError(groupId, kind);
      else if (status === 'loaded') onLoad(groupId, kind);
    },
    [onError, onLoad],
  );
  return { onError, onLoad, onStatus };
}
