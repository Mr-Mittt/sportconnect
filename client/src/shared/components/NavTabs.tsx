import {
  IconCalendarEvent,
  IconHome,
  IconUser,
  IconUsers,
  IconUsersGroup,
  type Icon,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { FeedbackButton } from './FeedbackButton';

export type NavTabKey = 'home' | 'friends' | 'groups' | 'matches' | 'profile';

interface NavTabsProps {
  active: NavTabKey;
  onChange: (tab: NavTabKey) => void;
  /**
   * CLIENT-FEEDBACK-1: when given, a "Feedback" action button is pushed to the right end of the row. It is not a tab (no
   * `aria-current`, no route). Omitted below `md`, where the entry lives in the TopBar.
   */
  onOpenFeedback?: () => void;
}

const tabs: ReadonlyArray<{ key: NavTabKey; labelKey: string; TabIcon: Icon }> = [
  { key: 'home', labelKey: 'shell:navTabs.home', TabIcon: IconHome },
  { key: 'groups', labelKey: 'shell:navTabs.groups', TabIcon: IconUsersGroup },
  { key: 'matches', labelKey: 'shell:navTabs.matches', TabIcon: IconCalendarEvent },
  { key: 'friends', labelKey: 'shell:navTabs.friends', TabIcon: IconUsers },
  { key: 'profile', labelKey: 'shell:navTabs.profile', TabIcon: IconUser },
];

/**
 * Presentational primary nav row — does not own routing. The parent (AppShell)
 * decides what onChange does.
 */
export function NavTabs({ active, onChange, onOpenFeedback }: NavTabsProps) {
  const { t } = useTranslation('shell');
  return (
    // overflow-x-auto: five tabs outgrow a 375px viewport (the mockup never
    // tested below 680px) — the row scrolls within itself rather than the page
    // overflowing sideways (HF-8)
    <nav
      aria-label={t('navTabs.primaryLabel')}
      className="border-hairline-b flex overflow-x-auto border-border pb-2 md:gap-1.5"
    >
      {tabs.map(({ key, labelKey, TabIcon }) => {
        const label = t(labelKey);
        const isActive = key === active;
        return (
          <button
            key={key}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(key)}
            className={cn(
              'flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-2sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
              isActive
                ? 'font-medium text-text-primary'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            <TabIcon className="size-4" aria-hidden="true" />
            {label}
          </button>
        );
      })}
      {onOpenFeedback !== undefined && (
        <FeedbackButton variant="labeled" onClick={onOpenFeedback} className="ml-auto" />
      )}
    </nav>
  );
}
