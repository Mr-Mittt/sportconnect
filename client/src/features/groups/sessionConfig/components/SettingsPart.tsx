import { IconChevronDown } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Collapsible } from '@/shared/ui/collapsible';
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';

interface SettingsPartProps {
  /** Stable id: the trigger is `${id}-trigger`, the hint `${id}-hint`. */
  id: string;
  title: string;
  /** A short note beside the title; the Ranking parts have none (owner, 2026-12-01). */
  hint?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

/**
 * CLIENT-SESSION-62: one **collapsible part** of the group settings' "Statistics and leaderboard" section (Statistics, Ranking · Single,
 * Ranking · Pair), collapsed by default (`design-reference-group-stats-list.html`). The title is the button's name and the short hint beside
 * it its description, like the section titles above it. Controlled, so the Leaderboard's "Change" can open the right part.
 */
export function SettingsPart({ id, title, hint, open, onOpenChange, children }: SettingsPartProps) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="border-hairline-t border-border"
    >
      <CollapsiblePrimitive.CollapsibleTrigger
        id={`${id}-trigger`}
        aria-label={title}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        className="group flex w-full cursor-pointer items-center gap-2 py-3 text-left focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
      >
        <span className="text-2sm font-semibold text-text-primary">{title}</span>
        {hint !== undefined && (
          <span id={`${id}-hint`} className="ml-auto text-2xs font-normal text-text-muted">
            {hint}
          </span>
        )}
        <IconChevronDown
          className={`${hint === undefined ? 'ml-auto ' : ''}size-4 shrink-0 text-text-muted transition-transform group-data-[state=open]:rotate-180`}
          aria-hidden="true"
        />
      </CollapsiblePrimitive.CollapsibleTrigger>
      {/* kept mounted while collapsed (just hidden): the part's draft and its unsaved flag survive being folded away (Radix's forceMount never sets hidden) */}
      <div hidden={!open} className="pb-3.5">
        {children}
      </div>
    </Collapsible>
  );
}
