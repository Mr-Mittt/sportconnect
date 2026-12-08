import { IconLink } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { shareOrCopy } from '@/shared/lib/shareOrCopy';
import { cn } from '@/shared/lib/utils';

interface CopyLinkButtonProps {
  /** The link to share, built with `shareLinks` (called on click, so `window.location.origin` is read then). */
  getUrl: () => string;
  className?: string;
}

/** CLIENT-SHARE-2: icon-only Copy link (share sheet on a phone, clipboard elsewhere). Never login-gated: a stranger may copy too. */
export function CopyLinkButton({ getUrl, className }: CopyLinkButtonProps) {
  const { t } = useTranslation('share');
  return (
    <button
      type="button"
      aria-label={t('copyLink.label')}
      title={t('copyLink.label')}
      onClick={() => void shareOrCopy(getUrl())}
      className={cn(
        'cursor-pointer rounded p-0.5 text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
        className,
      )}
    >
      <IconLink className="size-4" aria-hidden="true" />
    </button>
  );
}
