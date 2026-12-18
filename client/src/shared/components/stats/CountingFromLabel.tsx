import { IconCalendarEvent } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { formatCalendarDate } from '@/shared/lib/zonedDate';

/**
 * CLIENT-SESSION-82 (SESSION-105): "Counting from {date}" over a group's member statistics and its leaderboard while a leaderboard reset is applied
 * (the all-time numbers and the head-to-head are not these, so the head-to-head never shows it). Renders nothing without a date.
 */
export function CountingFromLabel({ date }: { date: string | null | undefined }) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  if (!date) return null;
  return (
    <p className="mb-2 inline-flex items-center gap-1 text-2xs text-text-secondary" data-testid="counting-from">
      <IconCalendarEvent className="size-3.5" aria-hidden="true" />
      {t('reset.countingFrom', { date: formatCalendarDate(date, locale) })}
    </p>
  );
}
