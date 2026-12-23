import { IconMessage2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/lib/utils';

interface FeedbackButtonProps {
  onClick: () => void;
  /** `labeled` (icon and text, the `NavTabs` row) or `icon` (icon only with an aria-label, the phone TopBar). */
  variant: 'labeled' | 'icon';
  className?: string;
}

/**
 * CLIENT-FEEDBACK-1: the entry that opens the feedback dialog. It is an action, never a tab, so it has no
 * `aria-current`. `AppShell` renders exactly one of the two variants, chosen by the viewport (`md`).
 */
export function FeedbackButton({ onClick, variant, className }: FeedbackButtonProps) {
  const { t } = useTranslation('shell');
  const label = t('feedback.label');
  if (variant === 'icon') {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        onClick={onClick}
        className={className}
      >
        <IconMessage2 className="size-5" aria-hidden="true" />
      </Button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-2sm text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
        className,
      )}
    >
      <IconMessage2 className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}
