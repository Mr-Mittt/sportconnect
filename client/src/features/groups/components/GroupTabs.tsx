import {
  IconCalendarEvent,
  IconChartBar,
  IconCoin,
  IconMessage2,
  IconMessages,
  IconSettings,
  IconUsers,
} from '@tabler/icons-react';
import { useRef } from 'react';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { useScrollSelectedIntoView } from '@/shared/hooks/useScrollSelectedIntoView';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';

export type GroupTabKey = 'posts' | 'sessions' | 'statistics' | 'fund' | 'chat' | 'members' | 'settings';

interface GroupTabsProps {
  activeTab: GroupTabKey;
  onChange: (tab: GroupTabKey) => void;
  /**
   * CLIENT-GROUP-FUND-1: whether the Fund tab is in the list (`isFundTabVisible`: every member while the fund is on, only the owner and
   * admins while it is off, nobody while the state is not known). Absent means hidden, so a caller that knows nothing about the fund keeps the old six tabs.
   */
  showFund?: boolean;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

const ALL_TABS: { key: GroupTabKey; Icon: typeof IconMessage2 }[] = [
  { key: 'posts', Icon: IconMessage2 },
  // CLIENT-GROUP-SESSION-2
  { key: 'sessions', Icon: IconCalendarEvent },
  // CLIENT-SESSION-65: after Sessions, as the approved design orders the tabs
  { key: 'statistics', Icon: IconChartBar },
  // CLIENT-GROUP-FUND-1: only when `showFund`
  { key: 'fund', Icon: IconCoin },
  { key: 'chat', Icon: IconMessages },
  // GRP-3
  { key: 'members', Icon: IconUsers },
  { key: 'settings', Icon: IconSettings },
];

/**
 * The per-group vertical tab nav nested inside `group-main`
 * (`design-reference-group-feed.html`'s Posts/Chat/Settings list). Hand-rolled
 * controlled component — same shape as `NavTabs`/`GroupSpaceSwitcher` (parent
 * owns `activeTab`), since no Radix Tabs primitive exists in this repo yet
 * (`client/CLAUDE.md`). Arrow-key navigation between tabs, matching this
 * app's other keyboard-accessible controls.
 */
export function GroupTabs({ activeTab, onChange, showFund = false, i18nOverridePrefix }: GroupTabsProps) {
  const TABS = showFund ? ALL_TABS : ALL_TABS.filter((tab) => tab.key !== 'fund');
  const t = useOverridableText('groups', i18nOverridePrefix);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // CLIENT-MOBILE-SUPPORT-3: the row (below 640px) stays on one line and scrolls sideways; the active tab is centered when the row can scroll that far.
  const rowRef = useRef<HTMLDivElement>(null);
  useScrollSelectedIntoView(rowRef, activeTab, 'center');
  // CLIENT-SESSION-65: the 150px rail from 640px of viewport, a wrapping row above the content below it (the rail left about 160px for the content on a phone).
  const isRail = useMinWidth(640);

  // Roving-tabindex keyboard nav (WAI-ARIA tabs pattern) — selection AND DOM
  // focus both move together, so a second arrow-key press continues from
  // wherever focus actually landed rather than the original button.
  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    // A rail (from 640px) moves with Up and Down, a row (below 640px) with Left and Right (WAI-ARIA tabs).
    const next = isRail ? 'ArrowDown' : 'ArrowRight';
    const previous = isRail ? 'ArrowUp' : 'ArrowLeft';
    if (event.key === next) nextIndex = (index + 1) % TABS.length;
    if (event.key === previous) nextIndex = (index - 1 + TABS.length) % TABS.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      onChange(TABS[nextIndex].key);
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      ref={rowRef}
      role="tablist"
      aria-orientation={isRail ? 'vertical' : 'horizontal'}
      aria-label={t('tabs.ariaLabel')}
      className="-my-0.5 flex scroll-smooth flex-row gap-1 overflow-x-auto py-0.5 sm:my-0 sm:w-(--side-rail-width) sm:shrink-0 sm:flex-col sm:gap-0.5 sm:overflow-visible sm:py-0"
    >
      {TABS.map((tab, index) => {
        const isActive = tab.key === activeTab;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left whitespace-nowrap text-2sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
              isActive
                ? 'bg-bg-accent font-medium text-text-accent'
                : 'text-text-secondary hover:bg-surface-1',
            )}
          >
            <tab.Icon className="size-4" aria-hidden="true" />
            {t(`tabs.${tab.key}`)}
          </button>
        );
      })}
    </div>
  );
}
