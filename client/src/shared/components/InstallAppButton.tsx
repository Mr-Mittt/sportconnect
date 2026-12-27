import { IconDownload } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

interface InstallAppButtonProps {
  onInstall: () => void;
}

/** CLIENT-PWA-1: the top bar's "install the app" icon, next to the notification bell. The caller renders it only while the browser offers installing. */
export function InstallAppButton({ onInstall }: InstallAppButtonProps) {
  const { t } = useTranslation('shell');
  return (
    <button
      type="button"
      aria-label={t('topBar.installApp')}
      title={t('topBar.installApp')}
      onClick={onInstall}
      className="flex size-8 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
    >
      <IconDownload className="size-5" aria-hidden="true" />
    </button>
  );
}
