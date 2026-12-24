import { useTranslation } from 'react-i18next';
import { formatSessionHeaderDateTime } from '@/shared/lib/startTime';
import { Button } from '@/shared/ui/button';

interface ReminderDetailProps {
  sportLabel: string;
  placeLabel: string;
  ruleText: string;
  zoneId: string;
  createdAt: string;
  onBack: () => void;
}

/** A reminder's read-only detail (CLIENT-SESSION-85): sport, place, the time rule, the zone it was set in and when it was set. */
export function ReminderDetail({
  sportLabel,
  placeLabel,
  ruleText,
  zoneId,
  createdAt,
  onBack,
}: ReminderDetailProps) {
  const { t } = useTranslation('session');
  const rows: Array<[string, string]> = [
    [t('reminders.detailFields.sport'), sportLabel],
    [t('reminders.detailFields.place'), placeLabel],
    [t('reminders.detailFields.when'), ruleText],
    [t('reminders.detailFields.zone'), zoneId],
    [t('reminders.detailFields.created'), formatSessionHeaderDateTime(createdAt)],
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-2sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-text-secondary">{label}</dt>
            <dd className="text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex justify-start">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('reminders.back')}
        </Button>
      </div>
    </div>
  );
}
