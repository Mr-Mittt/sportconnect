import { IconDotsVertical } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

interface ReminderRowProps {
  sportLabel: string;
  /** The venue name, or "Your region (name)". */
  placeLabel: string;
  /** "From … to …", "Before …" or "After …". */
  ruleText: string;
  isDeleting: boolean;
  onDetail: () => void;
  onDelete: () => void;
}

/**
 * One reminder of the list (CLIENT-SESSION-85): the place in the first line, the time rule in the second, and a three-dot menu with
 * Detail (a read-only view) and Delete. The menu is `modal={false}`: a modal menu inside a Dialog aria-hides the whole Dialog (the
 * same rule `LocationFavoritesDropdown` records).
 */
export function ReminderRow({
  sportLabel,
  placeLabel,
  ruleText,
  isDeleting,
  onDetail,
  onDelete,
}: ReminderRowProps) {
  const { t } = useTranslation('session');
  return (
    <li className="flex items-start justify-between gap-2 rounded-lg border-hairline border-border bg-surface-2 px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-2sm font-medium text-text-primary">
          {sportLabel} · {placeLabel}
        </p>
        <p className="text-2xs text-text-secondary">{ruleText}</p>
      </div>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('reminders.menu')}
            disabled={isDeleting}
          >
            <IconDotsVertical className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onDetail}>{t('reminders.detail')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete}>{t('reminders.delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
