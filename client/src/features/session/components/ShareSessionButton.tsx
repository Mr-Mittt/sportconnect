import { IconShare } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { shareOrCopy } from '@/shared/lib/shareOrCopy';
import { sessionLink } from '@/shared/lib/shareLinks';
import { Button } from '@/shared/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';

interface ShareSessionButtonProps {
  /** i18next `"namespace:key.path"` prefix that overrides this component's copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
  sessionId: number;
  /** Who the in-app dialog sends to: the viewer's friends (standalone session) or the group's members (group session). */
  kind: 'friends' | 'group';
  /** Opens the in-app dialog that sends the session to friends or the group's crew. */
  onShareWithFriends: () => void;
}

/**
 * CLIENT-SESSION-49 / CLIENT-SHARE-2: the Players section header's icon-only Share button (a share icon, `aria-label` and
 * tooltip "Share this session"). It opens a menu of two ways: **Share with friends** (a standalone session) or **Share with crew** (a group session) (the in-app dialog) and **Copy
 * link** (system share sheet on a phone, clipboard elsewhere). Same look as the section header buttons: a small outlined pill.
 * `relative z-10` keeps it above the host header's stretched toggle (see `SessionDetailModal`).
 */
export function ShareSessionButton({ sessionId, kind, onShareWithFriends, i18nOverridePrefix }: ShareSessionButtonProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const { t: tShare } = useTranslation('share');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={t('detail.share.open')}
          title={t('detail.share.open')}
          className="relative z-10 h-7 shrink-0 rounded-full px-2"
        >
          <IconShare className="size-3.5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onShareWithFriends}>{t(kind === 'group' ? 'detail.share.withCrew' : 'detail.share.withFriends')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void shareOrCopy(sessionLink(sessionId))}>
          {tShare('copyLink.label')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
