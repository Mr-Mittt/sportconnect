import { IconDotsVertical } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import type { RowAction } from './rowActions';

interface RowActionsMenuProps {
  i18nOverridePrefix?: string;
  actions: RowAction[];
  /** A small amber dot on the button: something about the row needs a look (a ranked game that does not count yet). */
  warning?: boolean;
  /** Where the three-dot button sits in the row's grid (kept apart from the menu's own state). */
  'data-testid'?: string;
}

const TONE_CLASSES = {
  default: '',
  success: 'text-text-success',
  danger: 'text-text-danger',
} as const;

/**
 * CLIENT-SESSION-79: a Result row's actions in one vertical three-dot menu, one item per action with an icon and a label.
 * A row with no action shows no button. The dialogs an action opens stay mounted by the caller (a menu unmounts its items
 * when it closes); an item only flips their open state.
 */
export function RowActionsMenu({
  i18nOverridePrefix,
  actions,
  warning = false,
  ...rest
}: RowActionsMenuProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const [open, setOpen] = useState(false);
  // An item that opens a dialog must keep the focus the dialog takes: a menu that hands it back to its button on close fights the
  // dialog's focus trap. (A Radix dropdown menu portals outside the dialog and hung that fight in the tests; this popover
  // portals into the dialog like the app's other popovers.)
  const overlayChosen = useRef(false);
  if (actions.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('result.rowMenu')}
          aria-haspopup="menu"
          title={t('result.rowMenu')}
          data-warning={warning || undefined}
          data-testid={rest['data-testid'] ?? 'row-actions-menu'}
          className="relative flex size-6 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
        >
          <IconDotsVertical className="size-3.5" aria-hidden="true" />
          {warning && (
            <span
              className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-amber-800"
              aria-hidden="true"
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        role="menu"
        aria-label={t('result.rowMenu')}
        align="end"
        sideOffset={4}
        className="flex w-auto min-w-44 flex-col rounded-[10px] border-hairline border-border-strong bg-surface-2 p-1.5 shadow-menu"
        onCloseAutoFocus={(event) => {
          if (overlayChosen.current) event.preventDefault();
          overlayChosen.current = false;
        }}
      >
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            role="menuitem"
            disabled={action.disabled}
            data-disabled={action.disabled ? '' : undefined}
            onClick={() => {
              overlayChosen.current = action.opensOverlay === true;
              setOpen(false);
              // The overlay opens once the menu has closed: opened in the same turn, its focus trap and the menu's own
              // dismissal fight over the focus.
              if (action.opensOverlay === true) window.setTimeout(action.onSelect, 0);
              else action.onSelect();
            }}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-left text-2xs font-medium text-text-primary outline-none select-none hover:bg-surface-1 focus-visible:bg-surface-1 disabled:cursor-not-allowed disabled:opacity-60',
              TONE_CLASSES[action.tone ?? 'default'],
            )}
          >
            {action.icon}
            {action.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
