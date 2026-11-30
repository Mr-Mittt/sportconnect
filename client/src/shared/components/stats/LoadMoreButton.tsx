import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';

interface LoadMoreButtonProps {
  hasNextPage: boolean;
  isFetching: boolean;
  /** The last page failed: the rows already loaded stay and the button says so. */
  isError: boolean;
  onLoadMore: () => void;
}

/** CLIENT-SESSION-41: the "Load more" under a paged list; nothing once the last page is in. */
export function LoadMoreButton({
  hasNextPage,
  isFetching,
  isError,
  onLoadMore,
}: LoadMoreButtonProps) {
  const { t } = useTranslation('statistics');
  if (!hasNextPage) return null;
  return (
    <div className="mt-2.5 flex flex-col items-center gap-1.5">
      {isError && (
        <p role="alert" className="text-2xs text-text-danger">
          {t('loadMoreError')}
        </p>
      )}
      <Button type="button" variant="outline" size="sm" onClick={onLoadMore} disabled={isFetching}>
        {isFetching ? t('loadingMore') : t('loadMore')}
      </Button>
    </div>
  );
}
