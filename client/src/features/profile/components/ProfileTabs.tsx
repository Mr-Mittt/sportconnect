import { IconChartBar, IconMessage2, IconPhotoHeart, IconSettings } from '@tabler/icons-react';
import { useRef } from 'react';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { useScrollSelectedIntoView } from '@/shared/hooks/useScrollSelectedIntoView';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';

export type ProfileTabKey = 'posts' | 'memories' | 'statistics' | 'settings';

interface ProfileTabsProps {
  activeTab: ProfileTabKey;
  onChange: (tab: ProfileTabKey) => void;
  /** CLIENT-I18N-6: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

const TABS: { key: ProfileTabKey; Icon: typeof IconMessage2 }[] = [
  { key: 'posts', Icon: IconMessage2 },
  { key: 'memories', Icon: IconPhotoHeart },
  { key: 'statistics', Icon: IconChartBar },
  { key: 'settings', Icon: IconSettings },
];

/**
 * The `/profile` page's vertical rail tab nav (`design-reference-profile.html`'s
 * `railTabs`) — same hand-rolled roving-tabindex tablist as `GroupTabs`
 * (parent owns `activeTab`, no Radix Tabs primitive exists in this repo yet).
 */
export function ProfileTabs({ activeTab, onChange, i18nOverridePrefix }: ProfileTabsProps) {
  const t = useOverridableText('profilePage', i18nOverridePrefix);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // CLIENT-MOBILE-SUPPORT-3: the row (below 640px) stays on one line and scrolls sideways; the active tab is kept in sight.
  const rowRef = useRef<HTMLDivElement>(null);
  useScrollSelectedIntoView(rowRef, activeTab);
  // CLIENT-SESSION-65: the 150px rail from 640px of viewport, a wrapping row above the content below it (the rail left about 160px for the content on a phone).
  const isRail = useMinWidth(640);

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
      className="-my-0.5 flex flex-row gap-1 overflow-x-auto py-0.5 sm:my-0 sm:w-[clamp(7.5rem,24%,9.375rem)] sm:shrink-0 sm:flex-col sm:gap-0.5 sm:overflow-visible sm:py-0"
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
