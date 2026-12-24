import { useTranslation } from 'react-i18next';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { Button } from '@/shared/ui/button';
import { MAX_SESSION_REMINDERS } from '../useSessionReminders';
import { ReminderRow } from './ReminderRow';

export interface ReminderListItem {
  id: number;
  sportLabel: string;
  placeLabel: string;
  ruleText: string;
}

interface ReminderListProps {
  items: ReminderListItem[];
  isLoading: boolean;
  isError: boolean;
  /** The player holds {@link MAX_SESSION_REMINDERS}: the add button gives way to the limit hint. */
  isAtLimit: boolean;
  /** The id being deleted, or `null`. */
  deletingId: number | null;
  onAdd: () => void;
  onDetail: (id: number) => void;
  onDelete: (id: number) => void;
}

/** The list view of the reminders dialog (CLIENT-SESSION-85): rows, or the loading, error or empty line, then "Add a reminder" or the limit hint. */
export function ReminderList({
  items,
  isLoading,
  isError,
  isAtLimit,
  deletingId,
  onAdd,
  onDetail,
  onDelete,
}: ReminderListProps) {
  const { t } = useTranslation('session');
  return (
    <div className="flex flex-col gap-3">
      {isLoading && <p className="text-2sm text-text-muted">{t('reminders.loading')}</p>}
      {isError && (
        <p role="alert" className="text-2sm text-text-danger">
          {t('reminders.loadError')}
        </p>
      )}
      {!isLoading && !isError && items.length === 0 && (
        <EmptyHint>{t('reminders.empty')}</EmptyHint>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t('reminders.title')}>
          {items.map((item) => (
            <ReminderRow
              key={item.id}
              sportLabel={item.sportLabel}
              placeLabel={item.placeLabel}
              ruleText={item.ruleText}
              isDeleting={deletingId === item.id}
              onDetail={() => onDetail(item.id)}
              onDelete={() => onDelete(item.id)}
            />
          ))}
        </ul>
      )}
      {isAtLimit ? (
        <p className="text-2xs text-text-muted">
          {t('reminders.limit', { max: MAX_SESSION_REMINDERS })}
        </p>
      ) : (
        <div className="flex justify-end">
          <Button type="button" variant="primary" onClick={onAdd} disabled={isLoading}>
            {t('reminders.add')}
          </Button>
        </div>
      )}
    </div>
  );
}
