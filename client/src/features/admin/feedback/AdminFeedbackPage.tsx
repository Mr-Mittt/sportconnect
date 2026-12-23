import { useSearchParams } from 'react-router-dom';
import { Button } from '@/shared/ui/button';
import { AdminFeedbackRow } from './AdminFeedbackRow';
import { useAdminFeedback } from './useAdminFeedback';

/** The 0-based page index from `?page=` (1-based in the URL); anything that is not a positive whole number is the first page. */
function pageFromParam(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? value - 1 : 0;
}

/**
 * CLIENT-FEEDBACK-2: `/admin/feedback`, every feedback message newest first, 20 per page. The page number lives in the URL
 * (`?page=2`), so a reload and the back button keep the place. Read only: no filter, reply or delete.
 */
export function AdminFeedbackPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFromParam(params.get('page'));
  const { data, isLoading, isError, isFetching, refetch } = useAdminFeedback(page);

  const goTo = (target: number) => setParams(target === 0 ? {} : { page: String(target + 1) });

  return (
    <section aria-labelledby="admin-feedback-heading">
      <h2 id="admin-feedback-heading" className="text-lg font-semibold text-text-primary">
        Feedback
      </h2>

      {isLoading && <p className="mt-4 text-2sm text-text-muted">Loading feedback…</p>}

      {isError && data === undefined && (
        <div role="alert" className="mt-4 flex items-center gap-3 text-2sm text-text-danger">
          Could not load feedback.
          <Button type="button" variant="outline" size="sm" onClick={refetch}>
            Retry
          </Button>
        </div>
      )}

      {data !== undefined && data.content.length === 0 && (
        <p className="mt-4 text-2sm text-text-muted">No feedback yet.</p>
      )}

      {data !== undefined && data.content.length > 0 && (
        <>
          <ul className={isFetching ? 'mt-2 opacity-60' : 'mt-2'} aria-busy={isFetching}>
            {data.content.map((item) => (
              <AdminFeedbackRow key={item.id} item={item} />
            ))}
          </ul>
          <nav aria-label="Feedback pages" className="mt-4 flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.first}
              onClick={() => goTo(page - 1)}
            >
              Previous
            </Button>
            <span className="text-2sm text-text-secondary">
              Page {data.number + 1} of {Math.max(data.totalPages, 1)} · {data.totalElements} in
              total
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.last}
              onClick={() => goTo(page + 1)}
            >
              Next
            </Button>
          </nav>
        </>
      )}
    </section>
  );
}
