import { IconChevronDown, IconLogout, IconSettings, IconUser } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandWordmark } from '@/shared/components/BrandWordmark';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

interface TopBarUser {
  initials: string;
  name: string;
  email: string | null;
  /**
   * A36: the account's avatar (`users.avatar_url`; for a Google sign-in it is the hotlinked Google picture). Null keeps
   * the initials. The initials also show while the image loads or if it fails to load.
   */
  avatarUrl: string | null;
}

interface TopBarProps {
  user: TopBarUser;
  onLogout: () => void;
  /** CLIENT-MOBILE-SUPPORT-3: opens the caller's own profile page from the avatar dropdown (every viewport). */
  onOpenProfile: () => void;
  /** ACCOUNT-1: opens the Account Settings modal (owned by `AppShell`) from the avatar dropdown. */
  onOpenAccountSettings: () => void;
  /**
   * CLIENT-NOTIF-1: the real bell + dropdown (`NotificationBell`), rendered
   * as a slot rather than TopBar owning unreadCount/click-handler props
   * directly — TopBar stays a plain presentational component, the bell owns
   * its own popover-open state and data hooks. Replaces NTF-3's bare
   * `unreadCount` badge placeholder.
   */
  notificationBell: ReactNode;
  /** CLIENT-PWA-1: the install-app icon, drawn just before the bell; `AppShell` passes it only while the browser offers installing. */
  installButton?: ReactNode;
  /** CLIENT-MOBILE-SUPPORT-2: receives the slot node to the right of the brand name (below `md` only); the page's sport dropdown is portalled into it. */
  sportSlotRef?: (node: HTMLElement | null) => void;
  /**
   * CLIENT-FEEDBACK-1: the phone entry to the feedback dialog (a `FeedbackButton`), shown right of the sport slot. A slot, like
   * `notificationBell`, so TopBar stays presentational. `AppShell` fills it below `md` only; from `md` the entry is in `NavTabs`.
   */
  feedbackButton?: ReactNode;
  /** SPORT-20: the `RegionCommunityLine` shown under the wordmark (a slot, so TopBar stays presentational and the admin layout shows none). */
  regionLine?: ReactNode;
}

export function TopBar({
  user,
  onLogout,
  onOpenProfile,
  onOpenAccountSettings,
  notificationBell,
  installButton,
  sportSlotRef,
  feedbackButton,
  regionLine,
}: TopBarProps) {
  const { t } = useTranslation(['shell', 'common']);
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center py-3">
      <div className="flex min-w-0 items-center gap-2">
        <BrandWordmark className="text-[27px] leading-tight font-medium text-text-primary" />
        <div ref={sportSlotRef} className="md:hidden" />
        {feedbackButton}
      </div>
      {/* SPORT-20: below `md` the line is its own second row under the whole bar; from `md` it sits under the wordmark and the
          right-hand controls span both rows. */}
      {regionLine !== undefined && regionLine !== null && (
        <div className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:col-start-1">{regionLine}</div>
      )}
      <div className="flex items-center gap-1.5 md:row-span-2 md:row-start-1 md:col-start-2">
        {installButton}
        {notificationBell}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t('shell:topBar.accountMenuLabel')}
              className="flex cursor-pointer items-center gap-0.5 rounded-full py-1 pr-1 pl-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0"
            >
              <Avatar>
                {user.avatarUrl !== null && <AvatarImage src={user.avatarUrl} alt="" />}
                <AvatarFallback>{user.initials}</AvatarFallback>
              </Avatar>
              <IconChevronDown className="size-3.5 text-text-muted" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <div className="flex items-center gap-2.5 px-1.5 py-1.5">
              <Avatar className="size-8">
                {user.avatarUrl !== null && <AvatarImage src={user.avatarUrl} alt="" />}
                <AvatarFallback>{user.initials}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="truncate text-2sm font-medium text-text-primary">{user.name}</div>
                {user.email && (
                  <div className="truncate text-2xs text-text-muted">{user.email}</div>
                )}
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenProfile}>
              <IconUser className="size-4 text-text-secondary" aria-hidden="true" />
              {t('shell:navTabs.profile')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenAccountSettings}>
              <IconSettings className="size-4 text-text-secondary" aria-hidden="true" />
              {t('shell:topBar.accountSettings')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onLogout}>
              <IconLogout className="size-4 text-text-secondary" aria-hidden="true" />
              {t('common:logOut')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
