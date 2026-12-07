import { IconChevronDown } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

interface FriendPickerProps {
  /** The selected person's name; `null` when nobody is selected (the trigger then shows the placeholder). */
  selectedName: string | null;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The friend rail: its search box, status sections and add-mode, unchanged. */
  children: ReactNode;
}

/**
 * CLIENT-MOBILE-SUPPORT-2: the Friends page's rail on a small screen. One full-width button (the selected friend, or a
 * placeholder) opens a popover that holds the same `FriendRail` (search box inside, every section, add-mode), so the
 * choice, the sections and the search work exactly as on a wide screen; the page closes it when a person is picked.
 * The popover does not take focus on open (the search box would raise the keyboard before the user asks for it).
 */
export function FriendPicker({ selectedName, isOpen, onOpenChange, children }: FriendPickerProps) {
  const { t } = useTranslation('friends');
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('picker.label')}
          className="border-hairline flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border-border bg-surface-2 px-3 text-2sm text-text-primary focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0 focus-visible:outline-none"
        >
          <span className="min-w-0 truncate">{selectedName ?? t('picker.placeholder')}</span>
          <IconChevronDown className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="max-h-[70dvh] w-(--radix-popover-trigger-width) overflow-y-auto p-2"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
