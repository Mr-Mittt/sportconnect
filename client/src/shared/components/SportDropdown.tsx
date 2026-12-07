import { IconChevronDown, IconPlus } from '@tabler/icons-react';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SportIcon } from './SportIcon';

interface SportDropdownProps {
  sports: SportProfile[];
  active: SportKey | undefined;
  onChange: (key: SportKey) => void;
  onAddSport: () => void;
  isCheckingCatalog: boolean;
  isDisabled: boolean;
  inactiveSports: SportProfile[];
  onInactiveSelect?: (key: SportKey) => void;
  atCap: boolean;
  /** The caller's text lookup (`SportSwitcher`'s, with its `i18nOverridePrefix` applied). */
  t: (key: string, interpolation?: Record<string, unknown>) => string;
}

/**
 * CLIENT-MOBILE-SUPPORT-2: the sport switcher on a small screen. An icon-only trigger (the active sport's icon, 32px
 * high, labelled for assistive tech) opens a menu with the same choices as the pill row: each active sport (the chosen
 * one checked, every sport named in text, never icon or colour alone), the deactivated sports (muted, they run the
 * caller's `onInactiveSelect` nudge), and "Add sport". It is a view of the page's own switcher props, rendered into
 * the TopBar by `SportSwitcher`; it owns no state of its own.
 */
export function SportDropdown({
  sports,
  active,
  onChange,
  onAddSport,
  isCheckingCatalog,
  isDisabled,
  inactiveSports,
  onInactiveSelect,
  atCap,
  t,
}: SportDropdownProps) {
  const activeSport = [...sports, ...inactiveSports].find((sport) => sport.key === active);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('sportSwitcher.mobileLabel')}
          className="border-hairline flex h-8 cursor-pointer items-center gap-0.5 rounded-full border-border bg-surface-1 px-2 focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0 focus-visible:outline-none"
        >
          <SportIcon iconUrl={activeSport?.iconUrl ?? null} className="size-4" />
          <IconChevronDown className="size-3.5 text-text-secondary" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {sports.map((sport) => (
          <DropdownMenuCheckboxItem
            key={sport.key}
            checked={active === sport.key}
            onCheckedChange={() => onChange(sport.key)}
          >
            <SportIcon iconUrl={sport.iconUrl} className="size-4" />
            {sport.label}
          </DropdownMenuCheckboxItem>
        ))}
        {inactiveSports.map((sport) => (
          <DropdownMenuCheckboxItem
            key={`inactive-${sport.key}`}
            checked={active === sport.key}
            onCheckedChange={() => onInactiveSelect?.(sport.key)}
            title={t('sportSwitcher.reactivate', { sport: sport.label })}
            className="text-text-muted"
          >
            <SportIcon iconUrl={sport.iconUrl} className="size-4" />
            {sport.label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          aria-disabled={isCheckingCatalog || isDisabled}
          title={atCap ? t('sportSwitcher.atCap') : undefined}
          onSelect={(event) => {
            if (isCheckingCatalog || isDisabled) {
              event.preventDefault();
              return;
            }
            onAddSport();
          }}
        >
          <IconPlus className="size-4" aria-hidden="true" />
          {isCheckingCatalog ? t('sportSwitcher.checking') : t('sportSwitcher.addSport')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
