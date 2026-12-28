import type { PushStatus } from '@/features/notifications/push/usePushSubscription';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Switch } from '@/shared/ui/switch';

interface PushNotificationsSectionProps {
  status: PushStatus;
  /** An enable or disable is running: the switch is disabled. */
  isBusy: boolean;
  /** The localized reason the last attempt failed, or `null`. */
  errorMessage: string | null;
  onEnable: () => void;
  onDisable: () => void;
  /** `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-PWA-2: the Notifications row of Account Settings (below the email row): one switch that subscribes or unsubscribes **this device**
 * to web push. It acts at once and is not part of Save. By status (see `PushStatus`):
 *  - `loading`, `unsupported`, `unavailable`: nothing is rendered (no switch that cannot work, no placeholder that flickers).
 *  - `ios-install`: the "add to Home Screen first" hint, no switch.
 *  - `denied`: how to unblock it in the browser, no switch.
 *  - `off` / `on`: the switch (disabled while busy) and, after a failed attempt, a `role="alert"` line.
 */
export function PushNotificationsSection({
  status,
  isBusy,
  errorMessage,
  onEnable,
  onDisable,
  i18nOverridePrefix,
}: PushNotificationsSectionProps) {
  const t = useOverridableText('accountSettings', i18nOverridePrefix);
  if (status === 'loading' || status === 'unsupported' || status === 'unavailable') return null;

  return (
    <section className="mt-1 border-t border-border pt-3.5">
      <h4 className="mb-2 text-2sm font-semibold text-text-secondary">
        {t('section.notifications')}
      </h4>
      {status === 'ios-install' && (
        <p className="text-2sm text-text-secondary">{t('push.iosInstall')}</p>
      )}
      {status === 'denied' && <p className="text-2sm text-text-secondary">{t('push.denied')}</p>}
      {(status === 'on' || status === 'off') && (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-2sm text-text-primary">{t('push.label')}</p>
              <p className="mt-0.5 text-2xs text-text-secondary">{t('push.description')}</p>
            </div>
            <Switch
              checked={status === 'on'}
              onCheckedChange={(next) => (next ? onEnable() : onDisable())}
              disabled={isBusy}
              aria-label={t('push.label')}
            />
          </div>
          {errorMessage !== null && (
            <p role="alert" className="mt-1 text-2xs text-text-danger">
              {errorMessage}
            </p>
          )}
        </>
      )}
    </section>
  );
}
