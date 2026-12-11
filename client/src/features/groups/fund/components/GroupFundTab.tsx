import { IconCoin } from '@tabler/icons-react';
import { formatVnd } from '@/shared/lib/currency';
import { isGroupManager } from '@/shared/lib/groupRole';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import type { GroupFundState } from '../types';

interface GroupFundTabProps {
  /** `undefined` while the state loads or when it failed to load. */
  fund: GroupFundState | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** `Group.currentUserRole`; decides whether the disabled note offers the way to the setting. */
  currentUserRole: string | null;
  /** Opens the Settings tab on the fund section (the caller asks for the section to open). */
  onOpenSettings: () => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-1: the Fund tab's body: the fund's state and balance. Enabled: the balance, the Treasurer and, for the Treasurer, a note.
 * Disabled (only an owner or admin reaches it, see `isFundTabVisible`): "currently off" and a button to the fund section of the Settings tab.
 * The tasks, the history and the dialogs are CLIENT-GROUP-FUND-2. Presentational: the page owns the data and the navigation.
 */
export function GroupFundTab({ fund, isLoading, isError, onRetry, currentUserRole, onOpenSettings, i18nOverridePrefix }: GroupFundTabProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);

  if (isLoading) return <p className="text-2sm text-text-muted">{t('fund.loading')}</p>;
  if (isError || fund === undefined) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p role="alert" className="text-2sm text-text-danger">
          {t('fund.loadError')}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t('members.retry')}
        </Button>
      </div>
    );
  }

  if (!fund.enabled) {
    return (
      <div className="flex flex-col items-start gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t('fund.title')}</h2>
        <p className="text-2sm text-text-secondary">{fund.setUp ? t('fund.disabledNote') : t('fund.notSetUpNote')}</p>
        {isGroupManager(currentUserRole) && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenSettings}>
            {t('fund.openSettings')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <h2 className="text-sm font-semibold text-text-primary">{t('fund.title')}</h2>
      <div className="border-hairline flex items-center gap-3 rounded-xl border-border bg-surface-1 p-3.5">
        <IconCoin className="size-6 shrink-0 text-text-accent" aria-hidden="true" />
        <p className="min-w-0 truncate text-2sm text-text-muted">
          {t('fund.balance')}:{' '}
          <span className="text-lg font-semibold text-text-primary">{formatVnd(fund.balance ?? 0)}</span>
        </p>
      </div>
      <div className="text-2sm text-text-secondary">
        <span className="text-text-muted">{t('fund.treasurer')}: </span>
        <span className="font-medium text-text-primary">{fund.treasurerName ?? '-'}</span>
      </div>
      {fund.treasurer && <p className="text-2sm text-text-secondary">{t('fund.youAreTreasurer')}</p>}
    </div>
  );
}
