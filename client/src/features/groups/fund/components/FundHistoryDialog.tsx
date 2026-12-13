import { useTranslation } from 'react-i18next';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { formatVnd } from '@/shared/lib/currency';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { useFundHistory } from '../hooks';
import { groupByDay } from '../historyView';

interface FundHistoryDialogProps {
  groupId: number;
  isOpen: boolean;
  onClose: () => void;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-2: the fund's history: every entry that moved money, grouped by day, newest first, "Load more" for older ones. Money in reads
 * `+amount` in green ("{user} contributed"), money out `-amount` in red ("{user} withdrew"); the sign is in the text, not only the colour.
 * An InFlow's person is its assignee (who paid in); a request's and a contribution's person is its author; a direct expense is the Treasurer's.
 */
export function FundHistoryDialog({
  groupId,
  isOpen,
  onClose,
  i18nOverridePrefix,
}: FundHistoryDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { t: tEnums } = useTranslation('enums');
  const query = useFundHistory(groupId, isOpen);
  const entries = query.data?.pages.flatMap((page) => page.content) ?? [];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        <DialogHeader title={t('fund.history.title')} className="mb-3" />
        {query.isLoading && <p className="text-2sm text-text-muted">{t('fund.loading')}</p>}
        {query.isError && (
          <div className="flex flex-col items-start gap-1.5">
            <p role="alert" className="text-2sm text-text-danger">
              {t('fund.history.loadError')}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
              {t('members.retry')}
            </Button>
          </div>
        )}
        {query.isSuccess && entries.length === 0 && (
          <EmptyHint>{t('fund.history.empty')}</EmptyHint>
        )}
        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
          {groupByDay(entries).map((group) => (
            <section key={group.day} aria-label={group.day}>
              <h3 className="mb-1 text-2xs font-semibold text-text-muted">{group.day}</h3>
              <ul className="flex flex-col gap-1.5">
                {group.entries.map((entry) => {
                  const moneyIn = entry.kind !== 'OUT';
                  const person =
                    (entry.kind === 'IN' ? entry.assigneeName : entry.authorName) ?? '';
                  return (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-3 text-2sm"
                      data-testid="fund-history-entry"
                    >
                      <div className="min-w-0">
                        <p className="text-text-primary">
                          {t(moneyIn ? 'fund.history.in' : 'fund.history.out', { name: person })}
                        </p>
                        <p className="text-2xs text-text-muted">
                          {tEnums(`fundTaskKind.${entry.kind}`)}
                          {entry.message !== null && entry.message !== '' && ` · ${entry.message}`}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 font-semibold',
                          moneyIn ? 'text-success' : 'text-danger',
                        )}
                      >
                        {moneyIn ? '+' : '-'}
                        {formatVnd(entry.amount)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {query.hasNextPage && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('fund.loadMore')}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
